// Reads and validates environment variables once, at startup.
// The server refuses to start with missing or invalid configuration.

import { createHmac } from 'node:crypto';

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

const problems = [];

const required = [
  'MONGODB_URI',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
];

const missing = required.filter(
    (key) => !process.env[key]?.trim()
);

if (missing.length) {
  problems.push(
      `Missing required environment variables: ${missing.join(', ')}`
  );
}

for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
  const value = process.env[key];

  if (value && value.length < 32) {
    problems.push(`${key} must be at least 32 characters long.`);
  }
}

if (
    process.env.JWT_ACCESS_SECRET &&
    process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET
) {
  problems.push(
      'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different.'
  );
}

// Validate the MongoDB connection string format.
if (
    process.env.MONGODB_URI &&
    !/^mongodb(?:\+srv)?:\/\//i.test(process.env.MONGODB_URI)
) {
  problems.push('MONGODB_URI must be a valid MongoDB connection string.');
}

// Validate the server port.
const rawPort = process.env.PORT?.trim();
const port = rawPort ? Number(rawPort) : 5000;

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  problems.push('PORT must be a valid number between 1 and 65535.');
}

// Cloudinary configuration.
const cloudinary = {
  cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
  apiKey: process.env.CLOUDINARY_API_KEY?.trim(),
  apiSecret: process.env.CLOUDINARY_API_SECRET?.trim(),
};

const cloudinaryValues = [
  cloudinary.cloudName,
  cloudinary.apiKey,
  cloudinary.apiSecret,
];

const cloudinaryCount = cloudinaryValues.filter(Boolean).length;
const hasCloudinary = cloudinaryCount === 3;

if (cloudinaryCount > 0 && !hasCloudinary) {
  problems.push(
      'Provide all three Cloudinary credentials or leave all three blank.'
  );
}

if (isProduction && !hasCloudinary) {
  problems.push(
      'Cloudinary credentials are required in production so uploaded images are stored permanently.'
  );
}

// Frontend origins.
const rawOrigins = process.env.CLIENT_ORIGIN?.trim();

if (isProduction && !rawOrigins) {
  problems.push(
      'CLIENT_ORIGIN must be configured with your production frontend URL.'
  );
}

const clientOrigins = (rawOrigins || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

for (const origin of clientOrigins) {
  try {
    const parsed = new URL(origin);

    if (
        !['http:', 'https:'].includes(parsed.protocol) ||
        parsed.origin !== origin
    ) {
      problems.push(`Invalid CLIENT_ORIGIN entry: ${origin}`);
    }

    if (isProduction && parsed.protocol !== 'https:') {
      problems.push('Production CLIENT_ORIGIN entries must use HTTPS.');
    }
  } catch {
    problems.push(`Invalid CLIENT_ORIGIN entry: ${origin}`);
  }
}

// Time zone used to decide what "today" means for the availability calendar.
const appTimeZone = (process.env.APP_TIMEZONE || 'UTC').trim();
try {
  new Intl.DateTimeFormat('en-CA', { timeZone: appTimeZone });
} catch {
  problems.push(`APP_TIMEZONE "${appTimeZone}" is not a valid IANA time zone, for example Asia/Kolkata.`);
}

// Number of reverse proxies in front of the API (Render, Railway and similar use 1).
const trustProxyHops = process.env.TRUST_PROXY_HOPS === undefined ? 1 : Number(process.env.TRUST_PROXY_HOPS);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
  problems.push('TRUST_PROXY_HOPS must be a whole number from 0 to 5.');
}

if (problems.length) {
  problems.forEach((problem) => console.error(problem));
  process.exit(1);
}

export const env = Object.freeze({
  isProduction,
  isTest,
  port,
  mongoUri: process.env.MONGODB_URI,
  clientOrigins,
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
  // Key for hashing handover codes. Derived from the refresh secret unless OTP_SECRET is set.
  otpSecret: process.env.OTP_SECRET?.trim() || createHmac('sha256', process.env.JWT_REFRESH_SECRET || '').update('borrowbox-otp-v1').digest('hex'),
  appTimeZone,
  trustProxyHops,
  strictRateLimits: process.env.RATE_LIMITS_STRICT === '1',
  cloudinary,
  hasCloudinary,
});