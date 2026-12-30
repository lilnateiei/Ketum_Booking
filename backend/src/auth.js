import jwt from 'jsonwebtoken';
import { one, q } from './db.js';
export const sign = u => jwt.sign({ id: u.id, role: u.role, doctor_id: u.doctor_id || null, ver: u.token_version || 0 }, process.env.JWT_SECRET, { expiresIn: '30m' });
export const verifyAccessToken = token => jwt.verify(token, process.env.JWT_SECRET);
export const fullUser = id => one(`SELECT u.id,u.email,u.phone,u.full_name,u.birth_date,u.line_user_id,u.status,u.email_verified_at,u.token_version,r.code role,d.id doctor_id
  FROM users u JOIN roles r ON r.id=u.role_id LEFT JOIN doctors d ON d.user_id=u.id WHERE u.id=?`, [id]);
export const auth = (req, res, next) => {
  let payload;
  try {
    const header = req.headers.authorization || '';
    if (!/^Bearer\s+\S+$/i.test(header)) throw new Error('invalid bearer token');
    payload = verifyAccessToken(header.slice(7));
  }
  catch { res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ' }); }
  if (!payload) return;
  fullUser(payload.id).then(user => {
    if (!user || user.status !== 'active' || payload.ver !== user.token_version) return res.status(401).json({ error: 'เซสชันหมดอายุหรือบัญชีไม่สามารถเข้าสู่ระบบได้' });
    req.user = { id: user.id, role: user.role, doctor_id: user.doctor_id || null };
    next();
  }).catch(next);
};
export const allow = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'ไม่มีสิทธิ์เข้าถึง' });
const cache = new Map();
export async function hasPerm(user, code) {
  if (user.role === 'admin') return true;
  const k = user.role + ':' + code, 
  c = cache.get(k);
  
  if (c && c.t > Date.now()) return c.v;
  const v = !!(await one(`SELECT 1 x FROM role_permissions rp JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id WHERE r.code=? AND p.code=?`, [user.role, code]));
  cache.set(k, { v, t: Date.now() + 30000 }); return v;
}
export const clearPermCache = () => cache.clear();
export const can = code => async (req, res, next) => {
  try { (await hasPerm(req.user, code)) ? next() : res.status(403).json({ error: 'ไม่มีสิทธิ์ดำเนินการนี้' }); } catch (e) { next(e); }
};
