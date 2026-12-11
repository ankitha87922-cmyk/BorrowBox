import { Router } from 'express';
import { z } from 'zod';
import BorrowRequest from '../models/BorrowRequest.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// A person's own completed transactions. Read-only. Late/on-time comes from dates the server recorded when the owner confirmed the return.
// There is no public version of this data, no score, and no way for either party (or an admin) to edit a completed record through the API.
const router = Router();
router.use(requireAuth);

const PAGE = 20;
const listSchema = z.object({ as: z.enum(['borrowed', 'lent']).default('borrowed'), page: z.coerce.number().int().min(1).default(1) });

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const role = req.query.as === 'lent' ? 'owner' : 'borrower';
  const filter = { [role]: req.user._id, status: 'returned' };
  const [rows, total] = await Promise.all([
    BorrowRequest.find(filter).sort({ returnedAt: -1 }).skip((req.query.page - 1) * PAGE).limit(PAGE)
      .populate('item', 'title images').populate(role === 'owner' ? 'borrower' : 'owner', 'name'),
    BorrowRequest.countDocuments(filter),
  ]);
  const records = rows.map((r) => {
    const other = role === 'owner' ? r.borrower : r.owner;
    return {
      id: r._id, role,
      item: { id: r.item?._id ?? null, title: r.item?.title ?? r.itemSnapshot?.title ?? 'Deleted item', image: r.item?.images?.[0]?.url ?? null },
      otherParty: other?.name ?? 'Deleted user',
      daysAgreed: r.days, startedAt: r.startedAt, dueDate: r.dueDate, returnedAt: r.returnedAt,
      returnedLate: Boolean(r.returnedLate), lateByDays: r.lateByDays ?? 0,
    };
  });
  res.json({ success: true, records, page: req.query.page, pages: Math.max(1, Math.ceil(total / PAGE)), total });
}));

router.get('/summary', asyncHandler(async (req, res) => {
  const me = req.user._id;
  const tally = (field) => BorrowRequest.aggregate([
    { $match: { [field]: me, status: 'returned' } },
    { $group: { _id: null, completed: { $sum: 1 }, late: { $sum: { $cond: ['$returnedLate', 1, 0] } } } },
  ]);
  const [b, l, overdueNow] = await Promise.all([
    tally('borrower'), tally('owner'),
    BorrowRequest.countDocuments({ borrower: me, status: 'borrowed', dueDate: { $lt: new Date() } }),
  ]);
  const borrowed = { completed: b[0]?.completed ?? 0, late: b[0]?.late ?? 0 };
  const lent = { completed: l[0]?.completed ?? 0, late: l[0]?.late ?? 0 };
  res.json({
    success: true,
    summary: {
      memberSince: req.user.createdAt,
      borrowed: { completed: borrowed.completed, onTime: borrowed.completed - borrowed.late, late: borrowed.late, overdueNow },
      lent: { completed: lent.completed, returnedOnTime: lent.completed - lent.late, returnedLate: lent.late },
    },
  });
}));

export default router;
