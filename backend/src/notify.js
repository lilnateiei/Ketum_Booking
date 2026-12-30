import nodemailer from 'nodemailer';
import { q, one } from './db.js';
import { getIO } from './realtime.js';
const mailer = process.env.SMTP_HOST ? nodemailer.createTransport({
  host: process.env.SMTP_HOST, port: +process.env.SMTP_PORT || 587, secure: process.env.SMTP_SECURE === 'true',
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
}) : null;
export async function sendMail(to, subject, text) {
  if (!mailer) {
    if (process.env.NODE_ENV === 'production') throw new Error('SMTP must be configured in production');
    console.log(`[MAIL → ${to}] ${subject}\n${text}`); return;
  }
  await mailer.sendMail({ from: process.env.MAIL_FROM, to, subject, text });
}
async function sendLine(to, text) {
  const t = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!t || !to) throw new Error('LINE ยังไม่ได้ตั้งค่า');
  const r = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
    body: JSON.stringify({ to, messages: [{ type: 'text', text }] })
  });
  if (!r.ok) throw new Error('LINE ' + r.status);
}
// สร้างการแจ้งเตือน + ส่งตามช่องทางที่ผู้ใช้เปิดไว้ (web เปิดเสมอ, email เปิดเป็นค่าเริ่มต้น, line ต้องเปิดเอง)
export async function notify(userId, type, title, body, ref = {}) {
  try {
    const r = await q('INSERT INTO notifications (user_id,type,title,body,ref_type,ref_id) VALUES (?,?,?,?,?,?)', [userId, type, title, body, ref.type || null, ref.id || null]);
    const u = await one('SELECT email,line_user_id FROM users WHERE id=?', [userId]); if (!u) return;
    const prefs = Object.fromEntries((await q('SELECT channel,enabled FROM notification_prefs WHERE user_id=?', [userId])).map(p => [p.channel, !!p.enabled]));
    const on = c => c === 'web' ? true : (prefs[c] ?? c === 'email');
    getIO()?.to('user:' + userId).emit('notification:new', { id: r.insertId, type, title, body, created_at: new Date() });
    for (const [channel, fn] of [['web', async () => {}], ['email', () => sendMail(u.email, title, body)], ['line', () => sendLine(u.line_user_id, `${title}\n${body}`)]]) {
      if (!on(channel)) continue;
      const d = await q('INSERT INTO notification_deliveries (notification_id,channel) VALUES (?,?)', [r.insertId, channel]);
      try { await fn(); await q("UPDATE notification_deliveries SET status='sent',attempts=1,sent_at=NOW() WHERE id=?", [d.insertId]); }
      catch (e) { await q("UPDATE notification_deliveries SET status='failed',attempts=1,error=? WHERE id=?", [String(e.message).slice(0, 290), d.insertId]); }
    }
  } catch (e) { console.error('notify error', e.message); }
}
