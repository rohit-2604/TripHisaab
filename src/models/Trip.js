import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { t } from '../strings/index.js';

export const TRIP_STATUSES = ['planning', 'on_trip', 'settling', 'settled', 'archived'];

/** Random 128-bit token for the share link, URL-safe. */
export const newShareToken = () => crypto.randomBytes(16).toString('base64url');

const tripSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    place: { type: String, trim: true, maxlength: 100 },
    startDate: Date,
    endDate: {
      type: Date,
      validate: {
        validator(v) {
          return !v || !this.startDate || v >= this.startDate;
        },
        message: () => t('errors.endBeforeStart'),
      },
    },
    shareToken: { type: String, required: true, unique: true, default: newShareToken },
    status: { type: String, enum: TRIP_STATUSES, default: 'planning' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

tripSchema.index({ ownerId: 1, createdAt: -1 });

export const Trip = mongoose.models.Trip || mongoose.model('Trip', tripSchema);
