import { Router } from 'express';
import Item from '../models/Item.js';
import BorrowRequest from '../models/BorrowRequest.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

// Every number comes from a live database count. Nothing is estimated or hard-coded.
router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const me = req.user._id;
  const now = new Date();
  const [listed, available, lentOut, incomingPending, borrowingNow, borrowingOverdue, lentOverdue, returnedLoans] = await Promise.all([
    Item.countDocuments({ owner: me, removedByAdmin: false }),
    Item.countDocuments({ owner: me, removedByAdmin: false, status: 'available' }),
    BorrowRequest.countDocuments({ owner: me, status: 'borrowed' }),
    BorrowRequest.countDocuments({ owner: me, status: 'pending' }),
    BorrowRequest.countDocuments({ borrower: me, status: 'borrowed' }),
    BorrowRequest.countDocuments({ borrower: me, status: 'borrowed', dueDate: { $lt: now } }),
    BorrowRequest.countDocuments({ owner: me, status: 'borrowed', dueDate: { $lt: now } }),
    BorrowRequest.countDocuments({ borrower: me, status: 'returned' }),
  ]);
  res.json({ success: true, stats: { listed, available, lentOut, incomingPending, borrowingNow, borrowingOverdue, lentOverdue, returnedLoans } });
}));

export default router;
