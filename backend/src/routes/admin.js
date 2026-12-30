import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { promisify } from 'util';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import dayjs from 'dayjs';
import rateLimit from 'express-rate-limit';
import { q, one, tx } from '../db.js';
import { h, bad, qLabel, HttpError } from '../util.js';
import { auth, allow, can, clearPermCache } from '../auth.js';
import { APPOINTMENT_STATUS_TH } from '../constants.js';
import { adminUserCreateSchema, adminUserUpdateSchema, permissionIdsSchema, departmentSchema, doctorSchema, doctorSchedulesSchema, articleSchema } from '../validation.js';
import { disconnectRole, disconnectUser } from '../realtime.js';
import { validateMedia } from '../upload-validation.js';

// ทุกเส้นทางในไฟล์นี้ต้องเป็นเจ้าหน้าที่หรือผู้ดูแลระบบ; บางเส้นทางจำกัดเฉพาะผู้ดูแลระบบ (adminOnly)
const r = Router();
r.use(auth, allow('admin', 'staff'));
const adminOnly = allow('admin');

// ============ สถิติและรายงาน ============

r.get('/stats', can('report.view'), h(async (req, res) => {
  const today = dayjs().format('YYYY-MM-DD');
  const monthStart = dayjs().startOf('month').format('YYYY-MM-DD');
  const [patients, doctors, todayTotal, waiting, month] = await Promise.all([
    one("SELECT COUNT(*) c FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='patient'"),
    one('SELECT COUNT(*) c FROM doctors WHERE is_active=1'),
    one("SELECT COUNT(*) c FROM appointments WHERE appointment_date=? AND status NOT IN ('cancelled','rescheduled')", [today]),
    one("SELECT COUNT(*) c FROM appointments WHERE appointment_date=? AND status IN ('confirmed','checked_in')", [today]),
    one("SELECT COUNT(*) c FROM appointments WHERE appointment_date>=? AND status NOT IN ('cancelled','rescheduled')", [monthStart])
  ]);
  res.json({ patients: patients.c, doctors: doctors.c, today_total: todayTotal.c, today_waiting: waiting.c, month_total: month.c });
}));

// ตัวกรองช่วงวันที่และแผนก; col = 'a.' เมื่อ query นั้นใช้ alias ของตาราง appointments
function rangeFilter({ from, to, department_id }, col = '') {
  const params = [from, to];
  let where = `${col}appointment_date BETWEEN ? AND ?`;
  if (department_id) {
    where += ` AND ${col}department_id=?`;
    params.push(+department_id);
  }
  return { where, params };
}

const rangeFromQuery = req => ({
  from: req.query.from || dayjs().startOf('month').format('YYYY-MM-DD'),
  to: req.query.to || dayjs().endOf('month').format('YYYY-MM-DD'),
  department_id: req.query.department_id
});

// สรุปจำนวนตามสถานะ แผนก และวัน ในช่วงที่เลือก
async function summary(range) {
  const plain = rangeFilter(range);
  const aliased = rangeFilter(range, 'a.');
  const [by_status, by_department, by_day] = await Promise.all([
    q(`SELECT status,COUNT(*) c FROM appointments WHERE ${plain.where} GROUP BY status`, plain.params),
    q(`SELECT dp.name_th name,COUNT(*) total,CAST(SUM(a.status='cancelled') AS UNSIGNED) cancelled,CAST(SUM(a.status='no_show') AS UNSIGNED) no_show
      FROM appointments a JOIN departments dp ON dp.id=a.department_id WHERE ${aliased.where} GROUP BY dp.id`, aliased.params),
    q(`SELECT appointment_date d,COUNT(*) total,CAST(SUM(status='cancelled') AS UNSIGNED) cancelled,CAST(SUM(status='no_show') AS UNSIGNED) no_show
      FROM appointments WHERE ${plain.where} GROUP BY appointment_date ORDER BY appointment_date`, plain.params)
  ]);
  return { from: range.from, to: range.to, by_status, by_department, by_day };
}

