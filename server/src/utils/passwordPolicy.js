// Password rules. Pure function so the same checks run in the API and in tests.
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 72; // bcrypt ignores everything after 72 bytes, so longer input would be silently truncated

const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd123', 'passw0rd1234',
  '1234567890', '12345678910', 'qwerty12345', 'qwertyuiop1', 'iloveyou123', 'welcome123', 'welcome1234',
  'admin12345', 'letmein1234', 'abc1234567', 'abcd123456', 'changeme123', 'borrowbox123', 'student1234',
  'college1234', 'university1', 'monkey12345', 'dragon12345', 'football123', 'baseball123',
]);

export function passwordProblems(password, { email = '', name = '' } = {}) {
  const problems = [];
  if (typeof password !== 'string') return ['Enter a password.'];
  if (password.length < PASSWORD_MIN) problems.push(`Password must be at least ${PASSWORD_MIN} characters.`);
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX) problems.push(`Password must be ${PASSWORD_MAX} bytes or fewer.`);
  if (!/[A-Za-z]/.test(password)) problems.push('Password must include a letter.');
  if (!/\d/.test(password)) problems.push('Password must include a number.');
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) problems.push('That password is too common. Choose a less predictable one.');
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 4 && lower.includes(local)) problems.push('Password must not contain your email name.');
  const first = String(name).trim().split(/\s+/)[0]?.toLowerCase();
  if (first && first.length >= 4 && lower.includes(first)) problems.push('Password must not contain your name.');
  return problems;
}
