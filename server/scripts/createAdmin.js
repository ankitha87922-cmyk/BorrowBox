// Creates the first administrator. Usage: npm run create-admin
// Reads ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD from server/.env. Nothing is hard-coded.
import mongoose from 'mongoose';
import '../src/config/env.js';
import User from '../src/models/User.js';

const { MONGODB_URI, ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD in server/.env first.');
  process.exit(1);
}
if (ADMIN_PASSWORD.length < 10 || !/[A-Za-z]/.test(ADMIN_PASSWORD) || !/\d/.test(ADMIN_PASSWORD)) {
  console.error('ADMIN_PASSWORD must be at least 10 characters and include a letter and a number.');
  process.exit(1);
}

await mongoose.connect(MONGODB_URI);
const email = ADMIN_EMAIL.trim().toLowerCase();
const existing = await User.findOne({ email });
if (existing) {
  existing.role = 'admin';
  await existing.save();
  console.log(`Existing user ${email} is now an admin.`);
} else {
  await User.create({
    name: ADMIN_NAME, email, campus: 'Administration',
    passwordHash: await User.hashPassword(ADMIN_PASSWORD), role: 'admin', termsAcceptedAt: new Date(),
  });
  console.log(`Admin ${email} created.`);
}
await mongoose.disconnect();
