import mongoose from 'mongoose';

const wishlistSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });
wishlistSchema.index({ user: 1, item: 1 }, { unique: true }); // database-level duplicate protection
wishlistSchema.index({ user: 1, createdAt: -1 });
wishlistSchema.index({ item: 1 });

export default mongoose.model('WishlistEntry', wishlistSchema);
