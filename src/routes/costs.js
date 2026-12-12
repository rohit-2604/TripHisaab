import { Router } from 'express';
import { z } from 'zod';
import { Cost, Payment } from '../models/index.js';
import { COST_CATEGORIES, SPLIT_TYPES } from '../models/Cost.js';
import { parse } from '../lib/http.js';
import { objectId, dateField, paiseField, optionalText, requiredText } from '../lib/schemas.js';
import { requireLogin } from '../middleware/auth.js';
import { ownedTrip, ownedDoc, loadTripData, checkWithChange, logActivity } from '../services/tripData.js';
import { formatRupees } from '../money/format.js';
import { t } from '../strings/index.js';

const costSchema = z.object({
  title: requiredText(100, 'errors.titleRequired'),
  category: z.enum(COST_CATEGORIES).default('other'),
  totalPaise: paiseField,
  vendor: optionalText(100),
  dueDate: dateField,
  splitType: z.enum(SPLIT_TYPES).default('equal'),
  shares: z
    .array(
      z.object({
        memberId: objectId,
        weight: z.number().int(t('errors.badWeight')).positive(t('errors.badWeight')).max(1000).optional(),
        exactPaise: z.number().int(t('errors.badAmount')).min(0, t('errors.badAmount')).optional(),
      }),
    )
    .min(1, t('errors.noPeopleInCost'))
    .max(200),
  plannedPayerId: objectId.nullable().optional(),
  // "Paid now": an advance (or the full amount) recorded in the same form.
  paidNow: z.object({ payerId: objectId, amountPaise: paiseField }).nullable().optional(),
});

function toCostFields(body) {
  return {
    title: body.title,
    category: body.category,
    totalPaise: body.totalPaise,
    vendor: body.vendor,
    dueDate: body.dueDate ?? null,
    splitType: body.splitType,
    plannedPayerId: body.plannedPayerId ?? null,
    shares: body.shares.map((s) => ({
      memberId: s.memberId,
      weight: body.splitType === 'shares' ? (s.weight ?? 1) : 1,
      exactPaise: body.splitType === 'exact' ? s.exactPaise : undefined,
    })),
  };
}

const amountText = (paise) => formatRupees(paise);

export function costRoutes() {
  const router = Router();
  router.use(requireLogin);

  router.post('/trips/:id/costs', async (req, res) => {
    const trip = await ownedTrip(req, req.params.id);
    const body = parse(costSchema, req.body);
    const cost = new Cost({ ...toCostFields(body), tripId: trip._id });
    await cost.validate();
    const payment = body.paidNow
      ? new Payment({ tripId: trip._id, payerId: body.paidNow.payerId, costId: cost._id, amountPaise: body.paidNow.amountPaise, method: 'upi' })
      : null;

    // Run the whole trip through the engine first: unknown people, overpayment and sums are checked there.
    const data = await loadTripData(trip._id);
    checkWithChange(data, {
      costs: [...data.costs, cost.toObject()],
      payments: payment ? [...data.payments, payment.toObject()] : data.payments,
    });

    await cost.save();
    if (payment) {
      try {
        await payment.save();
      } catch (err) {
        await cost.deleteOne();
        throw err;
      }
    }
    await logActivity(trip._id, 'cost.added', t('activity.costAdded', { title: cost.title, amount: amountText(cost.totalPaise) }));
    if (payment) await logPayment(trip._id, payment, data.members, cost.title);
    res.status(201).json({ cost: { id: String(cost._id) } });
  });

  router.get('/costs/:id', async (req, res) => {
    const { doc: cost } = await ownedDoc(Cost, req, req.params.id);
    res.json({ cost: cost.toObject() });
  });

  // The form sends the whole cost again.
  router.patch('/costs/:id', async (req, res) => {
    const { doc: cost, trip } = await ownedDoc(Cost, req, req.params.id);
    const body = parse(costSchema, req.body);
    cost.set(toCostFields(body));
    await cost.validate();
    const payment = body.paidNow
      ? new Payment({ tripId: trip._id, payerId: body.paidNow.payerId, costId: cost._id, amountPaise: body.paidNow.amountPaise, method: 'upi' })
      : null;

    const data = await loadTripData(trip._id);
    checkWithChange(data, {
      costs: data.costs.map((c) => (c._id.equals(cost._id) ? cost.toObject() : c)),
      payments: payment ? [...data.payments, payment.toObject()] : data.payments,
    });

    await cost.save();
    if (payment) await payment.save();
    await logActivity(trip._id, 'cost.edited', t('activity.costEdited', { title: cost.title, amount: amountText(cost.totalPaise) }));
    if (payment) await logPayment(trip._id, payment, data.members, cost.title);
    res.json({ cost: { id: String(cost._id) } });
  });

  // Deleting a cost also deletes the payments toward it.
  router.delete('/costs/:id', async (req, res) => {
    const { doc: cost, trip } = await ownedDoc(Cost, req, req.params.id);
    await Payment.deleteMany({ costId: cost._id });
    await cost.deleteOne();
    await logActivity(trip._id, 'cost.deleted', t('activity.costDeleted', { title: cost.title, amount: amountText(cost.totalPaise) }));
    res.json({ ok: true });
  });

  return router;
}

export async function logPayment(tripId, payment, members, costTitle) {
  const name = (id) => members.find((m) => m._id.equals(id))?.name ?? '?';
  const amount = formatRupees(payment.amountPaise);
  const detail = payment.costId
    ? t('activity.paymentToward', { payer: name(payment.payerId), amount, cost: costTitle })
    : t('activity.paymentPerson', { payer: name(payment.payerId), payee: name(payment.payeeId), amount });
  await logActivity(tripId, 'payment.added', detail);
  return detail;
}

