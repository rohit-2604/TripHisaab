import mongoose from 'mongoose';
import { t } from '../strings/index.js';
import { caseInsensitive } from './validators.js';

const memberSchema = new mongoose.Schema({
  tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  phone: { type: String, trim: true, maxlength: 20, match: [/^\+?[0-9 -]{6,20}$/, t('errors.badPhone')] },
  upiId: { type: String, trim: true, maxlength: 100, match: [/^[\w.-]{2,}@[a-zA-Z][\w.-]*$/, t('errors.badUpi')] },
  active: { type: Boolean, default: true },
  // Order people were added. Decides who gets leftover paise and who wins ties.
  sortOrder: { type: Number, required: true, validate: Number.isSafeInteger },
});

memberSchema.index({ tripId: 1, name: 1 }, { unique: true, collation: caseInsensitive });
memberSchema.index({ tripId: 1, sortOrder: 1 });

/** sortOrder for the next person added to a trip. */
memberSchema.statics.nextSortOrder = async function (tripId, session) {
  const last = await this.findOne({ tripId }).sort({ sortOrder: -1 }).select('sortOrder').session(session ?? null).lean();
  return last ? last.sortOrder + 1 : 0;
};

export const Member = mongoose.models.Member || mongoose.model('Member', memberSchema);
