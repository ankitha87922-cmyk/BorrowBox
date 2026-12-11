import { Router } from 'express';
import BorrowRequest from '../models/BorrowRequest.js';
import { limits } from '../middleware/rateLimits.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { CATEGORY_LABELS } from '../models/constants.js';
import { env } from '../config/env.js';

// Public, anonymous, aggregate-only statistics. The endpoint accepts no input, so nothing can be crafted to change a result.
// It returns counts only: no names, emails, messages, item titles, or individual transactions.
const router = Router();

export const METHODOLOGY = [
  'A completed borrowing is a request that the owner confirmed as returned, after a verified handover. Pending, declined, cancelled, and still-active requests are never counted.',
  'Unique items shared is the number of different listings that have been borrowed and returned at least once. A listing borrowed ten times counts once.',
  'Students who took part is the number of different accounts that appear as the owner or the borrower in at least one completed borrowing. Someone who both lends and borrows counts once.',
  'Reuse by category groups completed borrowings by the category of the item, as it was listed at the time of the request.',
  'Activity over time groups completed borrowings by the month in which the return was confirmed, for the last 12 months.',
  'Returned on time is the share of completed borrowings returned on or before the due date, using the return time recorded by the server.',
  'BorrowBox does not report carbon, waste, or cost savings. There is no reliable per-item data to calculate them honestly, so no estimate is shown.',
];

function lastTwelveMonths() {
  const months = [];
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: env.appTimeZone, year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  let y = Number(parts.find((p) => p.type === 'year').value);
  let m = Number(parts.find((p) => p.type === 'month').value);
  for (let i = 0; i < 12; i++) { months.unshift(`${y}-${String(m).padStart(2, '0')}`); m -= 1; if (m === 0) { m = 12; y -= 1; } }
  return months;
}

router.get('/', limits.publicStats, asyncHandler(async (_req, res) => {
  const months = lastTwelveMonths();
  const since = new Date(`${months[0]}-01T00:00:00Z`);
  const [result] = await BorrowRequest.aggregate([
    { $match: { status: 'returned', startedAt: { $exists: true }, returnedAt: { $exists: true } } },
    { $facet: {
      totals: [{ $group: { _id: null, completed: { $sum: 1 }, late: { $sum: { $cond: ['$returnedLate', 1, 0] } } } }],
      items: [{ $group: { _id: '$item' } }, { $count: 'n' }],
      people: [{ $project: { p: ['$owner', '$borrower'] } }, { $unwind: '$p' }, { $match: { p: { $ne: null } } }, { $group: { _id: '$p' } }, { $count: 'n' }],
      byCategory: [
        { $lookup: { from: 'items', localField: 'item', foreignField: '_id', as: 'it' } },
        { $group: { _id: { $ifNull: ['$itemSnapshot.category', { $arrayElemAt: ['$it.category', 0] }] }, n: { $sum: 1 } } },
        { $sort: { n: -1 } },
      ],
      byMonth: [
        { $match: { returnedAt: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$returnedAt', timezone: env.appTimeZone } }, n: { $sum: 1 } } },
      ],
    } },
  ]);
  const completed = result.totals[0]?.completed ?? 0;
  const late = result.totals[0]?.late ?? 0;
  const monthCounts = Object.fromEntries(result.byMonth.map((r) => [r._id, r.n]));
  res.json({
    success: true,
    impact: {
      completedBorrowings: completed,
      uniqueItemsShared: result.items[0]?.n ?? 0,
      studentsParticipating: result.people[0]?.n ?? 0,
      returnedOnTime: completed - late,
      onTimeShare: completed ? Math.round(((completed - late) / completed) * 100) : null,
      byCategory: result.byCategory.map((r) => ({ category: r._id ?? 'unknown', label: CATEGORY_LABELS[r._id] ?? 'Category no longer listed', count: r.n })),
      byMonth: months.map((month) => ({ month, count: monthCounts[month] ?? 0 })),
      methodology: METHODOLOGY,
    },
  });
}));

export default router;
