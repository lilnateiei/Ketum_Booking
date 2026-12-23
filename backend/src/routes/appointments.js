import { Router } from 'express';
import dayjs from 'dayjs';
import { z } from 'zod';
import { q, one, tx } from '../db.js';
import { h, bad, thDate, qLabel } from '../util.js';
import { auth, hasPerm } from '../auth.js';
import { slotsFor, dayInfo } from '../availability.js';
import { notify } from '../notify.js';
import { getIO } from '../realtime.js';
import { INACTIVE_STATUS_SQL, ACTIVE_QUEUE_SQL } from '../constants.js';

const r = Router();
r.use(auth);

// ---------- ข้อมูลนัด ----------
export async function getAppt(id) {
  const a = await one(`SELECT a.*,d.display_name doctor_name,d.user_id doctor_user_id,dp.name_th department_name
    FROM appointments a JOIN doctors d ON d.id=a.doctor_id JOIN departments dp ON dp.id=a.department_id WHERE a.id=?`, [id]);
  return a && { ...a, queue_label: qLabel(a) };
}

// แจ้งหน้าจอคิวให้รีเฟรชเมื่อคิวของวัน/แผนกนั้นเปลี่ยน
export const emitQueue = a => getIO()?.to(`queue:${a.appointment_date}:${a.department_id}`)
  .emit('queue:update', { date: a.appointment_date, department_id: a.department_id });

const log = (id, actor, action, from, to, detail) =>
  q('INSERT INTO appointment_logs (appointment_id,actor_id,action,from_status,to_status,detail) VALUES (?,?,?,?,?,?)',
    [id, actor, action, from, to, detail ? JSON.stringify(detail) : null]);

// ผู้ใช้บริการดูได้เฉพาะนัดของตัวเอง
async function ownAppointment(req, id) {
  const a = await getAppt(id);
  if (!a) bad('ไม่พบรายการจอง', 404);
  if (req.user.role === 'patient' && a.patient_id !== req.user.id) bad('ไม่มีสิทธิ์', 403);
  return a;
}

// ผู้ใช้บริการต้องเลื่อน/ยกเลิกล่วงหน้าตามจำนวนชั่วโมงที่ตั้งไว้
async function checkLead(a) {
  const row = await one("SELECT v FROM settings WHERE k='cancel_before_hours'");
  const hrs = +row?.v || 2;
  if (dayjs(`${a.appointment_date} ${a.start_time}`).diff(dayjs(), 'hour', true) < hrs) bad(`ต้องเลื่อน/ยกเลิกล่วงหน้าอย่างน้อย ${hrs} ชั่วโมง`);
}

// ตรวจวัน เวลา แพทย์ และจำนวนคิวก่อนสร้างนัด
// skipCapDate: วันเดิมของนัดที่กำลังเลื่อน ไม่นับเป็นการเกินโควตา
async function prepare(b, skipCapDate) {
  const doc = await one('SELECT * FROM doctors WHERE id=? AND is_active=1', [b.doctor_id]);
  if (!doc) bad('ไม่พบแพทย์', 404);

  const today = dayjs().startOf('day'), d = dayjs(b.date);
  if (d.isBefore(today)) bad('ไม่สามารถจองย้อนหลังได้');
  if (d.diff(today, 'day') > 60) bad('จองล่วงหน้าได้ไม่เกิน 60 วัน');

  const slot = (await slotsFor(b.date, doc.id)).find(s => s.start === b.start_time);
  if (!slot) bad('ช่วงเวลานี้ไม่เปิดให้บริการ', 409);
  if (!slot.available) bad('ช่วงเวลานี้ถูกจองแล้ว หรือเลยเวลาไปแล้ว', 409);
  if (skipCapDate !== b.date && (await dayInfo(b.date, doc.department_id)).left <= 0) bad('วันนี้คิวเต็มแล้ว', 409);
  return { doc, slot };
}

