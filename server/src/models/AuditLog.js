import mongoose from 'mongoose';

// Append-only record of administrator actions. There is deliberately no API to edit or delete entries.
const auditLogSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  action: { type: String, required: true, maxlength: 60 },
  targetType: { type: String, required: true, maxlength: 30 },
  targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
  summary: { type: String, maxlength: 300, default: '' }, // never contains passwords, codes, or message text
}, { timestamps: { createdAt: true, updatedAt: false } });
auditLogSchema.index({ createdAt: -1 });

export default mongoose.model('AuditLog', auditLogSchema);
