// Date-only helpers ("YYYY-MM-DD" strings) for the availability calendar.
// Dates are calendar days in the campus time zone, so there is no time-of-day or UTC-offset ambiguity.
// ISO date strings sort correctly as plain strings, which keeps range comparisons simple and safe.

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateOnly(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function addDays(value, days) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// Today's calendar date in a given IANA time zone, for example "Asia/Kolkata".
export function todayIn(timeZone = 'UTC', now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isValidTimeZone(timeZone) {
  try { new Intl.DateTimeFormat('en-CA', { timeZone }); return true; } catch { return false; }
}

// Inclusive ranges: [aStart, aEnd] and [bStart, bEnd] overlap if they share at least one day.
export const rangesOverlap = (aStart, aEnd, bStart, bEnd) => aStart <= bEnd && bStart <= aEnd;

export const daysInclusive = (start, end) =>
  Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
