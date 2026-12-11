import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scan } from '../scripts/checkSecrets.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('no credentials are present in files that would be committed', () => {
  assert.deepEqual(scan(), []);
});

test('.env files are git-ignored, and .env.example has no secret values', () => {
  const ignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  assert.match(ignore, /^\.env$/m);
  assert.match(ignore, /^uploads\/$/m);
  const example = fs.readFileSync(path.join(root, 'server', '.env.example'), 'utf8');
  for (const key of ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'ADMIN_PASSWORD', 'OTP_SECRET']) {
    const line = example.split('\n').find((l) => l.startsWith(`${key}=`));
    if (line) assert.equal(line.trim(), `${key}=`, `${key} must be blank in .env.example`);
  }
});
