import mongoose from 'mongoose';
import { REQUEST_STATUSES } from './constants.js';

const borrowRequestSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true, index: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    borrower: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    days: { type: Number, required: true, min: 1, max: 30 },
    message: { type: String, trim: true, maxlength: 300, default: '' },
    status: { type: String, enum: REQUEST_STATUSES, default: 'pending', index: true },
    responseNote: { type: String, trim: true, maxlength: 300, default: '' },
    // Copied at creation so the record stays readable (and statistics stay accurate) if the item is later deleted.
    itemSnapshot: { title: { type: String, maxlength: 100 }, category: { type: String, maxlength: 40 } },
    requestedStart: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    requestedEnd: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    // Snapshot of the agreed pickup point, so the transaction stays consistent if an admin later renames or deactivates it.
    pickup: { point: { type: mongoose.Schema.Types.ObjectId, ref: 'PickupPoint' }, name: { type: String, maxlength: 120 } },
    // Handover code state. Only a keyed hash is stored, and it is excluded from every query unless explicitly selected.
    handoverOtp: {
      hash: { type: String, select: false },
      expiresAt: Date,
      attempts: { type: Number, default: 0 },
      generatedAt: Date,
      usedAt: Date,
      generationWindowStart: Date,
      generationCount: { type: Number, default: 0 },
    },
    returnRequestedAt: Date,
    returnedLate: { type: Boolean }, // written once when the owner confirms the return, from server time. Never editable.
    lateByDays: { type: Number, min: 0 },
    approvedAt: Date,
    startedAt: Date,
    dueDate: Date,
    returnedAt: Date,
  },
  { timestamps: true }
);

// A borrower can have only one pending request per item.
borrowRequestSchema.index(
  { item: 1, borrower: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);

borrowRequestSchema.index({ item: 1, status: 1 });
borrowRequestSchema.index({ owner: 1, status: 1, createdAt: -1 });
borrowRequestSchema.index({ borrower: 1, status: 1, createdAt: -1 });
borrowRequestSchema.index({ status: 1, returnedAt: 1 });

export default mongoose.model('BorrowRequest', borrowRequestSchema);
