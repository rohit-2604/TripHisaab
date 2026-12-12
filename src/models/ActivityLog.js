import mongoose from 'mongoose';

const activityLogSchema = new mongoose.Schema(
  {
    tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
    action: { type: String, required: true, maxlength: 50 }, // e.g. cost.added, payment.deleted
    detail: { type: String, maxlength: 300 }, // plain words, e.g. "Added Homestay ₹16,000"
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activityLogSchema.index({ tripId: 1, createdAt: -1 });

export const ActivityLog = mongoose.models.ActivityLog || mongoose.model('ActivityLog', activityLogSchema);