r.get('/reports/summary', can('report.view'), h(async (req, res) => res.json(await summary(rangeFromQuery(req)))));

// รายการจองรายละเอียดสำหรับส่งออก
async function detailRows(range) {
  const { where, params } = rangeFilter(range, 'a.');
  return q(`SELECT a.appointment_date,a.start_time,a.queue_prefix,a.queue_no,a.status,u.full_name patient,COALESCE(d.display_name,'รอแพทย์รับคิว') doctor,dp.name_th dept
    FROM appointments a JOIN users u ON u.id=a.patient_id LEFT JOIN doctors d ON d.id=a.doctor_id JOIN departments dp ON dp.id=a.department_id
    WHERE ${where} ORDER BY a.appointment_date,a.start_time`, params);
}

// PDF: ต้องวางฟอนต์ไทยไว้ที่ backend/fonts/THSarabunNew.ttf จึงจะแสดงภาษาไทยได้
function sendPdf(res, range, s, rows) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="report.pdf"');
  const doc = new PDFDocument({ margin: 40 });
  const font = path.resolve('fonts/THSarabunNew.ttf');
  if (fs.existsSync(font)) doc.font(font);
  doc.pipe(res);
  doc.fontSize(18).text(`รายงานการจองคิว ${range.from} ถึง ${range.to}`).moveDown();
  doc.fontSize(14);
  s.by_status.forEach(x => doc.text(`${APPOINTMENT_STATUS_TH[x.status]}: ${x.c}`));
  doc.moveDown();
  doc.fontSize(11);
  rows.forEach(x => doc.text(`${x.appointment_date} ${x.start_time.slice(0, 5)}  ${qLabel(x)}  ${x.patient}  ${x.doctor}  ${APPOINTMENT_STATUS_TH[x.status]}`));
  doc.end();
}

// Excel: sheet "สรุป" และ "รายการจอง"
async function sendXlsx(res, s, rows) {
  const wb = new ExcelJS.Workbook();
  const summarySheet = wb.addWorksheet('สรุป');
  const listSheet = wb.addWorksheet('รายการจอง');

  summarySheet.addRow(['สถานะ', 'จำนวน']);
  s.by_status.forEach(x => summarySheet.addRow([APPOINTMENT_STATUS_TH[x.status], x.c]));
  summarySheet.addRow([]);
  summarySheet.addRow(['วันที่', 'ทั้งหมด', 'ยกเลิก', 'ไม่มาตามนัด']);
  s.by_day.forEach(x => summarySheet.addRow([x.d, x.total, x.cancelled, x.no_show]));

  listSheet.addRow(['วันที่', 'เวลา', 'คิว', 'ผู้ใช้บริการ', 'แพทย์', 'แผนก', 'สถานะ']);
  rows.forEach(x => listSheet.addRow([x.appointment_date, x.start_time.slice(0, 5), qLabel(x), x.patient, x.doctor, x.dept, APPOINTMENT_STATUS_TH[x.status]]));

  [summarySheet, listSheet].forEach(ws => {
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach(c => { c.width = 18; });
  });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="report.xlsx"');
  await wb.xlsx.write(res);
  res.end();
}

r.get('/reports/export', can('report.view'), h(async (req, res) => {
  const range = rangeFromQuery(req);
  const s = await summary(range);
  const rows = await detailRows(range);
  if (req.query.format === 'pdf') return sendPdf(res, range, s, rows);
  return sendXlsx(res, s, rows);
}));

// ============ รายการจอง ============

