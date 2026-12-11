import mongoose from 'mongoose';

const responseSchema = new mongoose.Schema({
  post: { type: mongoose.Schema.Types.ObjectId, ref: 'WantedPost', required: true },
  responder: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item' }, // optional: one of the responder's own listings
  message: { type: String, trim: true, maxlength: 300, default: '' },
}, { timestamps: { createdAt: true, updatedAt: false } });
responseSchema.index({ post: 1, responder: 1 }, { unique: true });
responseSchema.index({ post: 1, createdAt: -1 });

export default mongoose.model('WantedResponse', responseSchema);
