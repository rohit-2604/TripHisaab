import mongoose from 'mongoose';
import { t } from '../strings/index.js';
import { paise } from './validators.js';

export const PAYMENT_METHODS = ['upi', 'cash', 'card', 'bank', 'other'];

// Either toward a cost (costId) or from one person to another (payeeId). Never both.
const paymentSchema = new mongoose.Schema(
  {
    tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    payerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
    costId: { type: mongoose.Schema.Types.ObjectId, ref: 'Cost', default: null },
    payeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', default: null },
    amountPaise: paise({ schema: { required: true } }),
    paidOn: { type: Date, default: Date.now },
    method: { type: String, enum: PAYMENT_METHODS, default: 'upi' },
    note: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

paymentSchema.pre('validate', function (next) {
  const hasCost = this.costId != null;
  const hasPayee = this.payeeId != null;
  if (hasCost === hasPayee) this.invalidate('costId', t('errors.paymentTarget'));
  if (hasPayee && this.payerId && this.payeeId.equals(this.payerId)) this.invalidate('payeeId', t('errors.payingSelf'));
  next();
});

paymentSchema.index({ costId: 1 }, { partialFilterExpression: { costId: { $type: 'objectId' } } });

export const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