r.get('/appointments', can('appointment.manage'), h(async (req, res) => {
  const { from, to, department_id, status, q: keyword } = req.query;
  const params = [from || '1970-01-01', to || '2999-12-31'];
  let where = 'a.appointment_date BETWEEN ? AND ?';
  if (department_id) { where += ' AND a.department_id=?'; params.push(+department_id); }
  if (status) { where += ' AND a.status=?'; params.push(status); }
  if (keyword) { where += ' AND (u.full_name LIKE ? OR u.email LIKE ?)'; params.push(`%${keyword}%`, `%${keyword}%`); }

  const rows = await q(`SELECT a.id,a.doctor_id,a.appointment_date,a.start_time,a.queue_prefix,a.queue_no,a.status,u.full_name patient_name,COALESCE(d.display_name,'รอแพทย์รับคิว') doctor_name,dp.name_th department_name
    FROM appointments a JOIN users u ON u.id=a.patient_id LEFT JOIN doctors d ON d.id=a.doctor_id JOIN departments dp ON dp.id=a.department_id
    WHERE ${where} ORDER BY a.appointment_date DESC,a.start_time DESC LIMIT 300`, params);
  res.json(rows.map(x => ({ ...x, queue_label: qLabel(x) })));
}));

// ============ ผู้ใช้ สิทธิ์ ============

