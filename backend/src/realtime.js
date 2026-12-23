import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { q, one } from './db.js';
let io; const online = new Map();
export const getIO = () => io;
export const isOnline = id => (online.get(id) || 0) > 0;
export function initSocket(server) {
  io = new Server(server, { cors: { origin: process.env.CLIENT_URL, credentials: true } });
  io.use((s, next) => { try { s.user = jwt.verify(s.handshake.auth.token, process.env.JWT_SECRET); next(); } catch { next(new Error('unauthorized')); } });
  io.on('connection', s => {
    const u = s.user; s.join('user:' + u.id);
    online.set(u.id, (online.get(u.id) || 0) + 1);
    if (u.role === 'doctor') io.emit('presence', { user_id: u.id, doctor_id: u.doctor_id, online: true });
    s.on('queue:watch', ({ date, department_id } = {}) => { if (date && department_id) s.join(`queue:${date}:${department_id}`); });
    s.on('chat:join', async ({ conversation_id } = {}) => {
      const c = await one('SELECT patient_id,current_doctor_id FROM chat_conversations WHERE id=?', [conversation_id]);
      if (!c) return;
      if (u.role === 'admin' || u.role === 'staff' || (u.role === 'doctor' && c.current_doctor_id === u.doctor_id) || c.patient_id === u.id) s.join('conv:' + conversation_id);
    });
    s.on('disconnect', async () => {
      const n = (online.get(u.id) || 1) - 1; n ? online.set(u.id, n) : online.delete(u.id);
      if (!n && u.role === 'doctor') {
        await q('UPDATE doctors SET last_seen_at=NOW() WHERE id=?', [u.doctor_id]).catch(() => {});
        io.emit('presence', { user_id: u.id, doctor_id: u.doctor_id, online: false });
      }
    });
  });
}
