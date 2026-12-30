import dayjs from 'dayjs';
export class HttpError extends Error { constructor(s, m) { super(m); this.status = s; } }
export const bad = (m, s = 400) => { throw new HttpError(s, m); };
export const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const D = d => dayjs(d).format('YYYY-MM-DD');
export const addMin = (t, m) => { const [H, M] = t.split(':').map(Number); const x = H * 60 + M + m; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}:00`; };
export const thDate = d => new Date(d + 'T00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
export const qLabel = a => a.queue_prefix + String(a.queue_no).padStart(2, '0');
export function errorHandler(err, req, res, _next) {
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'ไฟล์มีขนาดเกิน 25 MB' });
  if (err.code?.startsWith('LIMIT_')) return res.status(400).json({ error: 'ข้อมูลไฟล์อัปโหลดไม่ถูกต้อง' });
  if (err.name === 'ZodError') return res.status(400).json({ error: err.issues[0].message || 'ข้อมูลไม่ถูกต้อง' });
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'ข้อมูลซ้ำ หรือช่วงเวลานี้ถูกจองไปแล้ว' });
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err); res.status(500).json({ error: 'เกิดข้อผิดพลาดภายในระบบ' });
}