r.get('/users', adminOnly, h(async (req, res) => {
  const params = [];
  let where = '1=1';
  if (req.query.role) { where += ' AND r.code=?'; params.push(req.query.role); }
  if (req.query.q) { where += ' AND (u.full_name LIKE ? OR u.email LIKE ?)'; params.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  res.json(await q(`SELECT u.id,u.email,u.full_name,u.phone,u.status,u.created_at,r.code role FROM users u JOIN roles r ON r.id=u.role_id
    WHERE ${where} ORDER BY u.id DESC LIMIT 300`, params));
}));

r.post('/users', adminOnly, h(async (req, res) => {
  const b = adminUserCreateSchema.parse(req.body);
  if (b.role === 'doctor' && !b.department_id) bad('กรุณาเลือกแผนกของแพทย์');

  const id = await tx(async c => {
    const [ins] = await c.query('INSERT INTO users (role_id,email,password_hash,full_name,email_verified_at) SELECT id,?,?,?,NOW() FROM roles WHERE code=?',
      [b.email, bcrypt.hashSync(b.password, 10), b.full_name, b.role]);
    if (b.role === 'doctor') {
      await c.query('INSERT INTO doctors (user_id,department_id,display_name,specialty) VALUES (?,?,?,?)', [ins.insertId, b.department_id, b.display_name || b.full_name, b.specialty || null]);
    }
    return ins.insertId;
  });
  res.status(201).json({ id });
}));

r.put('/users/:id', adminOnly, h(async (req, res) => {
  const b = adminUserUpdateSchema.parse(req.body);
  const userId = +req.params.id;
  if (userId === req.user.id && (b.role || b.status)) bad('ไม่สามารถเปลี่ยนสิทธิ์หรือสถานะของตัวเองได้');

  if (b.role) await q('UPDATE users SET role_id=(SELECT id FROM roles WHERE code=?) WHERE id=?', [b.role, userId]);
  if (b.status) await q('UPDATE users SET status=? WHERE id=?', [b.status, userId]);
  if (b.full_name) await q('UPDATE users SET full_name=? WHERE id=?', [b.full_name, userId]);
  if (b.password) await q('UPDATE users SET password_hash=? WHERE id=?', [bcrypt.hashSync(b.password, 10), userId]);
  if (b.role || b.status || b.password) {
    await q('UPDATE users SET token_version=token_version+1 WHERE id=?', [userId]);
    await q('UPDATE refresh_tokens SET revoked_at=NOW() WHERE user_id=? AND revoked_at IS NULL', [userId]);
    disconnectUser(userId);
  }
  res.json({ ok: true });
}));

r.get('/roles', adminOnly, h(async (req, res) => {
  const roles = await q('SELECT id,code,name_th FROM roles ORDER BY id');
  const perms = await q('SELECT id,code,description FROM permissions ORDER BY id');
  const rolePerms = await q('SELECT role_id,permission_id FROM role_permissions');
  res.json({
    roles: roles.map(role => ({ ...role, permission_ids: rolePerms.filter(p => p.role_id === role.id).map(p => p.permission_id) })),
    permissions: perms
  });
}));

r.put('/roles/:id/permissions', adminOnly, h(async (req, res) => {
  const ids = permissionIdsSchema.parse(req.body).permission_ids;
  const roleId = +req.params.id;
  await tx(async c => {
    await c.query('DELETE FROM role_permissions WHERE role_id=?', [roleId]);
    for (const id of ids) await c.query('INSERT INTO role_permissions (role_id,permission_id) VALUES (?,?)', [roleId, id]);
  });
  clearPermCache();
  disconnectRole('staff'); disconnectRole('doctor');
  res.json({ ok: true });
}));

// ============ แผนก แพทย์ ตารางเวลา ============

r.put('/departments/:id', adminOnly, h(async (req, res) => {
  const b = departmentSchema.parse(req.body);
  await q('UPDATE departments SET name_th=?,avg_service_minutes=? WHERE id=?', [b.name_th, b.avg_service_minutes, +req.params.id]);
  res.json({ ok: true });
}));

r.get('/doctors', adminOnly, h(async (req, res) => res.json(await q(`SELECT d.id,d.user_id,d.display_name,d.specialty,d.license_no,d.is_active,d.department_id,dp.name_th department_name,u.email
  FROM doctors d JOIN departments dp ON dp.id=d.department_id JOIN users u ON u.id=d.user_id ORDER BY d.id`))));

r.put('/doctors/:id', adminOnly, h(async (req, res) => {
  const b = doctorSchema.parse(req.body);
  await q('UPDATE doctors SET display_name=?,specialty=?,license_no=?,department_id=?,is_active=? WHERE id=?',
    [b.display_name, b.specialty || null, b.license_no || null, b.department_id, b.is_active ? 1 : 0, +req.params.id]);
  res.json({ ok: true });
}));

r.get('/doctors/:id/schedules', adminOnly, h(async (req, res) => res.json({
  schedules: await q('SELECT weekday,start_time,end_time,slot_minutes,max_queue FROM doctor_schedules WHERE doctor_id=? ORDER BY weekday,start_time', [+req.params.id]),
  leaves: await q('SELECT id,leave_date,reason FROM doctor_leaves WHERE doctor_id=? AND leave_date>=CURDATE() ORDER BY leave_date', [+req.params.id])
})));

// แทนที่ตารางเวลาทั้งหมดของแพทย์ในทรานแซกชันเดียว
r.put('/doctors/:id/schedules', adminOnly, h(async (req, res) => {
  const rows = doctorSchedulesSchema.parse(req.body.schedules);
  const doctorId = +req.params.id;
  await tx(async c => {
    await c.query('DELETE FROM doctor_schedules WHERE doctor_id=?', [doctorId]);
    for (const s of rows) {
      await c.query('INSERT INTO doctor_schedules (doctor_id,weekday,start_time,end_time,slot_minutes,max_queue) VALUES (?,?,?,?,?,?)',
        [doctorId, s.weekday, s.start_time, s.end_time, s.slot_minutes, s.max_queue || null]);
    }
  });
  res.json({ ok: true });
}));

r.post('/doctors/:id/leaves', adminOnly, h(async (req, res) => {
  await q('INSERT INTO doctor_leaves (doctor_id,leave_date,reason) VALUES (?,?,?)', [+req.params.id, req.body.leave_date, req.body.reason || null]);
  res.status(201).json({ ok: true });
}));

r.delete('/leaves/:id', adminOnly, h(async (req, res) => {
  await q('DELETE FROM doctor_leaves WHERE id=?', [+req.params.id]);
  res.json({ ok: true });
}));

// ============ วันหยุด / จำนวนคิวสูงสุด / ตั้งค่า / เวลาแชท ============

r.get('/closed-days', adminOnly, h(async (req, res) => res.json(await q(`SELECT c.id,c.closed_date,c.reason,c.department_id,d.name_th department_name
  FROM closed_days c LEFT JOIN departments d ON d.id=c.department_id WHERE c.closed_date>=CURDATE() ORDER BY c.closed_date`))));

r.post('/closed-days', adminOnly, h(async (req, res) => {
  await q('INSERT INTO closed_days (closed_date,department_id,reason) VALUES (?,?,?)', [req.body.closed_date, req.body.department_id || null, req.body.reason || null]);
  res.status(201).json({ ok: true });
}));

r.delete('/closed-days/:id', adminOnly, h(async (req, res) => {
  await q('DELETE FROM closed_days WHERE id=?', [+req.params.id]);
  res.json({ ok: true });
}));

r.get('/daily-limits', adminOnly, h(async (req, res) => res.json(await q(`SELECT l.id,l.limit_date,l.max_queue,l.department_id,d.name_th department_name
  FROM daily_limits l JOIN departments d ON d.id=l.department_id WHERE l.limit_date>=CURDATE() ORDER BY l.limit_date`))));

r.put('/daily-limits', adminOnly, h(async (req, res) => {
  await q('INSERT INTO daily_limits (limit_date,department_id,max_queue) VALUES (?,?,?) ON DUPLICATE KEY UPDATE max_queue=VALUES(max_queue)',
    [req.body.limit_date, +req.body.department_id, +req.body.max_queue]);
  res.json({ ok: true });
}));

r.delete('/daily-limits/:id', adminOnly, h(async (req, res) => {
  await q('DELETE FROM daily_limits WHERE id=?', [+req.params.id]);
  res.json({ ok: true });
}));

const SETTING_KEYS = ['default_max_queue', 'near_full_ratio', 'cancel_before_hours'];

r.get('/settings', adminOnly, h(async (req, res) => res.json(Object.fromEntries((await q('SELECT k,v FROM settings')).map(x => [x.k, x.v])))));

r.put('/settings', adminOnly, h(async (req, res) => {
  for (const key of SETTING_KEYS) {
    if (req.body[key] !== undefined) {
      await q('INSERT INTO settings (k,v) VALUES (?,?) ON DUPLICATE KEY UPDATE v=VALUES(v)', [key, String(req.body[key])]);
    }
  }
  res.json({ ok: true });
}));

r.get('/chat-hours', adminOnly, h(async (req, res) => res.json(await q('SELECT weekday,open_time,close_time,is_open FROM chat_hours ORDER BY weekday'))));

r.put('/chat-hours', adminOnly, h(async (req, res) => {
  for (const x of req.body.hours) {
    await q(`INSERT INTO chat_hours (weekday,open_time,close_time,is_open) VALUES (?,?,?,?)
      ON DUPLICATE KEY UPDATE open_time=VALUES(open_time),close_time=VALUES(close_time),is_open=VALUES(is_open)`,
    [x.weekday, x.open_time, x.close_time, x.is_open ? 1 : 0]);
  }
  res.json({ ok: true });
}));

// ============ บทความ / ข่าวสาร ============

const ALLOWED_UPLOAD = /^(image\/(jpeg|png|gif|webp)|video\/(mp4|webm))$/;
const upload = multer({
  storage: multer.diskStorage({
    destination: 'uploads',
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + '.upload')
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => ALLOWED_UPLOAD.test(file.mimetype) ? cb(null, true) : cb(new HttpError(415, 'รองรับเฉพาะ JPG, PNG, GIF, WEBP, MP4, WEBM'))
});
const uploadLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, keyGenerator: req => `user:${req.user.id}` });
const renameFile = promisify(fs.rename);
const removeFile = file => fs.promises.unlink(file).catch(() => {});

