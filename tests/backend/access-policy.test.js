import test from 'node:test';
import assert from 'node:assert/strict';
import { mayAccessConversation, mayListConversations } from '../../backend/src/access-policy.js';

const conversation = { patient_id: 12, current_doctor_id: 7 };
const allowChat = async (_user, code) => code === 'chat.manage';
const denyChat = async () => false;

test('conversation access is restricted to admin, authorized staff, patient owner, or assigned doctor', async () => {
  assert.equal(await mayAccessConversation({ id: 1, role: 'admin' }, conversation, denyChat), true);
  assert.equal(await mayAccessConversation({ id: 2, role: 'staff' }, conversation, allowChat), true);
  assert.equal(await mayAccessConversation({ id: 2, role: 'staff' }, conversation, denyChat), false);
  assert.equal(await mayAccessConversation({ id: 12, role: 'patient' }, conversation, denyChat), true);
  assert.equal(await mayAccessConversation({ id: 13, role: 'patient' }, conversation, allowChat), false);
  assert.equal(await mayAccessConversation({ id: 2, role: 'doctor', doctor_id: 7 }, conversation, denyChat), true);
  assert.equal(await mayAccessConversation({ id: 2, role: 'doctor', doctor_id: 8 }, conversation, allowChat), false);
  assert.equal(await mayAccessConversation({ id: 99, role: 'unknown' }, conversation, allowChat), false);
});

test('conversation list requires chat permission for staff while doctors see their assigned list', async () => {
  assert.equal(await mayListConversations({ role: 'staff' }, denyChat), false);
  assert.equal(await mayListConversations({ role: 'staff' }, allowChat), true);
  assert.equal(await mayListConversations({ role: 'doctor' }, denyChat), true);
  assert.equal(await mayListConversations({ role: 'admin' }, denyChat), true);
  assert.equal(await mayListConversations({ role: 'patient' }, allowChat), false);
});
