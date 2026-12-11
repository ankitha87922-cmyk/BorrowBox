import mongoose from 'mongoose';
import { REPORT_REASONS } from './constants.js';

const reportSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true, index: true },
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, trim: true, maxlength: 500, default: '' },
    status: { type: String, enum: ['open', 'resolved'], default: 'open', index: true },
    resolutionNote: { type: String, trim: true, maxlength: 300, default: '' },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: Date,
  },
  { timestamps: true }
);

reportSchema.index({ item: 1, reporter: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });

export default mongoose.model('Report', reportSchema);
