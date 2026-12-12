// Runs against the local MongoDB in MONGODB_TEST_DB, wiped before the tests.
import '../config.js';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../db/connect.js';
import { User, Trip, Member, Cost, Payment, ActivityLog, syncAllIndexes, deleteTripCascade } from './index.js';

const id = () => new mongoose.Types.ObjectId();
const errorsOf = async (doc) => {
  try {
    await doc.validate();
    return {};
  } catch (err) {
    return Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
  }
};

beforeAll(async () => {
  await connectDb({ dbName: process.env.MONGODB_TEST_DB || 'triphisaab_test' });
  await mongoose.connection.dropDatabase();
  await syncAllIndexes();
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDb();
});

describe('money fields', () => {
  it('only accept whole paise above zero', async () => {
    const base = { tripId: id(), title: 'Cab', shares: [{ memberId: id() }] };
    expect(await errorsOf(new Cost({ ...base, totalPaise: 0 }))).toHaveProperty('totalPaise');
    expect(await errorsOf(new Cost({ ...base, totalPaise: 10.5 }))).toHaveProperty('totalPaise');
    expect(await errorsOf(new Cost({ ...base, totalPaise: 1000 }))).toEqual({});
  });
});

describe('costs', () => {
  it('reject exact amounts that do not add up, with the engine message', async () => {
    const cost = new Cost({
      tripId: id(),
      title: 'Homestay',
      totalPaise: 950000,
      splitType: 'exact',
      shares: [
        { memberId: id(), exactPaise: 300000 },
        { memberId: id(), exactPaise: 300000 },
        { memberId: id(), exactPaise: 300000 },
      ],
    });
    expect((await errorsOf(cost)).shares).toBe('₹500 not assigned');
  });

  it('need at least one person', async () => {
    expect((await errorsOf(new Cost({ tripId: id(), title: 'X', totalPaise: 100 }))).shares).toBe(
      'Choose at least one person for this cost',
    );
  });
});

describe('payments', () => {
  const base = () => ({ tripId: id(), payerId: id(), amountPaise: 100 });
  it('go toward a cost or a person, never both or neither', async () => {
    expect(await errorsOf(new Payment(base()))).toHaveProperty('costId');
    expect(await errorsOf(new Payment({ ...base(), costId: id(), payeeId: id() }))).toHaveProperty('costId');
    expect(await errorsOf(new Payment({ ...base(), costId: id() }))).toEqual({});
  });
  it("can't be to yourself", async () => {
    const p = base();
    expect(await errorsOf(new Payment({ ...p, payeeId: p.payerId }))).toHaveProperty('payeeId');
  });
});

describe('unique rules', () => {
  it('emails are unique, ignoring case', async () => {
    await User.create({ name: 'Rohit', email: 'Organizer@Example.com', passwordHash: 'x' });
    await expect(User.create({ name: 'R', email: 'organizer@example.com', passwordHash: 'x' })).rejects.toThrow(/duplicate key/);
  });

  it('names are unique within a trip, ignoring case, but can repeat across trips', async () => {
    const [t1, t2] = [id(), id()];
    await Member.create({ tripId: t1, name: 'Aman', sortOrder: 0 });
    await expect(Member.create({ tripId: t1, name: 'aman', sortOrder: 1 })).rejects.toThrow(/duplicate key/);
    await expect(Member.create({ tripId: t2, name: 'Aman', sortOrder: 0 })).resolves.toBeTruthy();
    expect(await Member.nextSortOrder(t1)).toBe(1);
  });

  it('trips get a random 128-bit share token', async () => {
    const trip = await Trip.create({ ownerId: id(), name: 'Darjeeling' });
    expect(Buffer.from(trip.shareToken, 'base64url')).toHaveLength(16);
    expect(trip.status).toBe('planning');
  });
});

describe('deleting a trip', () => {
  it('deletes its people, costs, payments and log', async () => {
    const trip = await Trip.create({ ownerId: id(), name: 'Goa' });
    const other = await Trip.create({ ownerId: id(), name: 'Other' });
    const aman = await Member.create({ tripId: trip._id, name: 'Aman', sortOrder: 0 });
    const keep = await Member.create({ tripId: other._id, name: 'Keep', sortOrder: 0 });
    const cost = await Cost.create({ tripId: trip._id, title: 'Cab', totalPaise: 1000, shares: [{ memberId: aman._id }] });
    await Payment.create({ tripId: trip._id, payerId: aman._id, costId: cost._id, amountPaise: 1000 });
    await ActivityLog.create({ tripId: trip._id, action: 'cost.added', detail: 'Added Cab ₹10' });

    await deleteTripCascade(trip._id);

    for (const model of [Member, Cost, Payment, ActivityLog]) expect(await model.countDocuments({ tripId: trip._id })).toBe(0);
    expect(await Trip.exists({ _id: trip._id })).toBeNull();
    expect(await Member.exists({ _id: keep._id })).toBeTruthy();
  });
});
