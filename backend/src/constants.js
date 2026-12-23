// กฎสถานะคิวที่ใช้ร่วมกันหลายไฟล์ — แก้ที่นี่ที่เดียว
// สถานะที่ "ไม่กินช่องเวลาและไม่นับเป็นคิว" (ถูกเลื่อนหรือยกเลิกแล้ว)
export const INACTIVE_STATUS_SQL = "('cancelled','rescheduled')";
// สถานะที่ยังรอรับบริการอยู่ในวันนั้น
export const ACTIVE_QUEUE_SQL = "('confirmed','checked_in','in_service')";

export const APPOINTMENT_STATUS_TH = {
  confirmed: 'ยืนยันแล้ว', checked_in: 'เช็กอินแล้ว', in_service: 'กำลังรับบริการ', completed: 'เสร็จสิ้น',
  cancelled: 'ยกเลิก', rescheduled: 'เลื่อนนัด', no_show: 'ไม่มาตามนัด'
};