// ออกเลขคิวแบบ atomic ด้วย queue_counters แล้วสร้างนัดใน transaction เดียวกัน
async function createAppt(c, { patient_id, doc, date, slot, service_id = null, note = null, from = null }) {
  await c.query('INSERT INTO queue_counters (counter_date,department_id,last_no) VALUES (?,?,LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE last_no=LAST_INSERT_ID(last_no+1)', [date, doc.department_id]);
  const [[{ n }]] = await c.query('SELECT LAST_INSERT_ID() n');
  const [[dp]] = await c.query('SELECT queue_prefix FROM departments WHERE id=?', [doc.department_id]);
  const [ins] = await c.query(`INSERT INTO appointments (patient_id,doctor_id,department_id,service_id,appointment_date,start_time,end_time,queue_prefix,queue_no,rescheduled_from_id,note)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  [patient_id, doc.id, doc.department_id, service_id, date, slot.start + ':00', slot.end + ':00', dp.queue_prefix, n, from, note]);
  return ins.insertId;
}

// ตั้งเวลาแจ้งเตือนล่วงหน้า: ก่อนวันนัด 1 วัน (09:00) และก่อนเวลานัด 1 ชั่วโมง
async function scheduleReminders(a) {
  await q('DELETE FROM reminder_jobs WHERE appointment_id=?', [a.id]);
  const now = dayjs(), start = dayjs(`${a.appointment_date} ${a.start_time}`);
  const jobs = [['day_before', dayjs(a.appointment_date).subtract(1, 'day').hour(9)], ['hour_before', start.subtract(1, 'hour')]];
  for (const [kind, t] of jobs) {
    if (t.isAfter(now)) await q('INSERT IGNORE INTO reminder_jobs (appointment_id,kind,run_at) VALUES (?,?,?)', [a.id, kind, t.format('YYYY-MM-DD HH:mm:ss')]);
  }
}

// หลังสร้างนัดใหม่แล้ว: อ่านข้อมูลนัด บันทึก log และตั้งการแจ้งเตือน
async function finishNew(id, actorId, detail) {
  const a = await getAppt(id);
  await log(id, actorId, 'create', null, 'confirmed', detail);
  await scheduleReminders(a);
  return a;
}

const bodyText = a => `วันที่ ${thDate(a.appointment_date)} เวลา ${a.start_time.slice(0, 5)} น. ${a.department_name} ${a.doctor_name}`;
const schema = z.object({
  doctor_id: z.number().int(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start_time: z.string().regex(/^\d{2}:\d{2}$/),
  service_id: z.number().int().optional(), note: z.string().max(500).optional()
});

// ---------- การจอง เลื่อน ยกเลิก ----------
r.post('/', h(async (req, res) => {
  if (req.user.role !== 'patient') bad('เฉพาะผู้ใช้บริการเท่านั้นที่จองคิวได้', 403);
  const b = schema.parse(req.body);
  const { doc, slot } = await prepare(b);

  const sameTimeBooked = await one(`SELECT 1 x FROM appointments WHERE patient_id=? AND appointment_date=? AND start_time=? AND status NOT IN ${INACTIVE_STATUS_SQL}`,
    [req.user.id, b.date, slot.start + ':00']);
  if (sameTimeBooked) bad('คุณมีคิวในวันและเวลานี้แล้ว', 409);

  const id = await tx(c => createAppt(c, { patient_id: req.user.id, doc, date: b.date, slot, service_id: b.service_id, note: b.note }));
  const a = await finishNew(id, req.user.id);
  notify(a.patient_id, 'appointment_confirmed', `ยืนยันการจองคิว ${a.queue_label}`, bodyText(a), { type: 'appointment', id });
  emitQueue(a);
  res.status(201).json(a);
}));

// เลื่อนนัด: นัดเดิมเป็น rescheduled แล้วสร้างนัดใหม่ที่ชี้กลับไปยังนัดเดิม
r.post('/:id/reschedule', h(async (req, res) => {
  const old = await ownAppointment(req, +req.params.id);
  if (old.status !== 'confirmed') bad('เลื่อนได้เฉพาะคิวที่ยืนยันแล้ว');
  if (req.user.role === 'patient') await checkLead(old);

  const b = schema.parse(req.body);
  if (b.date === old.appointment_date && b.doctor_id === old.doctor_id && b.start_time === old.start_time.slice(0, 5)) bad('กรุณาเลือกวันหรือเวลาใหม่');
  const { doc, slot } = await prepare(b, old.appointment_date);

  const id = await tx(async c => {
    await c.query("UPDATE appointments SET status='rescheduled' WHERE id=?", [old.id]); // ปล่อย slot_lock เดิมก่อน
    return createAppt(c, { patient_id: old.patient_id, doc, date: b.date, slot, service_id: old.service_id, note: old.note, from: old.id });
  });
  await q('DELETE FROM reminder_jobs WHERE appointment_id=?', [old.id]);
  await log(old.id, req.user.id, 'reschedule', 'confirmed', 'rescheduled', { to: id });

  const a = await finishNew(id, req.user.id, { from: old.id });
  notify(a.patient_id, 'appointment_rescheduled', `เลื่อนนัดเป็นคิว ${a.queue_label}`, bodyText(a), { type: 'appointment', id });
  emitQueue(old); emitQueue(a);
  res.json(a);
}));

r.post('/:id/cancel', h(async (req, res) => {
  const a = await ownAppointment(req, +req.params.id);
  if (a.status !== 'confirmed') bad('ยกเลิกได้เฉพาะคิวที่ยืนยันแล้ว');
  if (req.user.role === 'patient') await checkLead(a);

  await q("UPDATE appointments SET status='cancelled',cancel_reason=? WHERE id=?", [req.body?.reason || null, a.id]);
  await q('DELETE FROM reminder_jobs WHERE appointment_id=?', [a.id]);
  await log(a.id, req.user.id, 'cancel', a.status, 'cancelled');
  notify(a.patient_id, 'appointment_cancelled', `ยกเลิกคิว ${a.queue_label} แล้ว`, bodyText(a), { type: 'appointment', id: a.id });
  emitQueue(a);
  res.json({ ok: true });
}));

// เจ้าหน้าที่หรือแพทย์เปลี่ยนสถานะคิว
r.patch('/:id/status', h(async (req, res) => {
  const { status } = z.object({ status: z.enum(['confirmed', 'checked_in', 'in_service', 'completed', 'cancelled', 'no_show']) }).parse(req.body);
  const a = await getAppt(+req.params.id);
  if (!a) bad('ไม่พบรายการจอง', 404);

  const canChange = req.user.role === 'admin'
    || (req.user.role === 'staff' && await hasPerm(req.user, 'appointment.manage'))
    || (req.user.role === 'doctor' && a.doctor_id === req.user.doctor_id);
  if (!canChange) bad('ไม่มีสิทธิ์เปลี่ยนสถานะคิว', 403);

  await q(`UPDATE appointments SET status=?,checked_in_at=IF(?='checked_in',NOW(),checked_in_at),started_at=IF(?='in_service',NOW(),started_at),completed_at=IF(?='completed',NOW(),completed_at) WHERE id=?`,
    [status, status, status, status, a.id]);
  await log(a.id, req.user.id, 'status', a.status, status);
  if (status === 'cancelled') notify(a.patient_id, 'appointment_cancelled', `คิว ${a.queue_label} ถูกยกเลิกโดยเจ้าหน้าที่`, bodyText(a), { type: 'appointment', id: a.id });
  emitQueue(a);
  res.json({ ok: true });
}));

// ---------- ติดตามคิว: คิวปัจจุบัน จำนวนคิวก่อนหน้า เวลารอโดยประมาณ ----------
export async function trackInfo(a) {
  const dept = await one('SELECT avg_service_minutes m FROM departments WHERE id=?', [a.department_id]);
  const rows = await q(`SELECT id,queue_prefix,queue_no,status FROM appointments WHERE appointment_date=? AND department_id=? AND status IN ${ACTIVE_QUEUE_SQL} ORDER BY start_time,id`,
    [a.appointment_date, a.department_id]);
  const serving = rows.find(x => x.status === 'in_service');
  const lastDone = !serving && await one("SELECT queue_prefix,queue_no FROM appointments WHERE appointment_date=? AND department_id=? AND status='completed' ORDER BY completed_at DESC LIMIT 1",
    [a.appointment_date, a.department_id]);
  const idx = rows.findIndex(x => x.id === a.id);
  const ahead = idx < 0 ? 0 : idx;
  const current = serving ? qLabel(serving) : lastDone ? qLabel(lastDone) : '-';
  return {
    id: a.id, queue_label: a.queue_label, status: a.status, date: a.appointment_date, current_queue: current,
    serving: !!serving, ahead, wait_minutes: ahead * (dept?.m || 10), updated_at: new Date()
  };
}
r.get('/:id/track', h(async (req, res) => res.json(await trackInfo(await ownAppointment(req, +req.params.id)))));
r.get('/:id', h(async (req, res) => res.json(await ownAppointment(req, +req.params.id))));

export default r;
