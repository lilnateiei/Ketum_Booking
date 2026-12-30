import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authSchemas, appointmentSchema, appointmentStatusSchema, profileSchema, passwordChangeSchema,
  chatMessageSchema, chatDoctorSchema, adminUserCreateSchema, adminUserUpdateSchema, permissionIdsSchema,
  departmentSchema, doctorSchema, doctorSchedulesSchema, articleSchema, availabilityDaysSchema, availabilitySlotsSchema
} from '../../backend/src/validation.js';

const validAppointment = { department_id: 2, date: '2026-04-15', start_time: '09:30' };
const passes = (schema, value) => schema.safeParse(value).success;

test('auth schemas normalize email and accept valid input', () => {
  assert.equal(authSchemas.register.parse({ email: ' USER@EXAMPLE.COM ', password: 'password123', full_name: ' Name ' }).email, 'user@example.com');
  assert.equal(authSchemas.resendOtp.parse({ email: 'x@y.com' }).purpose, 'register');
  assert.equal(passes(authSchemas.verifyOtp, { email: 'x@y.com', code: '012345' }), true);
  assert.equal(passes(authSchemas.login, { email: 'x@y.com', password: 'a' }), true);
  assert.equal(passes(authSchemas.refresh, { refresh_token: 'x'.repeat(32) }), true);
  assert.equal(passes(authSchemas.forgot, { email: 'x@y.com' }), true);
  assert.equal(passes(authSchemas.reset, { email: 'x@y.com', code: '123456', password: 'password123' }), true);
});

test('auth schemas reject invalid emails, short passwords, names, and malformed OTP', () => {
  assert.equal(passes(authSchemas.register, { email: 'nope', password: 'password123', full_name: 'aa' }), false);
  assert.equal(passes(authSchemas.register, { email: 'a@b.com', password: 'short', full_name: 'aa' }), false);
  assert.equal(passes(authSchemas.register, { email: 'a@b.com', password: 'password123', full_name: ' ' }), false);
  assert.equal(passes(authSchemas.refresh, { refresh_token: 'short' }), false);
  assert.equal(passes(authSchemas.refresh, { refresh_token: 'x'.repeat(129) }), false);
  for (const code of ['12345', '1234567', 'abcdef']) assert.equal(passes(authSchemas.verifyOtp, { email: 'x@y.com', code }), false);
  assert.equal(passes(authSchemas.reset, { email: 'x@y.com', code: '123456', password: '1234567' }), false);
});

test('appointment input validates positive ids, real calendar dates, 24-hour time and lengths', () => {
  assert.deepEqual(appointmentSchema.parse({ ...validAppointment, note: 'ตรวจสุขภาพ' }), { ...validAppointment, note: 'ตรวจสุขภาพ' });
  for (const date of ['2026-02-30', '2026-13-01', '26-04-15']) assert.equal(passes(appointmentSchema, { ...validAppointment, date }), false);
  for (const start_time of ['24:00', '09:60', '9:00']) assert.equal(passes(appointmentSchema, { ...validAppointment, start_time }), false);
  assert.equal(passes(appointmentSchema, { ...validAppointment, department_id: 0 }), false);
  assert.equal(passes(appointmentSchema, { ...validAppointment, note: 'x'.repeat(501) }), false);
  for (const status of ['confirmed', 'checked_in', 'in_service', 'completed', 'cancelled', 'no_show']) assert.equal(passes(appointmentStatusSchema, { status }), true);
  assert.equal(passes(appointmentStatusSchema, { status: 'pending' }), false);
});

test('availability query schemas coerce numeric query values and bound requested date ranges', () => {
  assert.deepEqual(availabilityDaysSchema.parse({ department_id: '3' }), { department_id: 3, days: 14 });
  assert.equal(passes(availabilityDaysSchema, { department_id: '0' }), false);
  assert.equal(passes(availabilityDaysSchema, { department_id: '2', days: '61' }), false);
  assert.equal(passes(availabilityDaysSchema, { department_id: '2', from: '2026-02-30' }), false);
  assert.deepEqual(availabilitySlotsSchema.parse({ date: '2026-04-15', department_id: '3' }), { date: '2026-04-15', department_id: 3 });
  assert.equal(passes(availabilitySlotsSchema, { date: 'invalid', department_id: '3' }), false);
});

