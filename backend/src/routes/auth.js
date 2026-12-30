import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { q, one } from '../db.js';
import { h, bad } from '../util.js';
import { sign, auth, fullUser } from '../auth.js';
import { sendMail } from '../notify.js';
import { authSchemas } from '../validation.js';
import { disconnectUser } from '../realtime.js';
const r = Router();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

async function issue(uid) {
  const u = await fullUser(uid), rt = crypto.randomBytes(32).toString('hex');
  await q('INSERT INTO refresh_tokens (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 30 DAY))', [uid, sha(rt)]);
  return { access_token: sign(u), refresh_token: rt, user: { id: u.id, email: u.email, full_name: u.full_name, role: u.role, doctor_id: u.doctor_id } };
}
async function sendOtp(to, purpose, uid) {
  const recent = await one('SELECT id FROM otp_codes WHERE target=? AND purpose=? AND created_at>DATE_SUB(NOW(), INTERVAL 60 SECOND) LIMIT 1', [to, purpose]);
  if (recent) bad('กรุณารอ 60 วินาทีก่อนขอรหัส OTP ใหม่', 429);
  const code = String(crypto.randomInt(100000, 1000000));
  await q('UPDATE otp_codes SET used_at=NOW() WHERE target=? AND purpose=? AND used_at IS NULL', [to, purpose]);
  await q('INSERT INTO otp_codes (user_id,target,purpose,code_hash,expires_at) VALUES (?,?,?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE))', [uid, to, purpose, bcrypt.hashSync(code, 8)]);
  await sendMail(to, 'รหัสยืนยัน โรงพยาบาลเกตุม', `รหัส OTP ของคุณคือ ${code} (ใช้ได้ภายใน 10 นาที)`);
}
async function checkOtp(to, purpose, code) {
  const o = await one('SELECT * FROM otp_codes WHERE target=? AND purpose=? AND used_at IS NULL AND expires_at>NOW() ORDER BY id DESC LIMIT 1', [to, purpose]);
  if (!o || o.attempts >= 5) bad('รหัส OTP หมดอายุหรือถูกใช้ไปแล้ว');
  if (!bcrypt.compareSync(String(code), o.code_hash)) { await q('UPDATE otp_codes SET attempts=attempts+1 WHERE id=?', [o.id]); bad('รหัส OTP ไม่ถูกต้อง'); }
  await q('UPDATE otp_codes SET used_at=NOW() WHERE id=?', [o.id]);
}

r.post('/register', h(async (req, res) => {
  const b = authSchemas.register.parse(req.body);
  if (await one('SELECT 1 x FROM users WHERE email=?', [b.email])) bad('อีเมลนี้ถูกใช้งานแล้ว', 409);
  const ins = await q("INSERT INTO users (role_id,email,phone,password_hash,full_name) SELECT id,?,?,?,? FROM roles WHERE code='patient'", [b.email, b.phone || null, bcrypt.hashSync(b.password, 10), b.full_name]);
  await sendOtp(b.email, 'register', ins.insertId);
  res.status(201).json({ ok: true, message: 'ส่งรหัส OTP ไปยังอีเมลแล้ว' });
}));
r.post('/resend-otp', h(async (req, res) => {
  const { email: e, purpose } = authSchemas.resendOtp.parse(req.body);
  const u = await one('SELECT id FROM users WHERE email=?', [e]); if (u) await sendOtp(e, purpose, u.id);
  res.json({ ok: true });
}));
r.post('/verify-otp', h(async (req, res) => {
  const b = authSchemas.verifyOtp.parse(req.body);
  const u = await one('SELECT id FROM users WHERE email=?', [b.email]); if (!u) bad('ไม่พบบัญชี', 404);
  await checkOtp(b.email, 'register', b.code);
  await q('UPDATE users SET email_verified_at=NOW(),last_login_at=NOW() WHERE id=?', [u.id]);
  res.json(await issue(u.id));
}));
r.post('/login', h(async (req, res) => {
  const b = authSchemas.login.parse(req.body);
  const u = await one('SELECT id,password_hash,status,email_verified_at FROM users WHERE email=?', [b.email]);
  if (!u || !bcrypt.compareSync(b.password, u.password_hash)) bad('อีเมลหรือรหัสผ่านไม่ถูกต้อง', 401);
  if (u.status !== 'active') bad('บัญชีนี้ถูกระงับการใช้งาน', 403);
  if (!u.email_verified_at) { await sendOtp(b.email, 'register', u.id); return res.status(403).json({ error: 'กรุณายืนยันอีเมลด้วยรหัส OTP ที่ส่งให้', need_verify: true }); }
  await q('UPDATE users SET last_login_at=NOW() WHERE id=?', [u.id]);
  res.json(await issue(u.id));
}));
r.post('/refresh', h(async (req, res) => {
  const { refresh_token: token } = authSchemas.refresh.parse(req.body);
  const t = await one(`SELECT rt.id,rt.user_id FROM refresh_tokens rt JOIN users u ON u.id=rt.user_id
    WHERE rt.token_hash=? AND rt.revoked_at IS NULL AND rt.expires_at>NOW() AND u.status='active'`, [sha(token)]);
  if (!t) bad('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่', 401);
  const revoked = await q('UPDATE refresh_tokens SET revoked_at=NOW() WHERE id=? AND revoked_at IS NULL AND expires_at>NOW()', [t.id]);
  if (!revoked.affectedRows) bad('เซสชันถูกใช้งานแล้ว กรุณาเข้าสู่ระบบใหม่', 401);
  res.json(await issue(t.user_id));
}));
r.post('/logout', h(async (req, res) => {
  const token = String(req.body.refresh_token || '');
  const session = token.length >= 32 && token.length <= 128
    ? await one('SELECT id,user_id FROM refresh_tokens WHERE token_hash=? AND revoked_at IS NULL', [sha(token)])
    : null;
  if (session) {
    await q('UPDATE refresh_tokens SET revoked_at=NOW() WHERE user_id=? AND revoked_at IS NULL', [session.user_id]);
    await q('UPDATE users SET token_version=token_version+1 WHERE id=?', [session.user_id]);
    disconnectUser(session.user_id);
  }
  res.json({ ok: true });
}));
r.post('/forgot', h(async (req, res) => {
  const { email: e } = authSchemas.forgot.parse(req.body);
  const u = await one('SELECT id FROM users WHERE email=?', [e]); if (u) await sendOtp(e, 'reset_password', u.id);
  res.json({ ok: true, message: 'หากอีเมลนี้มีในระบบ เราได้ส่งรหัส OTP ให้แล้ว' });
}));
r.post('/reset', h(async (req, res) => {
  const b = authSchemas.reset.parse(req.body);
  await checkOtp(b.email, 'reset_password', b.code);
  const u = await one('SELECT id FROM users WHERE email=?', [b.email]);
  if (!u) bad('ไม่พบบัญชี', 404);
  await q('UPDATE users SET password_hash=? WHERE email=?', [bcrypt.hashSync(b.password, 10), b.email]);
  await q('UPDATE users SET token_version=token_version+1 WHERE id=?', [u.id]);
  await q('UPDATE refresh_tokens SET revoked_at=NOW() WHERE user_id=? AND revoked_at IS NULL', [u.id]);
  disconnectUser(u.id);
  res.json({ ok: true });
}));
export default r;
