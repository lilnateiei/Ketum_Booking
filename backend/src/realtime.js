import { Server } from 'socket.io';
import { q, one } from './db.js';
import { fullUser, hasPerm, verifyAccessToken } from './auth.js';
import { corsOrigin } from './origins.js';
import { mayAccessConversation } from './access-policy.js';
let io; const online = new Map();
export const getIO = () => io;
export const isOnline = id => (online.get(id) || 0) > 0;
export const disconnectUser = id => io?.in('user:' + id).disconnectSockets(true);
export const disconnectRole = role => io?.in('role:' + role).disconnectSockets(true);
export function initSocket(server) {
  io = new Server(server, { cors: { origin: corsOrigin, credentials: true } });
  io.use((s, next) => {
    let payload;
    try { payload = verifyAccessToken(s.handshake.auth?.token); }
    catch { return next(new Error('unauthorized')); }
    fullUser(payload.id).then(user => {
      if (!user || user.status !== 'active') return next(new Error('unauthorized'));
      s.user = { id: user.id, role: user.role, doctor_id: user.doctor_id || null };
      next();
    }).catch(next);
  });
  io.on('connection', s => {
    const u = s.user; s.join(['user:' + u.id, 'role:' + u.role]);
    online.set(u.id, (online.get(u.id) || 0) + 1);
    if (u.role === 'doctor') io.emit('presence', { user_id: u.id, doctor_id: u.doctor_id, online: true });
    s.on('queue:watch', ({ date, department_id } = {}) => { if (date && department_id) s.join(`queue:${date}:${department_id}`); });
    s.on('chat:join', async ({ conversation_id } = {}) => {
      try {
        if (!Number.isSafeInteger(Number(conversation_id)) || Number(conversation_id) < 1) return;
        const c = await one('SELECT patient_id,current_doctor_id FROM chat_conversations WHERE id=?', [Number(conversation_id)]);
        if (!c) return;
        const allowed = await mayAccessConversation(u, c, hasPerm);
        if (allowed) s.join('conv:' + Number(conversation_id));
      } catch { /* deny room access when the permission lookup fails */ }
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
