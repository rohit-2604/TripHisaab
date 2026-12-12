import mongoose from 'mongoose';
import { paise } from './validators.js';
import { splitCost, MoneyError } from '../money/engine.js';

export const COST_CATEGORIES = ['travel', 'stay', 'transport', 'food', 'activity', 'shopping', 'other'];
export const SPLIT_TYPES = ['equal', 'exact', 'shares'];

// One row per person in the cost. Shares themselves are calculated, never stored.
const costShareSchema = new mongoose.Schema(
  {
    memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
    weight: { type: Number, default: 1 },
    exactPaise: paise({ allowZero: true }),
  },
  { _id: false },
);

const costSchema = new mongoose.Schema(
  {
    tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    category: { type: String, enum: COST_CATEGORIES, default: 'other' },
    totalPaise: paise({ schema: { required: true } }),
    vendor: { type: String, trim: true, maxlength: 100 },
    dueDate: Date,
    splitType: { type: String, enum: SPLIT_TYPES, default: 'equal' },
    plannedPayerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', default: null },
    shares: { type: [costShareSchema], default: undefined },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Use the engine's own rules, so the form shows the same messages ("₹500 not assigned").
costSchema.pre('validate', function (next) {
  try {
    splitCost({ totalPaise: this.totalPaise, splitType: this.splitType, shares: (this.shares ?? []).map((s) => s.toObject()) });
  } catch (err) {
    if (err instanceof MoneyError) this.invalidate('shares', err.message);
    else return next(err);
  }
  next();
});

export const Cost = mongoose.models.Cost || mongoose.model('Cost', costSchema);
