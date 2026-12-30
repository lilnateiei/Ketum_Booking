import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'วันที่ไม่ถูกต้อง');
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'เวลาไม่ถูกต้อง');
const positiveId = z.number().int().positive();
const email = z.string().trim().email('อีเมลไม่ถูกต้อง').toLowerCase();
const password = z.string().min(8, 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
const roles = ['patient', 'doctor', 'staff', 'admin'];

export const authSchemas = {
  register: z.object({ email, password, full_name: z.string().trim().min(2, 'กรุณากรอกชื่อ'), phone: z.string().max(20).optional() }),
  resendOtp: z.object({ email, purpose: z.enum(['register', 'reset_password']).default('register') }),
  verifyOtp: z.object({ email, code: z.string().regex(/^\d{6}$/, 'รหัส OTP ต้องมี 6 หลัก') }),
  login: z.object({ email, password: z.string().min(1) }),
  refresh: z.object({ refresh_token: z.string().min(32).max(128) }),
  forgot: z.object({ email }),
  reset: z.object({ email, code: z.string().regex(/^\d{6}$/), password })
};

export const appointmentSchema = z.object({
  department_id: positiveId,
  date,
  start_time: time,
  service_id: positiveId.optional(),
  note: z.string().max(500).optional()
});
export const appointmentStatusSchema = z.object({ status: z.enum(['confirmed', 'checked_in', 'in_service', 'completed', 'cancelled', 'no_show']) });
export const availabilityDaysSchema = z.object({
  department_id: z.coerce.number().int().positive(), from: date.optional(),
  days: z.coerce.number().int().min(1).max(60).default(14)
});
export const availabilitySlotsSchema = z.object({ date, department_id: z.coerce.number().int().positive() });

export const profileSchema = z.object({
  full_name: z.string().trim().min(2), phone: z.string().max(20).nullish(),
  birth_date: date.nullish().or(z.literal('')), line_user_id: z.string().max(64).nullish().or(z.literal(''))
});
export const passwordChangeSchema = z.object({ old_password: z.string().min(1), new_password: password });
export const chatMessageSchema = z.object({ body: z.string().trim().min(1).max(2000) });
export const chatDoctorSchema = z.object({ doctor_id: positiveId });

export const adminUserCreateSchema = z.object({
  email, password, full_name: z.string().trim().min(2), role: z.enum(roles),
  department_id: positiveId.optional(), display_name: z.string().optional(), specialty: z.string().optional()
}).superRefine((value, ctx) => {
  if (value.role === 'doctor' && !value.department_id) ctx.addIssue({ code: 'custom', path: ['department_id'], message: 'แพทย์ต้องระบุแผนก' });
});
export const adminUserUpdateSchema = z.object({
  role: z.enum(roles).optional(), status: z.enum(['active', 'suspended', 'deleted']).optional(),
  full_name: z.string().trim().min(2).optional(), password: password.optional()
}).refine(value => Object.keys(value).length > 0, 'ระบุข้อมูลที่ต้องการแก้ไข');
export const permissionIdsSchema = z.object({ permission_ids: z.array(positiveId) });
export const departmentSchema = z.object({ name_th: z.string().trim().min(2), avg_service_minutes: z.number().int().min(1).max(240) });
export const doctorSchema = z.object({
  display_name: z.string().trim().min(2), specialty: z.string().nullish(), license_no: z.string().nullish(),
  department_id: positiveId, is_active: z.boolean()
});
export const doctorSchedulesSchema = z.array(z.object({
  weekday: z.number().int().min(0).max(6), start_time: time, end_time: time,
  slot_minutes: z.number().int().min(5).max(480), max_queue: z.number().int().positive().nullish()
}).refine(row => row.start_time < row.end_time, { path: ['end_time'], message: 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มต้น' }));
export const articleSchema = z.object({
  title: z.string().trim().min(2, 'กรุณากรอกหัวข้อ'), kind: z.enum(['article', 'news', 'announcement']), category_id: positiveId,
  excerpt: z.string().max(500).nullish(), content: z.string().trim().min(1, 'กรุณากรอกเนื้อหา'), cover_url: z.string().nullish(),
  status: z.enum(['draft', 'published', 'archived']),
  media: z.array(z.object({ media_type: z.enum(['image', 'video']), url: z.string().trim().min(1), caption: z.string().nullish() })).max(20).default([])
});
