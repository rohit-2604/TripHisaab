import mongoose from 'mongoose';
import { Trip, Member, Cost, Payment, ActivityLog } from '../models/index.js';
import { computeTrip } from '../money/engine.js';
import { notFound } from '../lib/http.js';
import { todayInIndia, toDay } from '../lib/dates.js';
import { notifyTrip } from '../live.js';

/** The organizer's own trip, or 404. Every organizer query goes through here. */
export async function ownedTrip(req, tripId) {
  if (!mongoose.isValidObjectId(tripId)) throw notFound();
  const trip = await Trip.findOne({ _id: tripId, ownerId: req.session.userId });
  if (!trip) throw notFound();
  return trip;
}

/** A member, cost or payment that belongs to one of the organizer's trips, or 404. */
export async function ownedDoc(Model, req, id) {
  if (!mongoose.isValidObjectId(id)) throw notFound();
  const doc = await Model.findById(id);
  if (!doc) throw notFound();
  const trip = await ownedTrip(req, doc.tripId);
  return { doc, trip };
}

/** Everything the engine needs for one trip, as plain objects. */
export async function loadTripData(tripId) {
  const [members, costs, payments] = await Promise.all([
    Member.find({ tripId }).sort({ sortOrder: 1 }).lean(),
    Cost.find({ tripId }).sort({ createdAt: 1, _id: 1 }).lean(),
    Payment.find({ tripId }).sort({ paidOn: 1, createdAt: 1 }).lean(),
  ]);
  return { members, costs, payments };
}

/** The latest activity lines for a trip (newest first). */
export const recentActivity = (tripId) => ActivityLog.find({ tripId }).sort({ createdAt: -1 }).limit(100).lean();

const str = (v) => (v == null ? null : String(v));

/** Database documents -> engine input. */
export function engineInput({ members, costs, payments }) {
  return {
    members: members.map((m) => ({ id: str(m._id), name: m.name, sortOrder: m.sortOrder, active: m.active })),
    costs: costs.map((c) => ({
      id: str(c._id),
      title: c.title,
      category: c.category,
      vendor: c.vendor,
      totalPaise: c.totalPaise,
      dueDate: toDay(c.dueDate),
      splitType: c.splitType,
      plannedPayerId: str(c.plannedPayerId),
      shares: (c.shares ?? []).map((s) => ({ memberId: str(s.memberId), weight: s.weight, exactPaise: s.exactPaise })),
    })),
    payments: payments.map((p) => ({
      id: str(p._id),
      payerId: str(p.payerId),
      costId: str(p.costId),
      payeeId: str(p.payeeId),
      amountPaise: p.amountPaise,
    })),
  };
}

export const compute = (data) => computeTrip(engineInput(data), { today: todayInIndia() });

/** Status shown to people: worked out from dates and money, never stored (except archived). */
export function tripStatus(trip, result, today = todayInIndia()) {
  if (trip.status === 'archived') return 'archived';
  if (result.settled) return 'settled';
  const start = toDay(trip.startDate);
  const end = toDay(trip.endDate);
  if (end && today > end) return 'settling';
  if (start && today >= start) return 'on_trip';
  if (start && today < start) return 'planning';
  return result.mode === 'final' && result.transfers.length > 0 ? 'settling' : 'planning';
}

export async function logActivity(tripId, action, detail) {
  await ActivityLog.create({ tripId, action, detail: detail?.slice(0, 300) });
  // Every change to a trip is logged here, so this is where people watching the link hear about it.
  notifyTrip(tripId).catch(() => {});
}

/** Time of the last change to a trip, for "Updated 2 min ago". */
export async function lastUpdated(trip) {
  const last = await ActivityLog.findOne({ tripId: trip._id }).sort({ createdAt: -1 }).select('createdAt').lean();
  return last?.createdAt ?? trip.createdAt;
}

export const shareUrlFor = (req, trip) => `${process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`}/t/${trip.shareToken}`;

export const tripJson = (trip) => ({
  id: String(trip._id),
  name: trip.name,
  place: trip.place ?? '',
  startDate: toDay(trip.startDate),
  endDate: toDay(trip.endDate),
  archived: trip.status === 'archived',
});

/** Re-run the engine with a change applied, before saving it. Throws MoneyError with screen text. */
export function checkWithChange(data, { costs, payments }) {
  return compute({ members: data.members, costs: costs ?? data.costs, payments: payments ?? data.payments });
}

