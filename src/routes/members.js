import { Router } from 'express';
import { z } from 'zod';
import { Member, Cost, Payment } from '../models/index.js';
import { parse, HttpError } from '../lib/http.js';
import { requiredText } from '../lib/schemas.js';
import { requireLogin } from '../middleware/auth.js';
import { ownedTrip, ownedDoc, logActivity } from '../services/tripData.js';
import { t } from '../strings/index.js';

// '' clears an optional field.
const phone = z.string().trim().max(20).regex(/^(\+?[0-9 -]{6,20})?$/, t('errors.badPhone'));
const upiId = z.string().trim().max(100).regex(/^([\w.-]{2,}@[a-zA-Z][\w.-]*)?$/, t('errors.badUpi'));

const createSchema = z.object({ name: requiredText(60, 'errors.nameRequired'), phone: phone.optional(), upiId: upiId.optional() });
const patchSchema = z.object({
  name: requiredText(60, 'errors.nameRequired').optional(),
  phone: phone.optional(),
  upiId: upiId.optional(),
  active: z.boolean().optional(),
});

const memberJson = (m) => ({ id: String(m._id), name: m.name, phone: m.phone ?? '', upiId: m.upiId ?? '', active: m.active, sortOrder: m.sortOrder });

function apply(member, body) {
  for (const key of ['name', 'phone', 'upiId', 'active']) {
    if (body[key] === undefined) continue;
    member.set(key, body[key] === '' ? undefined : body[key]);
  }
}

export function memberRoutes() {
  const router = Router();
  router.use(requireLogin);

  router.post('/trips/:id/members', async (req, res) => {
    const trip = await ownedTrip(req, req.params.id);
    const body = parse(createSchema, req.body);
    const member = new Member({ tripId: trip._id, sortOrder: await Member.nextSortOrder(trip._id) });
    apply(member, body);
    await member.save();
    await logActivity(trip._id, 'member.added', t('activity.memberAdded', { name: member.name }));
    res.status(201).json({ member: memberJson(member) });
  });

  router.patch('/members/:id', async (req, res) => {
    const { doc: member, trip } = await ownedDoc(Member, req, req.params.id);
    const body = parse(patchSchema, req.body);
    const wasActive = member.active;
    apply(member, body);
    await member.save();
    let key = 'memberEdited';
    if (body.active !== undefined && body.active !== wasActive) key = body.active ? 'memberActive' : 'memberInactive';
    await logActivity(trip._id, 'member.edited', t(`activity.${key}`, { name: member.name }));
    res.json({ member: memberJson(member) });
  });

  // Only people with no costs or payments can be deleted; others are marked inactive.
  router.delete('/members/:id', async (req, res) => {
    const { doc: member, trip } = await ownedDoc(Member, req, req.params.id);
    const used = await Promise.all([
      Cost.exists({ tripId: trip._id, $or: [{ 'shares.memberId': member._id }, { plannedPayerId: member._id }] }),
      Payment.exists({ tripId: trip._id, $or: [{ payerId: member._id }, { payeeId: member._id }] }),
    ]);
    if (used.some(Boolean)) throw new HttpError(409, t('people.cantDelete', { name: member.name }));
    await member.deleteOne();
    await logActivity(trip._id, 'member.deleted', t('activity.memberDeleted', { name: member.name }));
    res.json({ ok: true });
  });

  return router;
}
