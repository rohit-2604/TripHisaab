import { Router } from 'express';
import { z } from 'zod';
import { Trip, Member, Cost, Payment, deleteTripCascade } from '../models/index.js';
import { newShareToken } from '../models/Trip.js';
import { parse, notFound } from '../lib/http.js';
import { dateField, optionalText, requiredText } from '../lib/schemas.js';
import { requireLogin } from '../middleware/auth.js';
import mongoose from 'mongoose';
import { ownedTrip, loadTripData, recentActivity, compute, tripStatus, tripJson, logActivity } from '../services/tripData.js';
import { organizerSummary } from '../services/summary.js';
import { t } from '../strings/index.js';
import { notifyTrip } from '../live.js';

const createSchema = z
  .object({ name: requiredText(100, 'errors.nameRequired'), place: optionalText(100), startDate: dateField, endDate: dateField })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, { message: t('errors.endBeforeStart'), path: ['endDate'] });

const patchSchema = z.object({
  name: requiredText(100, 'errors.nameRequired').optional(),
  place: z.string().trim().max(100, t('errors.tooLong')).optional(),
  startDate: dateField,
  endDate: dateField,
  archived: z.boolean().optional(),
});

const groupBy = (list, key) => {
  const map = new Map();
  for (const item of list) {
    const k = String(item[key]);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
};

export function tripRoutes() {
  const router = Router();
  router.use(requireLogin);

  // My trips, each with total cost, due to vendors and status.
  router.get('/trips', async (req, res) => {
    const filter = { ownerId: req.session.userId };
    if (req.query.archived !== '1') filter.status = { $ne: 'archived' };
    const trips = await Trip.find(filter).sort({ startDate: -1, createdAt: -1 }).lean();
    const ids = trips.map((tr) => tr._id);
    const [members, costs, payments] = await Promise.all([
      Member.find({ tripId: { $in: ids } }).sort({ sortOrder: 1 }).lean(),
      Cost.find({ tripId: { $in: ids } }).sort({ createdAt: 1, _id: 1 }).lean(),
      Payment.find({ tripId: { $in: ids } }).lean(),
    ]);
    const [m, c, p] = [groupBy(members, 'tripId'), groupBy(costs, 'tripId'), groupBy(payments, 'tripId')];
    res.json({
      trips: trips.map((trip) => {
        const id = String(trip._id);
        const result = compute({ members: m.get(id) ?? [], costs: c.get(id) ?? [], payments: p.get(id) ?? [] });
        return {
          ...tripJson(trip),
          status: tripStatus(trip, result),
          peopleCount: (m.get(id) ?? []).filter((x) => x.active).length,
          totalPaise: result.totals.costPaise,
          duePaise: result.totals.duePaise,
        };
      }),
    });
  });

  router.post('/trips', async (req, res) => {
    const body = parse(createSchema, req.body);
    const trip = await Trip.create({ ...body, ownerId: req.session.userId });
    await logActivity(trip._id, 'trip.created', t('activity.tripCreated'));
    res.status(201).json({ trip: tripJson(trip) });
  });

  router.get('/trips/:id/summary', async (req, res) => {
    // Owner check, trip data and activity in one go; the data is only used if the owner check passes.
    const id = req.params.id;
    if (!mongoose.isValidObjectId(id)) throw notFound();
    const [trip, data, activity] = await Promise.all([ownedTrip(req, id), loadTripData(id), recentActivity(id)]);
    res.json(await organizerSummary(req, trip, data, activity));
  });

  router.patch('/trips/:id', async (req, res) => {
    const trip = await ownedTrip(req, req.params.id);
    const body = parse(patchSchema, req.body);
    const { archived, ...fields } = body;
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) trip.set(k, v === '' ? undefined : v);
    let action = 'trip.edited';
    if (archived !== undefined && archived !== (trip.status === 'archived')) {
      trip.status = archived ? 'archived' : 'planning';
      action = archived ? 'trip.archived' : 'trip.unarchived';
    }
    await trip.save();
    const key = { 'trip.edited': 'tripEdited', 'trip.archived': 'tripArchived', 'trip.unarchived': 'tripUnarchived' }[action];
    await logActivity(trip._id, action, t(`activity.${key}`));
    res.json({ trip: tripJson(trip) });
  });

  router.delete('/trips/:id', async (req, res) => {
    const trip = await ownedTrip(req, req.params.id);
    await deleteTripCascade(trip._id);
    notifyTrip(trip._id).catch(() => {}); // anyone watching the link: it's gone
    res.json({ ok: true });
  });

  // New random token: the old link stops working straight away.
  router.post('/trips/:id/share-link', async (req, res) => {
    const trip = await ownedTrip(req, req.params.id);
    trip.shareToken = newShareToken();
    await trip.save();
    await logActivity(trip._id, 'link.replaced', t('activity.linkReplaced'));
    res.json({ ok: true });
  });

  return router;
}
