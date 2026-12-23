import { Router } from 'express';
import dayjs from 'dayjs';
import { q, one, tx } from '../db.js';
import { h, bad, qLabel } from '../util.js';
import { auth, allow, can } from '../auth.js';
import { notify } from '../notify.js';
import { emitQueue } from './appointments.js';
import { ACTIVE_QUEUE_SQL, INACTIVE_STATUS_SQL } from '../constants.js';

const r = Router();
r.use(auth, allow('staff', 'admin', 'doctor'), can('queue.manage'));

// คิวของวันนี้ในแผนก; แพทย์เห็นเฉพาะคิวของตัวเอง
r.get('/board', h(async (req, res) => {
  const date = req.query.date || dayjs().format('YYYY-MM-DD');
  const dept = +req.query.department_id;
  if (!dept) bad('ระบุแผนก');

  const params = [date, dept];
  let doctorFilter = '';
  if (req.user.role === 'doctor') {
    doctorFilter = ' AND a.doctor_id=?';
    params.push(req.user.doctor_id);
  }
  const rows = await q(`SELECT a.id,a.queue_prefix,a.queue_no,a.start_time,a.status,u.full_name patient_name,d.display_name doctor_name
    FROM appointments a JOIN users u ON u.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id
    WHERE a.appointment_date=? AND a.department_id=? AND a.status NOT IN ${INACTIVE_STATUS_SQL}${doctorFilter}
    ORDER BY a.start_time,a.id`, params);
  res.json(rows.map(x => ({ ...x, queue_label: qLabel(x) })));
}));

// เรียกคิวถัดไป: คิวที่กำลังรับบริการเสร็จสิ้น แล้วเลื่อนคิวที่รออยู่ขึ้นมาเป็น in_service
r.post('/call-next', h(async (req, res) => {
  const dept = +req.body.department_id;
  if (!dept) bad('ระบุแผนก');
  const date = dayjs().format('YYYY-MM-DD');

  const next = await tx(async c => {
    await c.query("UPDATE appointments SET status='completed',completed_at=NOW() WHERE appointment_date=? AND department_id=? AND status='in_service'", [date, dept]);
    const [[n]] = await c.query(`SELECT id FROM appointments WHERE appointment_date=? AND department_id=? AND status IN ('checked_in','confirmed')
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
  await q("UPDATE appointments SET status='checked_in',checked_in_at=NOW() WHERE id=? AND status='confirmed'", [a.id]);
  emitQueue(a);
  res.json({ ok: true });
}));

export default r;
