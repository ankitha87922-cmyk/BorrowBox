import mongoose from 'mongoose';
import { CHAT_RETENTION_DAYS } from './constants.js';

// Private chat messages, always tied to one borrow request. Stored as plain text and escaped by the UI when rendered.
const messageSchema = new mongoose.Schema({
  request: { type: mongoose.Schema.Types.ObjectId, ref: 'BorrowRequest', required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
  // Set when the transaction ends. MongoDB then deletes the message automatically (documented retention policy).
  retainUntil: { type: Date, index: { expireAfterSeconds: 0 } },
}, { timestamps: { createdAt: true, updatedAt: false } });
messageSchema.index({ request: 1, createdAt: 1 });

export const retentionDeadline = () => new Date(Date.now() + CHAT_RETENTION_DAYS * 86400000);
export default mongoose.model('Message', messageSchema);