r.post('/upload', can('article.manage'), uploadLimiter, upload.single('file'), h(async (req, res) => {
  if (!req.file) bad('ไม่พบไฟล์');
  const detected = validateMedia(await fs.promises.readFile(req.file.path), req.file.mimetype);
  if (!detected) { await removeFile(req.file.path); bad('ชนิดไฟล์ไม่ตรงกับเนื้อหาไฟล์', 400); }
  const filename = crypto.randomBytes(16).toString('hex') + detected.ext;
  const destination = path.join(path.dirname(req.file.path), filename);
  await renameFile(req.file.path, destination);
  res.json({ url: '/uploads/' + filename, type: detected.mime.startsWith('video/') ? 'video' : 'image' });
}));

r.post('/article-categories', can('article.manage'), h(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) bad('กรุณากรอกชื่อหมวดหมู่');
  await q('INSERT INTO article_categories (name,slug) VALUES (?,?)', [name, 'c-' + Date.now().toString(36)]);
  res.status(201).json({ ok: true });
}));

r.delete('/article-categories/:id', can('article.manage'), h(async (req, res) => {
  await q('DELETE FROM article_categories WHERE id=?', [+req.params.id]);
  res.json({ ok: true });
}));

r.get('/articles', can('article.manage'), h(async (req, res) => res.json(await q(`SELECT a.id,a.title,a.kind,a.status,a.category_id,c.name category,a.published_at,a.view_count
  FROM articles a JOIN article_categories c ON c.id=a.category_id ORDER BY a.id DESC LIMIT 200`))));