test('profile and password schemas cover optional fields and boundaries', () => {
  assert.equal(passes(profileSchema, { full_name: '  Patient  ', phone: null, birth_date: '', line_user_id: null }), true);
  assert.equal(passes(profileSchema, { full_name: 'A', birth_date: '2026-02-30' }), false);
  assert.equal(passes(profileSchema, { full_name: 'Patient', phone: '1'.repeat(21) }), false);
  assert.equal(passes(profileSchema, { full_name: 'Patient', line_user_id: 'x'.repeat(65) }), false);
  assert.equal(passes(passwordChangeSchema, { old_password: 'old', new_password: '12345678' }), true);
  assert.equal(passes(passwordChangeSchema, { old_password: '', new_password: '12345678' }), false);
  assert.equal(passes(passwordChangeSchema, { old_password: 'old', new_password: '1234567' }), false);
});

test('chat schemas trim and bound message text and require positive doctor id', () => {
  assert.deepEqual(chatMessageSchema.parse({ body: ' hello ' }), { body: 'hello' });
  assert.equal(passes(chatMessageSchema, { body: '  ' }), false);
  assert.equal(passes(chatMessageSchema, { body: 'x'.repeat(2001) }), false);
  assert.equal(passes(chatDoctorSchema, { doctor_id: 3 }), true);
  assert.equal(passes(chatDoctorSchema, { doctor_id: -1 }), false);
  assert.equal(passes(chatDoctorSchema, { doctor_id: 1.5 }), false);
});

test('admin user schemas enforce role, status, password and doctor department requirements', () => {
  const staff = { email: 'staff@example.com', password: 'password123', full_name: 'Staff', role: 'staff' };
  assert.equal(passes(adminUserCreateSchema, staff), true);
  assert.equal(passes(adminUserCreateSchema, { ...staff, role: 'doctor' }), false);
  assert.equal(passes(adminUserCreateSchema, { ...staff, role: 'doctor', department_id: 3 }), true);
  assert.equal(passes(adminUserCreateSchema, { ...staff, role: 'unknown' }), false);
  assert.equal(passes(adminUserUpdateSchema, {}), false);
  assert.equal(passes(adminUserUpdateSchema, { status: 'blocked' }), false);
  assert.equal(passes(adminUserUpdateSchema, { password: '1234567' }), false);
  assert.equal(passes(adminUserUpdateSchema, { full_name: 'x' }), false);
});

test('department, doctor, schedule and permission schemas enforce field bounds', () => {
  assert.equal(passes(permissionIdsSchema, { permission_ids: [1, 2] }), true);
  assert.equal(passes(permissionIdsSchema, { permission_ids: [1, 2.5] }), false);
  assert.equal(passes(departmentSchema, { name_th: 'แผนก', avg_service_minutes: 240 }), true);
  assert.equal(passes(departmentSchema, { name_th: 'x', avg_service_minutes: 241 }), false);
  assert.equal(passes(doctorSchema, { display_name: 'Doctor', department_id: 2, is_active: true }), true);
  assert.equal(passes(doctorSchema, { display_name: 'x', department_id: 0, is_active: 'yes' }), false);
  assert.equal(passes(doctorSchedulesSchema, [{ weekday: 0, start_time: '09:00', end_time: '12:00', slot_minutes: 30 }]), true);
  assert.equal(passes(doctorSchedulesSchema, [{ weekday: 7, start_time: '09:00', end_time: '12:00', slot_minutes: 30 }]), false);
  assert.equal(passes(doctorSchedulesSchema, [{ weekday: 1, start_time: '12:00', end_time: '09:00', slot_minutes: 30 }]), false);
  assert.equal(passes(doctorSchedulesSchema, [{ weekday: 1, start_time: '09:00', end_time: '12:00', slot_minutes: 4 }]), false);
});

test('article schema validates content, category, type, media and default media list', () => {
  const article = { title: 'Health tips', kind: 'article', category_id: 1, content: 'Content', status: 'draft' };
  assert.deepEqual(articleSchema.parse(article).media, []);
  assert.equal(passes(articleSchema, { ...article, title: ' ' }), false);
  assert.equal(passes(articleSchema, { ...article, category_id: -1 }), false);
  assert.equal(passes(articleSchema, { ...article, content: ' ' }), false);
  assert.equal(passes(articleSchema, { ...article, status: 'live' }), false);
  assert.equal(passes(articleSchema, { ...article, media: [{ media_type: 'audio', url: '/file.mp4' }] }), false);
  assert.equal(passes(articleSchema, { ...article, media: [{ media_type: 'video', url: '' }] }), false);
  assert.equal(passes(articleSchema, { ...article, excerpt: 'x'.repeat(501) }), false);
  assert.equal(passes(articleSchema, { ...article, media: Array.from({ length: 21 }, () => ({ media_type: 'image', url: '/x' })) }), false);
});
