import { Router } from 'express';
import dayjs from 'dayjs';
import { z } from 'zod';
import { q, one } from '../db.js';
import { h, bad } from '../util.js';
import { auth, allow, hasPerm } from '../auth.js';
import { notify } from '../notify.js';
import { getIO, isOnline } from '../realtime.js';

const r = Router();
r.use(auth);

const MESSAGE_SELECT = `SELECT m.id,m.conversation_id,m.sender_id,u.full_name sender_name,ro.code sender_role,m.doctor_id,dd.display_name doctor_name,m.body,m.delivered_at,m.read_at,m.created_at
  FROM chat_messages m JOIN users u ON u.id=m.sender_id JOIN roles ro ON ro.id=u.role_id LEFT JOIN doctors dd ON dd.id=m.doctor_id`;

// ข้อความระบบขึ้นต้นด้วย [ระบบ]
const SYSTEM_PREFIX = '[ระบบ]';

// เปิดแชทได้เฉพาะเวลาที่ตั้งไว้ของวันนี้
async function chatHours() {
  const row = await one('SELECT * FROM chat_hours WHERE weekday=?', [dayjs().day()]);
  const now = dayjs().format('HH:mm:ss');
  const open = !!(row && row.is_open && now >= row.open_time && now <= row.close_time);
  return { open, open_time: row?.open_time?.slice(0, 5), close_time: row?.close_time?.slice(0, 5), is_open_today: !!row?.is_open };
}

// ตรวจสิทธิ์เข้าห้องแชท: แอดมิน เจ้าหน้าที่ที่มี chat.manage ผู้ป่วยเจ้าของห้อง หรือแพทย์ที่ดูแลอยู่
async function access(req, id) {
  const conv = await one('SELECT c.*,d.user_id doctor_user_id,d.display_name doctor_name FROM chat_conversations c LEFT JOIN doctors d ON d.id=c.current_doctor_id WHERE c.id=?', [id]);
  if (!conv) bad('ไม่พบห้องแชท', 404);
  const { role, id: userId, doctor_id } = req.user;
  const allowed = role === 'admin'
    || (role === 'staff' && await hasPerm(req.user, 'chat.manage'))
    || (role === 'patient' && conv.patient_id === userId)
    || (role === 'doctor' && conv.current_doctor_id === doctor_id);
  if (!allowed) bad('ไม่มีสิทธิ์เข้าห้องแชทนี้', 403);
  return conv;
}

// ห้องแชทพร้อมข้อความล่าสุด 200 ข้อความ (เรียงจากเก่าไปใหม่)
async function conversationDetail(id) {
  const conv = await one(`SELECT c.id,c.patient_id,u.full_name patient_name,c.current_doctor_id,d.display_name doctor_name
    FROM chat_conversations c JOIN users u ON u.id=c.patient_id LEFT JOIN doctors d ON d.id=c.current_doctor_id WHERE c.id=?`, [id]);
  conv.messages = (await q(`${MESSAGE_SELECT} WHERE m.conversation_id=? ORDER BY m.id DESC LIMIT 200`, [id])).reverse();
  return conv;
}

// ส่ง event ไปยังผู้ป่วย ห้องแชท และแพทย์ที่ดูแลอยู่
const pushToConversation = (conv, event, payload) => getIO()?.to([
  'user:' + conv.patient_id,
  'conv:' + conv.id,
  ...(conv.doctor_user_id ? ['user:' + conv.doctor_user_id] : [])
]).emit(event, payload);

// ---------- สถานะแชทและแพทย์ ----------
r.get('/status', h(async (req, res) => {
  const doctors = await q('SELECT id,user_id,display_name,department_id,last_seen_at FROM doctors WHERE is_active=1 ORDER BY id');
  res.json({ ...(await chatHours()), doctors: doctors.map(({ user_id, ...d }) => ({ ...d, online: isOnline(user_id) })) });
}));

// ผู้ใช้บริการ: มีห้องแชทกลางห้องเดียว สร้างอัตโนมัติพร้อมแพทย์ล่าสุดที่เคยพบ
r.get('/me', allow('patient'), h(async (req, res) => {
  let conv = await one('SELECT id FROM chat_conversations WHERE patient_id=?', [req.user.id]);
  if (!conv) {
    const lastDoctor = await one('SELECT doctor_id id FROM appointments WHERE patient_id=? ORDER BY id DESC LIMIT 1', [req.user.id])
      || await one('SELECT id FROM doctors WHERE is_active=1 ORDER BY id LIMIT 1');
    const ins = await q('INSERT INTO chat_conversations (patient_id,current_doctor_id) VALUES (?,?)', [req.user.id, lastDoctor?.id || null]);
    conv = { id: ins.insertId };
    if (lastDoctor) await q('INSERT INTO chat_assignments (conversation_id,doctor_id,assigned_by) VALUES (?,?,?)', [conv.id, lastDoctor.id, req.user.id]);
  }
  res.json(await conversationDetail(conv.id));
}));

