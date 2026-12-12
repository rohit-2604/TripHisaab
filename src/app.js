import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { csrfProtect } from './middleware/csrf.js';
import { errorHandler, notFound } from './lib/http.js';
import { authRoutes } from './routes/auth.js';
import { tripRoutes } from './routes/trips.js';
import { memberRoutes } from './routes/members.js';
import { costRoutes } from './routes/costs.js';
import { paymentRoutes } from './routes/payments.js';
import { publicApiRoutes, publicPageRoutes } from './routes/public.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, '..', 'public');
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

/** Builds the Express app. Call after connecting to MongoDB (sessions are stored there). */
export function createApp({
  production = process.env.NODE_ENV === 'production',
  sessionSecret = process.env.SESSION_SECRET,
  loginLimit = 5,
} = {}) {
  if (production && (!sessionSecret || sessionSecret.length < 32)) {
    throw new Error('SESSION_SECRET must be set to at least 32 random characters in production.');
  }
  const app = express();
  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 1); // behind a proxy that terminates HTTPS

  // The live-update socket is same-site ('self' covers it in current browsers); with APP_URL
  // set, its ws(s):// address is listed too for older ones.
  const liveOrigin = process.env.APP_URL ? new URL(process.env.APP_URL).origin.replace(/^http/, 'ws') : null;
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'"],
          'img-src': ["'self'", 'data:'],
          'connect-src': ["'self'", ...(liveOrigin ? [liveOrigin] : [])],
          'form-action': ["'self'"],
          'frame-ancestors': ["'none'"],
          'upgrade-insecure-requests': production ? [] : null,
        },
      },
      referrerPolicy: { policy: 'no-referrer' }, // trip links carry the token
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  // Pages, CSS, JS and icons need no login, so they are served before the session is looked up:
  // no database round trip for every file. Cached for an hour in production.
  const cache = production ? '1h' : 0;
  app.use(publicPageRoutes(publicDir));
  app.get('/js/format.js', (_req, res) => res.sendFile(path.join(here, 'money', 'format.js'), { maxAge: cache }));
  app.get('/strings/en.json', (_req, res) => res.sendFile(path.join(here, 'strings', 'en.json'), { maxAge: cache }));
  app.use(express.static(publicDir, { extensions: ['html'], maxAge: cache }));

  app.use(
    session({
      name: 'th.sid',
      secret: sessionSecret || crypto.randomBytes(32).toString('hex'),
      resave: false,
      saveUninitialized: false,
      store: MongoStore.create({
        client: mongoose.connection.getClient(),
        dbName: mongoose.connection.name,
        collectionName: 'sessions',
        ttl: THIRTY_DAYS / 1000,
        touchAfter: 24 * 60 * 60, // refresh a login's expiry at most once a day, not a write per request
      }),
      // Secure cookies need HTTPS. COOKIE_SECURE=false lets you try a production build on http://localhost.
      cookie: { httpOnly: true, secure: production && process.env.COOKIE_SECURE !== 'false', sameSite: 'lax', maxAge: THIRTY_DAYS },
    }),
  );

  // JSON API. Every change needs the CSRF token; organizer routes need a login.
  app.use('/api', csrfProtect);
  app.use('/api/auth', authRoutes({ loginLimit }));
  app.use('/api/public', publicApiRoutes());
  app.use('/api', tripRoutes(), memberRoutes(), costRoutes(), paymentRoutes());
  app.use('/api', (_req, _res, next) => next(notFound()));

  app.use((_req, res) => res.status(404).sendFile(path.join(publicDir, '404.html')));

  app.use(errorHandler);
  return app;
}
