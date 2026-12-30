import test from 'node:test';
import assert from 'node:assert/strict';
import { ST, DAY, ROLE, KIND, WK, ft, fdt, fd, today } from '../../frontend/src/labels.js';
import { cn } from '../../frontend/src/lib/utils.js';

test('label dictionaries cover supported appointment states, day states, roles and content kinds', () => {
  assert.deepEqual(Object.keys(ST).sort(), ['cancelled', 'checked_in', 'completed', 'confirmed', 'in_service', 'no_show', 'rescheduled'].sort());
  assert.deepEqual(Object.keys(DAY).sort(), ['available', 'closed', 'full', 'near_full'].sort());
  assert.deepEqual(Object.keys(ROLE).sort(), ['admin', 'doctor', 'patient', 'staff'].sort());
  assert.deepEqual(Object.keys(KIND).sort(), ['announcement', 'article', 'news'].sort());
  assert.equal(WK.length, 7);
});

test('date and time display helpers handle normal and empty values', () => {
  assert.equal(ft('09:30:00'), '09:30');
  assert.equal(ft(null), '');
  assert.equal(fdt(null), '');
  assert.match(fd('2026-04-15'), /15/);
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(fdt('2026-04-15 09:30:00'));
});

test('cn combines class strings and resolves conflicting Tailwind utilities', () => {
  assert.equal(cn('p-2', false && 'hidden', 'text-sm'), 'p-2 text-sm');
  assert.equal(cn('p-2', 'p-4'), 'p-4');
});
