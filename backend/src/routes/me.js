import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { q, one } from '../db.js';
import { h, bad, qLabel } from '../util.js';
import { auth, fullUser } from '../auth.js';
const r = Router(); r.use(auth);
r.get('/', h(async (req, res) => res.json(await fullUser(req.user.id))));
r.put('/', h(async (req, res) => {
  const b = z.object({ full_name: z.string().trim().min(2), phone: z.string().max(20).nullish(), birth_date: z.string().nullish().or(z.literal('')), line_user_id: z.string().max(64).nullish().or(z.literal('')) }).parse(req.body);
  await q('UPDATE users SET full_name=?,phone=?,birth_date=?,line_user_id=? WHERE id=?', [b.full_name, b.phone || null, b.birth_date || null, b.line_user_id || null, req.user.id]);
  res.json(await fullUser(req.user.id));
}));
r.put('/password', h(async (req, res) => {
  const b = z.object({ old_password: z.string(), new_password: z.string().min(8, 'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร') }).parse(req.body);
  const u = await one('SELECT password_hash FROM users WHERE id=?', [req.user.id]);
  if (!bcrypt.compareSync(b.old_password, u.password_hash)) bad('รหัสผ่านเดิมไม่ถูกต้อง');
  await q('UPDATE users SET password_hash=? WHERE id=?', [bcrypt.hashSync(b.new_password, 10), req.user.id]);
  await q('UPDATE refresh_tokens SET revoked_at=NOW() WHERE user_id=? AND revoked_at IS NULL', [req.user.id]);
  res.json({ ok: true });
}));
r.get('/prefs', h(async (req, res) => {
  const p = Object.fromEntries((await q('SELECT channel,enabled FROM notification_prefs WHERE user_id=?', [req.user.id])).map(x => [x.channel, !!x.enabled]));
  res.json({ web: true, email: p.email ?? true, line: p.line ?? false });
}));
r.put('/prefs', h(async (req, res) => {
  for (const c of ['email', 'line']) if (typeof req.body[c] === 'boolean')
    await q('INSERT INTO notification_prefs (user_id,channel,enabled) VALUES (?,?,?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)', [req.user.id, c, req.body[c] ? 1 : 0]);
  res.json({ ok: true });
}));
r.get('/appointments', h(async (req, res) => {
  const col = req.user.role === 'doctor' ? 'a.doctor_id' : 'a.patient_id', val = req.user.role === 'doctor' ? req.user.doctor_id : req.user.id;
  const rows = await q(`SELECT a.*,d.display_name doctor_name,dp.name_th department_name,u.full_name patient_name FROM appointments a JOIN doctors d ON d.id=a.doctor_id
    JOIN departments dp ON dp.id=a.department_id JOIN users u ON u.id=a.patient_id WHERE ${col}=? ORDER BY a.appointment_date DESC,a.start_time DESC LIMIT 200`, [val]);
  res.json(rows.map(a => ({ ...a, queue_label: qLabel(a) })));
}));
r.get('/notifications', h(async (req, res) => {
  const rows = await q(`SELECT n.*,(SELECT GROUP_CONCAT(channel) FROM notification_deliveries WHERE notification_id=n.id) channels FROM notifications n WHERE user_id=? ORDER BY id DESC LIMIT 100`, [req.user.id]);
  res.json({ unread: rows.filter(n => !n.is_read).length, items: rows });
}));
r.post('/notifications/read', h(async (req, res) => {
  await q('UPDATE notifications SET is_read=1,read_at=NOW() WHERE user_id=? AND is_read=0', [req.user.id]); res.json({ ok: true });
}));
export default r;
