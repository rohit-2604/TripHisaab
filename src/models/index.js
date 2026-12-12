import mongoose from 'mongoose';
import { User } from './User.js';
import { Trip } from './Trip.js';
import { Member } from './Member.js';
import { Cost } from './Cost.js';
import { Payment } from './Payment.js';
import { ActivityLog } from './ActivityLog.js';

export { User, Trip, Member, Cost, Payment, ActivityLog };

/** Build or update every index (unique email, unique share token, unique name per trip...). */
export async function syncAllIndexes() {
  for (const model of [User, Trip, Member, Cost, Payment, ActivityLog]) await model.syncIndexes();
}

/** True when connected to a replica set (Atlas is one), which transactions need. */
export async function supportsTransactions() {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  return Boolean(hello.setName);
}

async function deleteTripParts(tripId, session = null) {
  // Children first, trip last: if this stops halfway, running it again finishes the job.
  await Payment.deleteMany({ tripId }, { session });
  await Cost.deleteMany({ tripId }, { session });
  await Member.deleteMany({ tripId }, { session });
  await ActivityLog.deleteMany({ tripId }, { session });
  await Trip.deleteOne({ _id: tripId }, { session });
}

/**
 * Delete a trip and everything in it. All or nothing on a replica set (Atlas);
 * on a standalone local server, children first and then the trip.
 */
export async function deleteTripCascade(tripId) {
  if (!(await supportsTransactions())) return deleteTripParts(tripId);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => deleteTripParts(tripId, session));
  } finally {
    await session.endSession();
  }
}