r.get('/articles/:id', can('article.manage'), h(async (req, res) => {
  const article = await one('SELECT * FROM articles WHERE id=?', [+req.params.id]);
  if (!article) bad('ไม่พบบทความ', 404);
  article.media = await q('SELECT media_type,url,caption FROM article_media WHERE article_id=? ORDER BY sort_order,id', [article.id]);
  res.json(article);
}));

// แทนที่รายการสื่อของบทความทั้งหมด
async function saveMedia(c, articleId, media) {
  await c.query('DELETE FROM article_media WHERE article_id=?', [articleId]);
  for (const [i, m] of media.entries()) {
    await c.query('INSERT INTO article_media (article_id,media_type,url,caption,sort_order) VALUES (?,?,?,?,?)', [articleId, m.media_type, m.url, m.caption || null, i]);
  }
}

r.post('/articles', can('article.manage'), h(async (req, res) => {
  const b = articleSchema.parse(req.body);
  const slug = 'a-' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex');
  const id = await tx(async c => {
    const [ins] = await c.query(`INSERT INTO articles (category_id,author_id,kind,title,slug,excerpt,content,cover_url,status,published_at)
      VALUES (?,?,?,?,?,?,?,?,?,IF(?="published",NOW(),NULL))`,
    [b.category_id, req.user.id, b.kind, b.title, slug, b.excerpt || null, b.content, b.cover_url || null, b.status, b.status]);
    await saveMedia(c, ins.insertId, b.media);
    return ins.insertId;
  });
  res.status(201).json({ id });
}));

r.put('/articles/:id', can('article.manage'), h(async (req, res) => {
  const b = articleSchema.parse(req.body);
  const id = +req.params.id;
  await tx(async c => {
    await c.query(`UPDATE articles SET category_id=?,kind=?,title=?,excerpt=?,content=?,cover_url=?,status=?,published_at=IF(?="published",IFNULL(published_at,NOW()),published_at) WHERE id=?`,
      [b.category_id, b.kind, b.title, b.excerpt || null, b.content, b.cover_url || null, b.status, b.status, id]);
    await saveMedia(c, id, b.media);
  });
  res.json({ ok: true });
}));

r.delete('/articles/:id', can('article.manage'), h(async (req, res) => {
  await q('DELETE FROM articles WHERE id=?', [+req.params.id]);
  res.json({ ok: true });
}));

export default r;
