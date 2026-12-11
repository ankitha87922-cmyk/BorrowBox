import mongoose from 'mongoose';
import bcrypt from 'bcrypt';

const BCRYPT_ROUNDS = 12;

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    campus: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    // Bumping this invalidates every refresh token issued before (logout, password change, suspension).
    tokenVersion: { type: Number, default: 0 },
    termsAcceptedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

userSchema.statics.hashPassword = (plain) => bcrypt.hash(plain, BCRYPT_ROUNDS);
userSchema.methods.verifyPassword = function verifyPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};
userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    campus: this.campus,
    role: this.role,
    status: this.status,
    createdAt: this.createdAt,
  };
};

export default mongoose.model('User', userSchema);
