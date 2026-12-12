import { z } from 'zod';
import mongoose from 'mongoose';
import { toDate } from './dates.js';
import { t } from '../strings/index.js';

export const objectId = z.string().refine((v) => mongoose.isValidObjectId(v) && /^[a-f0-9]{24}$/i.test(v), () => ({ message: t('errors.notFound') }));

/** "YYYY-MM-DD", '' or null -> Date | null. Missing stays undefined (for PATCH). */
export const dateField = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, t('errors.badDate')), z.literal(''), z.null()])
  .optional()
  .refine((v) => !v || !Number.isNaN(toDate(v).getTime()), t('errors.badDate'))
  .transform((v) => (v === undefined ? undefined : v ? toDate(v) : null));

export const paiseField = z
  .number({ invalid_type_error: t('errors.badAmount'), required_error: t('errors.badAmount') })
  .int(t('errors.badAmount'))
  .positive(t('errors.amountNotPositive'))
  .max(1e12, t('errors.badAmount'));

/** Optional text: '' becomes undefined so it is unset in the database. */
export const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, t('errors.tooLong'))
    .optional()
    .transform((v) => (v ? v : undefined));

export const requiredText = (max, messageKey) => z.string({ required_error: t(messageKey) }).trim().min(1, t(messageKey)).max(max, t('errors.tooLong'));
