import dayjs from 'dayjs';

import { q, one } from './db.js';
import { INACTIVE_STATUS_SQL } from './constants.js';

// แปลงเวลา HH:mm ให้เป็นจำนวนนาที
const timeToMinutes = (time) => {
  const [hours, minutes] = time.split(':').map(Number);

  return hours * 60 + minutes;
};

// แปลงจำนวนนาทีกลับเป็นเวลา HH:mm
const minutesToTime = (totalMinutes) => {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

// อ่านค่าจาก Settings หากไม่พบให้ใช้ค่า Default
const getSetting = async (key, defaultValue) => {
  const result = await one(
    'SELECT v FROM settings WHERE k = ?',
    [key]
  );

  return result ? Number(result.v) : defaultValue;
};

// ตรวจสอบว่าวันที่ระบุเป็นวันหยุดของแผนกหรือไม่
export const isClosed = async (date, departmentId) => {
  const result = await one(
    `SELECT 1 AS x
     FROM closed_days
     WHERE closed_date = ?
       AND (
         department_id IS NULL
         OR department_id = ?
       )
     LIMIT 1`,
    [date, departmentId]
  );

  return !!result;
};

// ตรวจสอบสถานะรายวันของแผนก
// available / near_full / full / closed
export async function dayInfo(date, departmentId) {

  // 1. ตรวจสอบวันหยุดของแผนก
  if (await isClosed(date, departmentId)) {
    return {
      date,
      status: 'closed',
      left: 0,
      cap: 0
    };
  }

  // 2. ดึงตารางเวลาของแพทย์ในแผนก
  const schedules = await q(
    `SELECT s.*
     FROM doctor_schedules s
     JOIN doctors d ON d.id = s.doctor_id
     WHERE d.department_id = ?
       AND d.is_active = 1
       AND s.is_active = 1
       AND s.weekday = ?
       AND s.doctor_id NOT IN (
         SELECT doctor_id
         FROM doctor_leaves
         WHERE leave_date = ?
       )`,
    [departmentId, dayjs(date).day(), date]
  );

  // 3. คำนวณจำนวนคิวสูงสุดจากตารางแพทย์
  const scheduleCapacity = schedules.reduce((total, schedule) => {
    const maxQueue = schedule.max_queue
      ?? Math.floor(
        (timeToMinutes(schedule.end_time) -
          timeToMinutes(schedule.start_time)) /
          schedule.slot_minutes
      );

    return total + maxQueue;
  }, 0);

  // 4. ตรวจสอบ Limit ของวันนั้น
  const dailyLimit = await one(
    `SELECT max_queue
     FROM daily_limits
     WHERE limit_date = ?
       AND department_id = ?`,
    [date, departmentId]
  );

  // 5. กำหนดจำนวนคิวสูงสุดของแผนก
  const defaultCapacity = await getSetting(
    'default_max_queue',
    24
  );

  const capacity = Math.min(
    dailyLimit?.max_queue ?? defaultCapacity,
    scheduleCapacity
  );

  // หากไม่มีตารางแพทย์หรือจำนวนคิวเป็นศูนย์
  if (!capacity) {
    return {
      date,
      status: 'closed',
      left: 0,
      cap: 0
    };
  }

  // 6. นับจำนวนคิวที่ถูกจองแล้ว
  const bookingResult = await one(
    `SELECT COUNT(*) AS c
     FROM appointments
     WHERE appointment_date = ?
       AND department_id = ?
       AND status NOT IN ${INACTIVE_STATUS_SQL}`,
    [date, departmentId]
  );

  const bookedCount = Number(bookingResult.c);

  // 7. คำนวณจำนวนคิวที่เหลือ
  const remaining = Math.max(
    0,
    capacity - bookedCount
  );

  const nearFullRatio = await getSetting(
    'near_full_ratio',
    0.25
  );

  // 8. กำหนดสถานะของวัน
  let status = 'available';

  if (remaining === 0) {
    status = 'full';
  } else if (remaining <= capacity * nearFullRatio) {
    status = 'near_full';
  }

  return {
    date,
    cap: capacity,
    left: remaining,
    status
  };
}

// ดึงช่วงเวลาที่สามารถจองได้ของแพทย์
export async function slotsFor(date, doctorId) {

  // 1. ตรวจสอบว่าแพทย์มีอยู่และยังเปิดใช้งาน
  const doctor = await one(
    `SELECT id, department_id
     FROM doctors
     WHERE id = ?
       AND is_active = 1`,
    [doctorId]
  );

  if (!doctor) {
    return [];
  }

  // 2. ตรวจสอบวันหยุดของแผนก
  if (await isClosed(date, doctor.department_id)) {
    return [];
  }

  // 3. ตรวจสอบวันลาของแพทย์
  const hasLeave = await one(
    `SELECT 1
     FROM doctor_leaves
     WHERE doctor_id = ?
       AND leave_date = ?`,
    [doctorId, date]
  );

  if (hasLeave) {
    return [];
  }

  // 4. ดึงตารางเวลาของแพทย์
  const schedules = await q(
    `SELECT *
     FROM doctor_schedules
     WHERE doctor_id = ?
       AND weekday = ?
       AND is_active = 1
     ORDER BY start_time`,
    [doctorId, dayjs(date).day()]
  );

  // 5. ดึงเวลาที่มีการจองแล้ว
  const bookings = await q(
    `SELECT start_time
     FROM appointments
     WHERE doctor_id = ?
       AND appointment_date = ?
       AND status NOT IN ${INACTIVE_STATUS_SQL}`,
    [doctorId, date]
  );

  const bookedSlots = new Set(
    bookings.map((booking) =>
      booking.start_time.slice(0, 5)
    )
  );

  // 6. สร้างรายการช่วงเวลาทั้งหมด
  const availableSlots = [];
  const currentTime = dayjs();

  for (const schedule of schedules) {

    const startMinutes = timeToMinutes(schedule.start_time);
    const endMinutes = timeToMinutes(schedule.end_time);
    const slotDuration = schedule.slot_minutes;

    for (
      let currentMinutes = startMinutes;
      currentMinutes + slotDuration <= endMinutes;
      currentMinutes += slotDuration
    ) {

      const startTime = minutesToTime(currentMinutes);
      const endTime = minutesToTime(
        currentMinutes + slotDuration
      );

      // ตรวจสอบว่ามีการจองหรือยัง
      const isBooked = bookedSlots.has(startTime);

      // ตรวจสอบว่าเวลาผ่านไปแล้วหรือไม่
      const isPast = dayjs(
        `${date} ${startTime}`
      ).isBefore(currentTime);

      availableSlots.push({
        start: startTime,
        end: endTime,
        available: !isBooked && !isPast
      });
    }
  }

  return availableSlots;
}
