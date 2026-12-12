// Read-only trip link: /t/:token. Anyone with it can see the whole trip, nobody can change
// anything through it (only the trip's owner, logged in, can). No phone numbers; UPI IDs only
// inside the Pay and Copy buttons of a person's own card.
import { Router } from 'express';
import path from 'node:path';
import mongoose from 'mongoose';
import { Trip } from '../models/index.js';
import { notFound } from '../lib/http.js';
import { loadTripData, compute, lastUpdated, recentActivity } from '../services/tripData.js';
import { publicCard, publicTrip, publicSummary, visiblePeople } from '../services/summary.js';

const TOKEN = /^[A-Za-z0-9_-]{22}$/;

async function tripByToken(token) {
  if (!TOKEN.test(token)) throw notFound();
  const trip = await Trip.findOne({ shareToken: token });
  if (!trip) throw notFound();
  return trip;
}

function noIndex(_req, res, next) {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.set('Cache-Control', 'no-store');
  next();
}

export function publicApiRoutes() {
  const router = Router();
  router.use(noIndex);

  router.get('/:token', async (req, res) => {
    const trip = await tripByToken(req.params.token);
    const result = compute(await loadTripData(trip._id));
    res.json({
      trip: publicTrip(trip),
      people: visiblePeople(result).map((p) => ({ id: p.memberId, name: p.name })),
      updatedAt: await lastUpdated(trip),
    });
  });

  // When the trip last changed: where WebSockets aren't available (Vercel), share-link pages
  // check this every few seconds and redraw when it moves.
  router.get('/:token/version', async (req, res) => {
    const trip = await tripByToken(req.params.token);
    res.json({ updatedAt: await lastUpdated(trip) });
  });

  // The whole trip, view only.
  router.get('/:token/summary', async (req, res) => {
    const trip = await tripByToken(req.params.token);
    const [data, activity] = await Promise.all([loadTripData(trip._id), recentActivity(trip._id)]);
    res.json(await publicSummary(req, trip, data, activity));
  });

  router.get('/:token/:memberId', async (req, res) => {
    const trip = await tripByToken(req.params.token);
    if (!mongoose.isValidObjectId(req.params.memberId)) throw notFound();
    const body = await publicCard(req, trip, await loadTripData(trip._id), req.params.memberId);
    if (!body) throw notFound();
    res.json(body);
  });

  return router;
}

/** /t/:token is the trip pages in view-only mode; /t/:token/:memberId is one person's card. */
export function publicPageRoutes(publicDir) {
  const router = Router();
  const tripPage = path.join(publicDir, 'trip.html');
  const cardPage = path.join(publicDir, 'member.html');
  router.get('/t/:token', noIndex, (_req, res) => res.sendFile(tripPage));
  router.get(['/t/:token/:memberId', '/t/:token/:memberId/breakdown'], noIndex, (_req, res) => res.sendFile(cardPage));
  return router;
}
