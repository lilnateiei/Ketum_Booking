import { Router } from 'express';
import dayjs from 'dayjs';
import { q } from '../db.js';
import { h } from '../util.js';
import { dayInfo, slotsForDepartment } from '../availability.js';
import { availabilityDaysSchema, availabilitySlotsSchema } from '../validation.js';
const r = Router();
r.get('/departments', h(async (req, res) => res.json(await q('SELECT id,code,name_th,queue_prefix,avg_service_minutes FROM departments WHERE is_active=1 ORDER BY id'))));
r.get('/doctors', h(async (req, res) => {
  const { department_id, date } = req.query, p = [];
  let sql = 'SELECT d.id,d.display_name,d.specialty,d.photo_url,d.department_id FROM doctors d WHERE d.is_active=1';
  if (department_id) { sql += ' AND d.department_id=?'; p.push(department_id); }
  if (date) {
    sql += ' AND EXISTS(SELECT 1 FROM doctor_schedules s WHERE s.doctor_id=d.id AND s.weekday=? AND s.is_active=1) AND NOT EXISTS(SELECT 1 FROM doctor_leaves l WHERE l.doctor_id=d.id AND l.leave_date=?)';
    p.push(dayjs(date).day(), date);
  }
  res.json(await q(sql + ' ORDER BY d.id', p));
}));
// สถานะรายวัน ว่าง/ใกล้เต็ม/เต็ม + จำนวนคิวที่เหลือ
r.get('/availability/days', h(async (req, res) => {
  const { department_id: dept, from: startDate, days: n } = availabilityDaysSchema.parse(req.query);
  const from = dayjs(startDate || undefined);
  res.json(await Promise.all([...Array(n)].map((_, i) => dayInfo(from.add(i, 'day').format('YYYY-MM-DD'), dept))));
}));
r.get('/availability/slots', h(async (req, res) => {
  const { date, department_id } = availabilitySlotsSchema.parse(req.query);
  res.json(await slotsForDepartment(date, department_id));
}));
export default r;
