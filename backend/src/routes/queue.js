import { Router } from 'express';
import dayjs from 'dayjs';
import { q, one, tx } from '../db.js';
import { h, bad, qLabel } from '../util.js';
import { auth, allow, can } from '../auth.js';
import { notify } from '../notify.js';
import { emitQueue, getAppt } from './appointments.js';
import { slotsFor } from '../availability.js';
import { ACTIVE_QUEUE_SQL, INACTIVE_STATUS_SQL } from '../constants.js';

const r = Router();
r.use(auth, allow('staff', 'admin', 'doctor'), can('queue.manage'));

// คิวของวันนี้ในแผนก; แพทย์เห็นเฉพาะคิวของตัวเอง
r.get('/board', h(async (req, res) => {
  const date = req.query.date || dayjs().format('YYYY-MM-DD');
  let dept = +req.query.department_id;
  if (req.user.role === 'doctor') {
    const own = await one('SELECT department_id FROM doctors WHERE id=? AND user_id=? AND is_active=1', [req.user.doctor_id, req.user.id]);
    if (!own) bad('ไม่พบข้อมูลแพทย์', 403);
    if (dept && dept !== own.department_id) bad('ดูคิวได้เฉพาะแผนกของคุณ', 403);
    dept = own.department_id;
  }
  if (!dept) bad('ระบุแผนก');

  const params = [date, dept];
  let doctorFilter = '';
  if (req.user.role === 'doctor') {
    doctorFilter = ' AND (a.doctor_id IS NULL OR a.doctor_id=?)';
    params.push(req.user.doctor_id);
  }
  const rows = await q(`SELECT a.id,a.doctor_id,a.queue_prefix,a.queue_no,a.start_time,a.status,u.full_name patient_name,d.display_name doctor_name
    FROM appointments a JOIN users u ON u.id=a.patient_id LEFT JOIN doctors d ON d.id=a.doctor_id
    WHERE a.appointment_date=? AND a.department_id=? AND a.status NOT IN ${INACTIVE_STATUS_SQL}${doctorFilter}
    ORDER BY a.start_time,a.id`, params);
  const doctorSlots = req.user.role === 'doctor'
    ? new Set((await slotsFor(date, req.user.doctor_id, { allowPast: true })).filter(s => s.available).map(s => s.start))
    : null;
  const result = rows.map(x => ({ ...x, queue_label: qLabel(x), can_claim: !!doctorSlots && !x.doctor_id && doctorSlots.has(x.start_time.slice(0, 5)) }));
  res.json(req.user.role === 'doctor' ? result.filter(x => x.doctor_id || x.can_claim) : result);
}));

// แพทย์รับคิวที่ยังไม่มีผู้ดูแล จากนั้นคิวจะปรากฏในรายการของแพทย์คนนั้น
r.post('/claim/:id', h(async (req, res) => {
  if (req.user.role !== 'doctor' || !req.user.doctor_id) bad('เฉพาะแพทย์เท่านั้นที่รับคิวได้', 403);
  const appointment = await one('SELECT * FROM appointments WHERE id=?', [+req.params.id]);
  if (!appointment) bad('ไม่พบรายการจอง', 404);
  if (!['confirmed', 'checked_in'].includes(appointment.status)) bad('คิวนี้ไม่อยู่ในสถานะที่รับได้', 409);
  if (appointment.doctor_id) bad('มีแพทย์รับคิวนี้แล้ว', 409);

  const doctor = await one('SELECT id,department_id FROM doctors WHERE id=? AND user_id=? AND is_active=1', [req.user.doctor_id, req.user.id]);
  if (!doctor || doctor.department_id !== appointment.department_id) bad('คิวนี้ไม่ได้อยู่ในแผนกของคุณ', 403);
  const slot = (await slotsFor(appointment.appointment_date, doctor.id, { allowPast: true })).find(s => s.start === appointment.start_time.slice(0, 5));
  if (!slot?.available) bad('คุณไม่เข้าเวรหรือมีคิวอื่นในช่วงเวลานี้', 409);

  try {
    const result = await q("UPDATE appointments SET doctor_id=?,end_time=? WHERE id=? AND doctor_id IS NULL AND status IN ('confirmed','checked_in')", [doctor.id, slot.end + ':00', appointment.id]);
    if (!result.affectedRows) bad('มีแพทย์รับคิวนี้ไปแล้ว', 409);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') bad('คุณมีคิวในช่วงเวลานี้แล้ว', 409);
    throw e;
  }
  await q('INSERT INTO appointment_logs (appointment_id,actor_id,action,from_status,to_status,detail) VALUES (?,?,?,?,?,?)',
    [appointment.id, req.user.id, 'claim', appointment.status, appointment.status, JSON.stringify({ doctor_id: doctor.id })]);
  const accepted = await getAppt(appointment.id);
  notify(accepted.patient_id, 'appointment_confirmed', `แพทย์ ${accepted.doctor_name} รับคิว ${accepted.queue_label} แล้ว`, `วันที่ ${accepted.appointment_date} เวลา ${accepted.start_time.slice(0, 5)} น. ${accepted.department_name}`, { type: 'appointment', id: accepted.id });
  emitQueue(accepted);
  res.json(accepted);
}));

