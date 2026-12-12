import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { User } from '../models/index.js';
import { HttpError, parse } from '../lib/http.js';
import { requiredText } from '../lib/schemas.js';
import { csrfTokenFor } from '../middleware/csrf.js';
import { t } from '../strings/index.js';

const ROUNDS = Number(process.env.BCRYPT_ROUNDS) || 12;
// Compared against when the email doesn't exist, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', ROUNDS);

const signupSchema = z.object({
  name: requiredText(80, 'errors.nameRequired'),
  email: z.string().trim().toLowerCase().max(254, t('errors.tooLong')).email(t('errors.badEmail')),
  password: z.string().min(8, t('errors.passwordShort')).max(200, t('errors.tooLong')),
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase().max(254), password: z.string().max(200) });

const userJson = (u) => ({ id: String(u._id), name: u.name, email: u.email });

/** New session id on login, so a session id set before login can't be reused. */
const startSession = (req, user) =>
  new Promise((resolve, reject) =>
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = String(user._id);
      resolve();
    }),
  );

export function authRoutes({ loginLimit = 5 } = {}) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: loginLimit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: t('auth.tooManyAttempts') }),
  });

  router.get('/me', async (req, res) => {
    const user = req.session.userId ? await User.findById(req.session.userId).lean() : null;
    res.json({ user: user ? userJson(user) : null, csrfToken: csrfTokenFor(req) });
  });

  router.post('/signup', limiter, async (req, res) => {
    const body = parse(signupSchema, req.body);
    if (await User.exists({ email: body.email })) throw new HttpError(409, t('auth.emailTaken'));
    const user = await User.create({ name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, ROUNDS) });
    await startSession(req, user);
    res.status(201).json({ user: userJson(user), csrfToken: csrfTokenFor(req) });
  });

  router.post('/login', limiter, async (req, res) => {
    const body = loginSchema.safeParse(req.body ?? {});
    const user = body.success ? await User.findOne({ email: body.data.email }) : null;
    const ok = await bcrypt.compare(body.success ? body.data.password : '', user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, t('auth.wrongLogin'));
    // A password saved with fewer rounds (an account copied from local development) is
    // re-saved at full strength now that we have the password.
    if (bcrypt.getRounds(user.passwordHash) < ROUNDS) {
      user.passwordHash = await bcrypt.hash(body.data.password, ROUNDS);
      await user.save();
    }
    await startSession(req, user);
    res.json({ user: userJson(user), csrfToken: csrfTokenFor(req) });
  });

  router.post('/logout', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie('th.sid');
      res.json({ ok: true });
    });
  });

  return router;
}
