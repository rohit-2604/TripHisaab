import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { MoneyError } from '../money/engine.js';
import { t } from '../strings/index.js';

/** An error with an HTTP status and a message safe to show on screen. */
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const notFound = () => new HttpError(404, t('errors.notFound'));

/** Parse a request body with a Zod schema; throws ZodError (shown as 400). */
export const parse = (schema, data) => schema.parse(data ?? {});

/** Express error handler: always JSON { error, fields? }, never a stack trace. */
export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
  if (err instanceof MoneyError) return res.status(400).json({ error: err.message, code: err.code });
  if (err instanceof ZodError) {
    const fields = {};
    for (const issue of err.issues) fields[issue.path.join('.')] ??= issue.message;
    return res.status(400).json({ error: err.issues[0]?.message ?? t('errors.badRequest'), fields });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    return res.status(400).json({ error: first?.message ?? t('errors.badRequest') });
  }
  if (err?.code === 11000) {
    const key = Object.keys(err.keyPattern ?? {}).join(',');
    const message = key.includes('email') ? t('auth.emailTaken') : key.includes('name') ? t('people.nameTaken') : t('errors.badRequest');
    return res.status(409).json({ error: message });
  }
  if (err instanceof mongoose.Error.CastError) return res.status(404).json({ error: t('errors.notFound') });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: t('errors.badRequest') });
  console.error(err);
  res.status(500).json({ error: t('app.somethingWrong') });
}