// เรียกคิวถัดไป: คิวที่กำลังรับบริการเสร็จสิ้น แล้วเลื่อนคิวที่รออยู่ขึ้นมาเป็น in_service
r.post('/call-next', h(async (req, res) => {
  if (req.user.role === 'doctor') bad('แพทย์รับคิวจากรายการรอรับด้วยตนเอง', 403);
  const dept = +req.body.department_id;
  if (!dept) bad('ระบุแผนก');
  const date = dayjs().format('YYYY-MM-DD');

  const next = await tx(async c => {
    const [[current]] = await c.query('SELECT current_appointment_id FROM queue_state WHERE queue_date=? AND department_id=?', [date, dept]);
    if (current?.current_appointment_id) await c.query("UPDATE appointments SET status='completed',completed_at=NOW() WHERE id=? AND status='in_service'", [current.current_appointment_id]);
    const [[n]] = await c.query(`SELECT id FROM appointments WHERE appointment_date=? AND department_id=? AND doctor_id IS NOT NULL AND status IN ('checked_in','confirmed')
      ORDER BY FIELD(status,'checked_in','confirmed'),start_time,id LIMIT 1`, [date, dept]);
    if (n) {
      await c.query("UPDATE appointments SET status='in_service',started_at=NOW() WHERE id=?", [n.id]);
      await c.query('INSERT INTO queue_state (queue_date,department_id,current_appointment_id) VALUES (?,?,?) ON DUPLICATE KEY UPDATE current_appointment_id=VALUES(current_appointment_id)', [date, dept, n.id]);
    }
    return n;
  });
  emitQueue({ appointment_date: date, department_id: dept });

  // แจ้งผู้ที่เหลืออีก 2 คิว
  const waiting = await q(`SELECT id,patient_id,queue_prefix,queue_no FROM appointments WHERE appointment_date=? AND department_id=? AND status IN ${ACTIVE_QUEUE_SQL} ORDER BY start_time,id`, [date, dept]);
  const near = waiting[2];
  if (near) await notify(near.patient_id, 'queue_near', 'ใกล้ถึงคิวของคุณแล้ว', `คิว ${qLabel(near)} เหลืออีก 2 คิวก่อนถึงคุณ กรุณาเตรียมตัวที่หน้าห้องบริการ`, { type: 'appointment', id: near.id });
  res.json({ ok: true, next_id: next?.id || null });
}));

r.post('/check-in/:id', h(async (req, res) => {
  const a = await one('SELECT * FROM appointments WHERE id=?', [+req.params.id]);
  if (!a) bad('ไม่พบรายการจอง', 404);
  if (!a.doctor_id) bad('กรุณารอแพทย์รับคิวก่อนเช็กอิน');
  if (req.user.role === 'doctor' && a.doctor_id !== req.user.doctor_id) bad('ไม่มีสิทธิ์เช็กอินคิวนี้', 403);
  await q("UPDATE appointments SET status='checked_in',checked_in_at=NOW() WHERE id=? AND status='confirmed'", [a.id]);
  emitQueue(a);
  res.json({ ok: true });
}));

export default r;
