import mongoose from 'mongoose';

// One row per live refresh token. Lets logout, password change, and suspension actually revoke sessions,
// and lets the server detect a stolen refresh token being replayed after rotation.
const sessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  jtiHash: { type: String, required: true, unique: true }, // SHA-256 of the token id, never the id itself
  replacedAt: Date, // set when the token has been rotated; a short grace period tolerates parallel refreshes
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: { createdAt: true, updatedAt: false } });

export default mongoose.model('Session', sessionSchema);
