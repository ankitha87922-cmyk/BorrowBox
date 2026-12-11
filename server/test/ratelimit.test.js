// Rate-limit tests. These run with RATE_LIMITS_STRICT=1 so the real production limits apply. Run: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, shutdown, client, signup, approvedLoan, newUser } from './helpers.js';

before(() => boot({ strictLimits: true }));
after(shutdown);

const until429 = async (max, fn) => {
  for (let i = 1; i <= max; i++) { const r = await fn(i); if (r.status === 429) return i; }
  return null;
};

test('chat: message sending is limited per account', async () => {
  const owner = await signup(), borrower = await signup();
  const { request } = await approvedLoan(owner, borrower);
  const hit = await until429(30, (i) => owner.call('POST', `/requests/${request.id}/messages`, { body: `message ${i}` }));
  assert.equal(hit, 21, 'the 21st message in a minute is refused');
  // The limit is per account: the other participant is not affected.
  assert.equal((await borrower.call('POST', `/requests/${request.id}/messages`, { body: 'still fine' })).status, 201);
});

test('OTP: verification attempts are limited per account', async () => {
  const owner = await signup(), borrower = await signup();
  const { request } = await approvedLoan(owner, borrower);
  await borrower.call('POST', `/requests/${request.id}/handover-code`);
  const hit = await until429(25, () => owner.call('POST', `/requests/${request.id}/handover/verify`, { code: '000000' }));
  assert.equal(hit, 16);
});

test('wanted posts: creation is limited per hour', async () => {
  const u = await signup();
  const hit = await until429(10, (i) => u.call('POST', '/wanted', { title: `Need item number ${i}`, category: 'other', description: 'Something I need for a project this week.' }));
  assert.equal(hit, 6);
});

test('password change attempts are limited per account', async () => {
  const u = await signup();
  const hit = await until429(15, () => u.call('PATCH', '/auth/me/password', { currentPassword: 'Wrong-Password-1', newPassword: 'Another-Strong-77z' }));
  assert.equal(hit, 11);
});

test('login attempts are limited per network address', async () => {
  const hit = await until429(30, (i) => client().call('POST', '/auth/login', { email: `nobody${i}@example.test`, password: 'Wrong-Password-1' }));
  assert.equal(hit, 21);
});

test('registration is limited per network address', async () => {
  let successes = 0, blocked = false;
  for (let i = 0; i < 15 && !blocked; i++) {
    const r = await client().call('POST', '/auth/register', newUser(9000 + i, { email: `limit${i}@example.test` }));
    if (r.status === 429) blocked = true; else if (r.status === 201) successes += 1;
  }
  assert.ok(blocked, 'registration eventually returns 429');
  assert.ok(successes <= 10);
});
