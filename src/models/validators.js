import { t } from '../strings/index.js';
// Shared schema pieces. All money is whole paise.

export const paise = (opts = {}) => ({
  type: Number,
  validate: {
    validator: (v) => v == null || (Number.isSafeInteger(v) && (opts.allowZero ? v >= 0 : v > 0)),
    message: () => t(opts.allowZero ? 'errors.amountNotWholePaise' : 'errors.amountNotPositive'),
  },
  ...opts.schema,
});

// Names compare without case: "Aman" and "aman" are the same person.
export const caseInsensitive = { locale: 'en', strength: 2 };
