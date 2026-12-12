import crypto from 'node:crypto';
import { HttpError } from '../lib/http.js';
import { t } from '../strings/index.js';

/** Token for this session, created on first use. */
export function csrfTokenFor(req) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(24).toString('base64url');
  return req.session.csrfToken;
}

/** Every request that changes something must send the session's token in X-CSRF-Token. */
export function csrfProtect(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = req.get('x-csrf-token') ?? '';
  const expected = req.session?.csrfToken ?? '';
  const ok =
    sent.length > 0 &&
    sent.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected));
  next(ok ? undefined : new HttpError(403, t('errors.csrf'), { code: 'csrf' }));
}
