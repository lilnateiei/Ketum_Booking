import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError, bad, h, D, addMin, qLabel, errorHandler } from '../../backend/src/util.js';
import { allow, sign, verifyAccessToken, auth, clearPermCache, hasPerm } from '../../backend/src/auth.js';

test('HttpError, bad and async handler preserve status and forward exceptions', async () => {
  assert.throws(() => bad('bad request'), error => error instanceof HttpError && error.status === 400);
  assert.throws(() => bad('missing', 404), error => error.status === 404);
  let forwarded;
  await h(async () => { throw new Error('failure'); })({}, {}, error => { forwarded = error; });
  assert.equal(forwarded.message, 'failure');
});

test('date, time arithmetic and queue labels format expected values', () => {
  assert.equal(D('2026-04-15'), '2026-04-15');
  assert.equal(addMin('09:45', 30), '10:15:00');
  assert.equal(addMin('23:45', 30), '24:15:00');
  assert.equal(qLabel({ queue_prefix: 'A', queue_no: 4 }), 'A04');
  assert.equal(qLabel({ queue_prefix: 'OPD', queue_no: 123 }), 'OPD123');
});

test('errorHandler maps validation, duplicate, application and unknown errors', () => {
  const responseFor = err => {
    const result = { code: 200, body: null };
    const res = { status(code) { result.code = code; return this; }, json(body) { result.body = body; return this; } };
    errorHandler(err, {}, res, () => {});
    return result;
  };
  assert.equal(responseFor({ name: 'ZodError', issues: [{ message: 'invalid' }] }).code, 400);
  assert.equal(responseFor({ code: 'ER_DUP_ENTRY' }).code, 409);
  assert.equal(responseFor(new HttpError(403, 'forbidden')).code, 403);
  const log = console.error;
  console.error = () => {};
  try { assert.equal(responseFor(new Error('unknown')).code, 500); }
  finally { console.error = log; }
});

test('auth middleware allows configured roles, blocks others, validates signed tokens', () => {
  const pass = allow('doctor', 'admin');
  let next = 0;
  pass({ user: { role: 'doctor' } }, { status() { throw Error('unexpected'); } }, () => next++);
  assert.equal(next, 1);
  let status;
  pass({ user: { role: 'patient' } }, { status(code) { status = code; return { json() {} }; } }, () => next++);
  assert.equal(status, 403);
  process.env.JWT_SECRET = 'test-secret-only';
  const token = sign({ id: 8, role: 'doctor', doctor_id: 5, token_version: 4 });
  const payload = verifyAccessToken(token);
  assert.equal(payload.id, 8); assert.equal(payload.role, 'doctor'); assert.equal(payload.doctor_id, 5);
  assert.equal(payload.ver, 4);
  assert.equal(typeof payload.exp, 'number');
  let invalidStatus;
  auth({ headers: { authorization: 'Bearer invalid' } }, { status(code) { invalidStatus = code; return { json() {} }; } }, () => {});
  assert.equal(invalidStatus, 401);
});

test('admin permission bypass is immediate and permission cache can be cleared', async () => {
  clearPermCache();
  assert.equal(await hasPerm({ role: 'admin' }, 'anything'), true);
  clearPermCache();
});
