import { HttpError } from '../lib/http.js';
import { t } from '../strings/index.js';

export function requireLogin(req, _res, next) {
  if (!req.session?.userId) return next(new HttpError(401, t('auth.loginNeeded'), { code: 'login' }));
  next();
}
