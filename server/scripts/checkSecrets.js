// Fails if a file that Git would track contains something that looks like a real credential.
// Run: npm run check:secrets (also run automatically by the test suite).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'uploads']);
const SKIP_FILES = /package-lock\.json$|\.(png|jpe?g|webp|ico|zip)$/i;
const RULES = [
  [/mongodb(?:\+srv)?:\/\/[^\s:@/]+:[^\s@]+@/i, 'MongoDB connection string with a username and password'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/, 'AWS access key'],
  [/^\s*(?:JWT_(?:ACCESS|REFRESH)_SECRET|OTP_SECRET|CLOUDINARY_API_SECRET|ADMIN_PASSWORD)[ \t]*=[ \t]*\S{8,}/m, 'secret value assigned in a committed file'],
];

export function scan(dir = root) {
  const hits = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { hits.push(...scan(full)); continue; }
    if (SKIP_FILES.test(entry.name) || entry.name === '.env' || /^\.env\.(?!example$)/.test(entry.name)) continue; // real .env files are gitignored
    if (fs.statSync(full).size > 1_000_000) continue;
    const text = fs.readFileSync(full, 'utf8');
    for (const [re, label] of RULES) if (re.test(text)) hits.push(`${path.relative(root, full)}: ${label}`);
  }
  return hits;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const hits = scan();
  if (hits.length) { console.error('Possible secrets found:\n' + hits.map((h) => `  - ${h}`).join('\n')); process.exit(1); }
  console.log('No secrets found in tracked-style files.');
}
