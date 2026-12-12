import { Router } from 'express';
import { z } from 'zod';
import { Payment, Cost, Member } from '../models/index.js';
import { PAYMENT_METHODS } from '../models/Payment.js';
import { parse } from '../lib/http.js';
import { objectId, dateField, paiseField, optionalText } from '../lib/schemas.js';
import { requireLogin } from '../middleware/auth.js';
import { ownedTrip, ownedDoc, loadTripData, checkWithChange, logActivity } from '../services/tripData.js';
import { formatRupees } from '../money/format.js';
import { logPayment } from './costs.js';
import { t } from '../strings/index.js';

// Toward a cost (costId) or from one person to another (payeeId, e.g. "Mark paid").
const paymentSchema = z
  .object({
    payerId: objectId,
    costId: objectId.nullable().optional(),
    payeeId: objectId.nullable().optional(),
    amountPaise: paiseField,
    paidOn: dateField,
    method: z.enum(PAYMENT_METHODS).default('upi'),
    note: optionalText(200),
  })
  .refine((p) => Boolean(p.costId) !== Boolean(p.payeeId), { message: t('errors.paymentTarget'), path: ['costId'] })
  .refine((p) => p.payerId !== p.payeeId, { message: t('errors.payingSelf'), path: ['payeeId'] });

export function paymentRoutes() {
  const router = Router();
  router.use(requireLogin);

  router.post('/trips/:id/payments', async (req, res) => {
    const trip = await ownedTrip(req, req.params.id);
    const body = parse(paymentSchema, req.body);
    const payment = new Payment({
      tripId: trip._id,
      payerId: body.payerId,
      costId: body.costId ?? null,
      payeeId: body.payeeId ?? null,
      amountPaise: body.amountPaise,
      paidOn: body.paidOn ?? new Date(),
      method: body.method,
      note: body.note,
    });
    await payment.validate();

    const data = await loadTripData(trip._id);
    // The engine rejects unknown people or costs, and "Payments are ₹X more than this cost".
    checkWithChange(data, { payments: [...data.payments, payment.toObject()] });

    await payment.save();
    const cost = payment.costId ? data.costs.find((c) => c._id.equals(payment.costId)) : null;
    await logPayment(trip._id, payment, data.members, cost?.title);
    res.status(201).json({ payment: { id: String(payment._id) } });
  });

  // Fix a payment that was entered wrong: who paid, what for, how much, when.
  router.patch('/payments/:id', async (req, res) => {
    const { doc: payment, trip } = await ownedDoc(Payment, req, req.params.id);
    const body = parse(paymentSchema, req.body);
    const data = await loadTripData(trip._id);
    const describe = (p) => {
      const name = (id) => data.members.find((m) => m._id.equals(id))?.name;
      const amount = formatRupees(p.amountPaise);
      const cost = p.costId ? data.costs.find((c) => c._id.equals(p.costId)) : null;
      return cost
        ? t('activity.paymentToward', { payer: name(p.payerId), amount, cost: cost.title })
        : t('activity.paymentPerson', { payer: name(p.payerId), payee: name(p.payeeId), amount });
    };
    const before = describe(payment);

    payment.set({
      payerId: body.payerId,
      costId: body.costId ?? null,
      payeeId: body.payeeId ?? null,
      amountPaise: body.amountPaise,
      paidOn: body.paidOn ?? payment.paidOn,
      method: body.method,
      note: body.note,
    });
    await payment.validate();
    // Same checks as adding: known people and costs, and no cost paid more than its total.
    checkWithChange(data, { payments: data.payments.map((p) => (p._id.equals(payment._id) ? payment.toObject() : p)) });
    await payment.save();
    const after = describe(payment);
    // Saving with nothing changed adds no line to the history.
    if (after !== before) await logActivity(trip._id, 'payment.edited', t('activity.paymentEdited', { before, after }));
    res.json({ payment: { id: String(payment._id) } });
  });

  // Deleting a payment updates every number straight away (nothing derived is stored).
  router.delete('/payments/:id', async (req, res) => {
    const { doc: payment, trip } = await ownedDoc(Payment, req, req.params.id);
    const [payer, payee, cost] = await Promise.all([
      Member.findById(payment.payerId).lean(),
      payment.payeeId ? Member.findById(payment.payeeId).lean() : null,
      payment.costId ? Cost.findById(payment.costId).lean() : null,
    ]);
    await payment.deleteOne();
    const amount = formatRupees(payment.amountPaise);
    const detail = cost
      ? t('activity.paymentToward', { payer: payer?.name, amount, cost: cost.title })
      : t('activity.paymentPerson', { payer: payer?.name, payee: payee?.name, amount });
    await logActivity(trip._id, 'payment.deleted', t('activity.paymentDeleted', { detail }));
    res.json({ ok: true });
  });

  return router;
}