r.get('/conversations', allow('doctor', 'staff', 'admin'), h(async (req, res) => {
  const seeAll = req.user.role !== 'doctor';
  res.json(await q(`SELECT c.id,c.patient_id,u.full_name patient_name,c.current_doctor_id,d.display_name doctor_name,c.last_message_at,
    (SELECT body FROM chat_messages WHERE conversation_id=c.id ORDER BY id DESC LIMIT 1) last_body,
    (SELECT COUNT(*) FROM chat_messages WHERE conversation_id=c.id AND read_at IS NULL AND sender_id=c.patient_id) unread
    FROM chat_conversations c JOIN users u ON u.id=c.patient_id LEFT JOIN doctors d ON d.id=c.current_doctor_id
    WHERE (? OR c.current_doctor_id=?) ORDER BY c.last_message_at DESC,c.id DESC`, [seeAll ? 1 : 0, req.user.doctor_id || 0]));
}));

r.get('/conversations/:id', h(async (req, res) => {
  await access(req, +req.params.id);
  res.json(await conversationDetail(+req.params.id));
}));

// ---------- ข้อความ ----------
r.post('/conversations/:id/messages', h(async (req, res) => {
  const conv = await access(req, +req.params.id);
  const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);

  if (!['admin', 'staff'].includes(req.user.role)) {
    const hours = await chatHours();
    if (!hours.open) bad(`ขณะนี้อยู่นอกเวลาให้บริการแชท${hours.open_time ? ` (${hours.open_time}–${hours.close_time} น.)` : ''}`, 403);
  }

  const doctorId = req.user.role === 'doctor' ? req.user.doctor_id : conv.current_doctor_id;
  const recipientUserId = req.user.role === 'patient' ? conv.doctor_user_id : conv.patient_id;
  const recipientOnline = recipientUserId && isOnline(recipientUserId);
  const ins = await q('INSERT INTO chat_messages (conversation_id,sender_id,doctor_id,body,delivered_at) VALUES (?,?,?,?,IF(?,NOW(),NULL))',
    [conv.id, req.user.id, doctorId, body, recipientOnline ? 1 : 0]);
  await q('UPDATE chat_conversations SET last_message_at=NOW() WHERE id=?', [conv.id]);

  const message = await one(`${MESSAGE_SELECT} WHERE m.id=?`, [ins.insertId]);
  pushToConversation(conv, 'chat:message', message);
  if (recipientUserId) {
    const senderName = message.sender_role === 'doctor' ? message.doctor_name : message.sender_name;
    notify(recipientUserId, 'chat_message', `ข้อความใหม่จาก ${senderName}`, body.slice(0, 100), { type: 'chat', id: conv.id });
  }
  res.status(201).json(message);
}));

r.post('/conversations/:id/read', h(async (req, res) => {
  const conv = await access(req, +req.params.id);
  await q('UPDATE chat_messages SET read_at=NOW(),delivered_at=IFNULL(delivered_at,NOW()) WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL', [conv.id, req.user.id]);
  pushToConversation(conv, 'chat:read', { conversation_id: conv.id, by: req.user.id });
  res.json({ ok: true });
}));

// ---------- เปลี่ยนแพทย์ผู้ดูแลการสนทนา ----------
r.patch('/conversations/:id/doctor', allow('doctor', 'staff', 'admin'), h(async (req, res) => {
  const conv = await access(req, +req.params.id);
  const { doctor_id } = z.object({ doctor_id: z.number().int() }).parse(req.body);
  const doctor = await one('SELECT id,user_id,display_name FROM doctors WHERE id=? AND is_active=1', [doctor_id]);
  if (!doctor) bad('ไม่พบแพทย์', 404);
  if (doctor.id === conv.current_doctor_id) return res.json({ ok: true });

  await q('UPDATE chat_assignments SET ended_at=NOW() WHERE conversation_id=? AND ended_at IS NULL', [conv.id]);
  await q('INSERT INTO chat_assignments (conversation_id,doctor_id,assigned_by) VALUES (?,?,?)', [conv.id, doctor.id, req.user.id]);
  await q('UPDATE chat_conversations SET current_doctor_id=?,last_message_at=NOW() WHERE id=?', [doctor.id, conv.id]);

  const ins = await q('INSERT INTO chat_messages (conversation_id,sender_id,doctor_id,body) VALUES (?,?,?,?)',
    [conv.id, req.user.id, doctor.id, `${SYSTEM_PREFIX} เปลี่ยนแพทย์ผู้ดูแลเป็น ${doctor.display_name}`]);
  const message = await one(`${MESSAGE_SELECT} WHERE m.id=?`, [ins.insertId]);
  const newTargets = { ...conv, doctor_user_id: doctor.user_id };
  const doctorEvent = { conversation_id: conv.id, doctor_id: doctor.id, doctor_name: doctor.display_name };
  pushToConversation(newTargets, 'chat:message', message);
  pushToConversation(newTargets, 'chat:doctor', doctorEvent);
  if (conv.doctor_user_id) getIO()?.to('user:' + conv.doctor_user_id).emit('chat:doctor', doctorEvent);

  const patient = await one('SELECT full_name FROM users WHERE id=?', [conv.patient_id]);
  notify(doctor.user_id, 'chat_message', 'มีห้องแชทใหม่ถูกมอบหมายให้คุณ', `ผู้ใช้บริการ: ${patient.full_name}`, { type: 'chat', id: conv.id });
  res.json({ ok: true });
}));

export default r;
