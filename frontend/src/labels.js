export const ST = { confirmed: 'ยืนยันแล้ว', checked_in: 'เช็กอินแล้ว', in_service: 'กำลังรับบริการ', completed: 'เสร็จสิ้น', cancelled: 'ยกเลิก', rescheduled: 'เลื่อนนัด', no_show: 'ไม่มาตามนัด' };
export const DAY = { available: 'ว่าง', near_full: 'ใกล้เต็ม', full: 'เต็ม', closed: 'ปิดบริการ' };
export const ROLE = { patient: 'ผู้ใช้บริการ', doctor: 'แพทย์', staff: 'เจ้าหน้าที่', admin: 'ผู้ดูแลระบบ' };
export const KIND = { article: 'บทความ', news: 'ข่าวสาร', announcement: 'ประกาศ' };
export const WK = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
export const fd = d => new Date(String(d).slice(0, 10) + 'T00:00').toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });
export const ft = t => (t || '').slice(0, 5);
export const fdt = t => t ? new Date(String(t).replace(' ', 'T')).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '';
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
