import { buildCard, personPlan, planMessage, transferReasons, whatsappLink } from '../money/card.js';
import { toDay } from '../lib/dates.js';
import { compute, tripStatus, tripJson, shareUrlFor, lastUpdated, recentActivity } from './tripData.js';
import { socketsOn } from '../live.js';

/** Everything the organizer dashboard needs, worked out by the engine. */
export async function organizerSummary(req, trip, data, activity = null) {
  const result = compute(data);
  const shareUrl = shareUrlFor(req, trip);
  const members = data.members.map((m) => ({
    id: String(m._id),
    name: m.name,
    phone: m.phone ?? '',
    upiId: m.upiId ?? '',
    active: m.active,
    sortOrder: m.sortOrder,
  }));
  const people = new Map(result.people.map((p) => [p.memberId, p]));
  const costs = result.costs.map((c) => {
    const raw = data.costs.find((x) => String(x._id) === c.costId);
    return {
      ...c,
      id: c.costId,
      splitType: raw.splitType,
      inputShares: raw.shares.map((s) => ({ memberId: String(s.memberId), weight: s.weight, exactPaise: s.exactPaise })),
    };
  });
  const payments = data.payments.map((p) => ({
    id: String(p._id),
    payerId: String(p.payerId),
    costId: p.costId ? String(p.costId) : null,
    payeeId: p.payeeId ? String(p.payeeId) : null,
    amountPaise: p.amountPaise,
    paidOn: toDay(p.paidOn),
    method: p.method,
    note: p.note ?? '',
  }));
  activity ??= await recentActivity(trip._id);
  const message = planMessage({ tripName: trip.name, result, members, shareUrl });

  return {
    trip: { ...tripJson(trip), status: tripStatus(trip, result), shareUrl },
    mode: result.mode,
    settled: result.settled,
    totals: result.totals,
    members: members.map((m) => {
      const p = people.get(m.id);
      return { ...m, ...strip(p), plan: p ? personPlan(result, p) : null };
    }),
    costs,
    payments,
    dues: result.dues,
    transfers: result.transfers.map((tr) => ({ ...tr, reasons: transferReasons(result, data.payments, members, tr) })),
    whatsapp: { text: message, link: whatsappLink(message) },
    activity: activity.map((a) => ({ action: a.action, detail: a.detail, at: a.createdAt })),
    updatedAt: activity[0]?.createdAt ?? trip.createdAt,
  };
}

const strip = (p) => (p ? { sharePaise: p.sharePaise, towardBookingsPaise: p.towardBookingsPaise, towardBookings: p.towardBookings, paidPaise: p.paidPaise, cardPaise: p.cardPaise, actualPaise: p.actualPaise, plannedDues: p.plannedDues } : {});

/**
 * The whole trip for the shared link: the same as the owner sees, but view only.
 * No phone numbers or UPI IDs, and no WhatsApp message. isOwner lets the owner jump to the editable page.
 */
export async function publicSummary(req, trip, data, activity = null) {
  const full = await organizerSummary(req, trip, data, activity);
  const { whatsapp: _w, ...rest } = full;
  return {
    ...rest,
    viewOnly: true,
    liveSocket: socketsOn(),
    isOwner: Boolean(req.session?.userId) && String(req.session.userId) === String(trip.ownerId),
    members: full.members.map(({ phone: _p, upiId: _u, ...m }) => m),
  };
}

/** People who should appear on the trip link: active, or with money in the trip. */
export function visiblePeople(result) {
  return result.people.filter((p) => p.active || p.sharePaise || p.paidPaise || p.sentPaise || p.receivedPaise || p.plannedDues.length);
}

/** One member's card for the public trip link. */
export async function publicCard(req, trip, data, memberId) {
  const result = compute(data);
  const card = buildCard({
    tripName: trip.name,
    result,
    members: data.members,
    payments: data.payments,
    memberId,
    shareUrl: shareUrlFor(req, trip),
  });
  if (!card) return null;
  return { trip: publicTrip(trip), card, updatedAt: await lastUpdated(trip), liveSocket: socketsOn() };
}

export const publicTrip = (trip) => ({ name: trip.name, place: trip.place ?? '', startDate: toDay(trip.startDate), endDate: toDay(trip.endDate) });
