// Dependency-free unit tests for the security-critical pure logic. Run: node --test test/unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateOtp, hashOtp, otpMatches, isWellFormedOtp } from '../src/utils/otp.js';
import { isValidDateOnly, addDays, rangesOverlap, daysInclusive, todayIn, isValidTimeZone } from '../src/utils/dates.js';
import { passwordProblems } from '../src/utils/passwordPolicy.js';
import { LoginThrottle } from '../src/utils/loginThrottle.js';

test('OTP: always six digits, and the distribution is not obviously broken', () => {
  const seen = new Set();
  for (let i = 0; i < 3000; i++) { const c = generateOtp(); assert.match(c, /^\d{6}$/); seen.add(c); }
  assert.ok(seen.size > 2900, 'codes should be almost all distinct');
});

test('OTP: hash is keyed, request-bound, and never equals the plaintext', () => {
  const h = hashOtp('123456', 'req1', 'secret-a');
  assert.notEqual(h, '123456');
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.notEqual(h, hashOtp('123456', 'req2', 'secret-a'), 'bound to the request');
  assert.notEqual(h, hashOtp('123456', 'req1', 'secret-b'), 'bound to the server secret');
});

test('OTP: matching accepts only the right code and rejects malformed input', () => {
  const h = hashOtp('048213', 'r', 's');
  assert.equal(otpMatches('048213', 'r', 's', h), true, 'leading zeros preserved');
  assert.equal(otpMatches('048214', 'r', 's', h), false);
  assert.equal(otpMatches('48213', 'r', 's', h), false);
  assert.equal(otpMatches('0482130', 'r', 's', h), false);
  assert.equal(otpMatches(48213, 'r', 's', h), false);
  assert.equal(otpMatches('048213', 'other', 's', h), false, 'code from another request');
  assert.equal(otpMatches('048213', 'r', 's', undefined), false);
  assert.equal(otpMatches('048213', 'r', 's', 'zz'), false);
  assert.equal(isWellFormedOtp('12345a'), false);
});

test('dates: strict calendar validation', () => {
  for (const ok of ['2026-01-31', '2028-02-29']) assert.equal(isValidDateOnly(ok), true, ok);
  for (const bad of ['2026-02-30', '2027-02-29', '2026-13-01', '2026-1-1', '2026-01-01T00:00:00Z', '', null, 20260101, '2026-00-10'])
    assert.equal(isValidDateOnly(bad), false, String(bad));
});

test('dates: arithmetic crosses month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(daysInclusive('2026-05-01', '2026-05-01'), 1);
  assert.equal(daysInclusive('2026-05-01', '2026-05-07'), 7);
});

test('dates: inclusive range overlap, including touching and containing ranges', () => {
  assert.equal(rangesOverlap('2026-05-01', '2026-05-05', '2026-05-05', '2026-05-09'), true, 'share one day');
  assert.equal(rangesOverlap('2026-05-01', '2026-05-05', '2026-05-06', '2026-05-09'), false, 'adjacent days do not overlap');
  assert.equal(rangesOverlap('2026-05-01', '2026-05-30', '2026-05-10', '2026-05-12'), true, 'contained');
  assert.equal(rangesOverlap('2026-05-10', '2026-05-12', '2026-05-01', '2026-05-30'), true, 'containing');
  assert.equal(rangesOverlap('2026-05-10', '2026-05-12', '2026-06-01', '2026-06-02'), false);
});

test('dates: "today" follows the configured time zone', () => {
  const instant = new Date('2026-06-30T20:00:00Z'); // already July 1 in Kolkata (UTC+5:30), still June 30 in UTC
  assert.equal(todayIn('UTC', instant), '2026-06-30');
  assert.equal(todayIn('Asia/Kolkata', instant), '2026-07-01');
  assert.equal(isValidTimeZone('Asia/Kolkata'), true);
  assert.equal(isValidTimeZone('Not/AZone'), false);
});

test('password policy', () => {
  assert.deepEqual(passwordProblems('CorrectHorse42'), []);
  assert.ok(passwordProblems('short1').length > 0);
  assert.ok(passwordProblems('onlylettersnonumber').some((p) => /number/.test(p)));
  assert.ok(passwordProblems('1234567890123').some((p) => /letter/.test(p)));
  assert.ok(passwordProblems('Password1234').some((p) => /common/.test(p)));
  assert.ok(passwordProblems('x'.repeat(80) + '1').some((p) => /bytes/.test(p)));
  assert.ok(passwordProblems('ankitha12345', { email: 'ankitha@college.test' }).some((p) => /email/.test(p)));
  assert.ok(passwordProblems('Priyanka2024x', { name: 'Priyanka Rao' }).some((p) => /name/.test(p)));
});

test('login throttle: locks after repeated failures, unlocks on time, resets on success', () => {
  let t = 1_000_000;
  const th = new LoginThrottle({ maxFailures: 3, windowMs: 1000, lockMs: 5000, now: () => t });
  th.fail('a@x'); th.fail('a@x');
  assert.equal(th.lockedFor('a@x'), 0);
  th.fail('a@x');
  assert.ok(th.lockedFor('a@x') > 0, 'locked at the third failure');
  assert.equal(th.lockedFor('b@x'), 0, 'other accounts unaffected');
  t += 5001;
  assert.equal(th.lockedFor('a@x'), 0, 'lock expires');
  th.fail('c@x'); th.succeed('c@x'); th.fail('c@x'); th.fail('c@x');
  assert.equal(th.lockedFor('c@x'), 0, 'success resets the counter');
  t += 5000; th.fail('d@x'); t += 2000; th.fail('d@x'); th.fail('d@x');
  assert.equal(th.lockedFor('d@x'), 0, 'failures outside the window do not accumulate');
});

test('login throttle: memory is bounded', () => {
  const th = new LoginThrottle({ maxEntries: 50 });
  for (let i = 0; i < 500; i++) th.fail(`u${i}@x`);
  assert.ok(th.entries.size <= 50);
});
