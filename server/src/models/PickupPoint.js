import mongoose from 'mongoose';

// Official campus pickup points. Created and verified by administrators only. None are bundled with the app.
const pickupPointSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  campus: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, trim: true, maxlength: 300, default: '' },
  // Optional until an administrator supplies real coordinates. Without them the point is listed but not drawn on the map.
  latitude: { type: Number, min: -90, max: 90 },
  longitude: { type: Number, min: -180, max: 180 },
  active: { type: Boolean, default: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  verifiedAt: { type: Date, default: Date.now },
}, { timestamps: true });
pickupPointSchema.index({ campus: 1, name: 1 }, { unique: true });
pickupPointSchema.pre('validate', function check(next) {
  if ((this.latitude == null) !== (this.longitude == null)) this.invalidate('latitude', 'Provide both latitude and longitude, or neither.');
  next();
});

export default mongoose.model('PickupPoint', pickupPointSchema);
