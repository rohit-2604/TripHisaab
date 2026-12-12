// Copies real accounts and their trips from the local database (.env) to production (.env.production).
//
//   npm run db:migrate:prod                 preview: what would be added, updated or removed
//   npm run db:migrate:prod -- --yes        do it
//
// Options:
//   --email you@example.org   copy only this account (default: every account except @example.com test accounts)
//   --include-test            also copy @example.com test accounts
//
// Safe to run again: records keep their ids, so a second run only adds what is new and updates what
// changed. Inside the copied trips, production is made to match local exactly (a person, booking,
// payment or log line deleted locally is deleted there too). Nothing outside those trips is touched,
// and login sessions are never copied. If production already has the same email under a different
// account, nothing is written.
import dns from 'node:dns';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const write = flag('--yes');

const local = dotenv.config({ path: '.env', quiet: true, processEnv: {} }).parsed ?? {};
const prod = dotenv.config({ path: '.env.production', quiet: true, processEnv: {} }).parsed ?? {};
const source = { uri: local.MONGODB_URI, db: local.MONGODB_DB };
// --target-uri / --target-db point somewhere other than production (used to test this script).
const target = { uri: value('--target-uri') ?? prod.MONGODB_URI, db: value('--target-db') ?? prod.MONGODB_DB };
if (!source.uri || !source.db) throw new Error('.env needs MONGODB_URI and MONGODB_DB (the local database).');
if (!target.uri || !target.db) throw new Error('.env.production needs MONGODB_URI and MONGODB_DB (the production database).');
if (source.uri === target.uri && source.db === target.db) throw new Error('Source and target are the same database.');

// Some networks can't look up Atlas's mongodb+srv address with the default DNS; public resolvers can.
const dnsServers = process.env.DNS_SERVERS ?? prod.DNS_SERVERS ?? (target.uri.startsWith('mongodb+srv:') ? '1.1.1.1,8.8.8.8' : '');
if (dnsServers) dns.setServers(dnsServers.split(',').map((s) => s.trim()));

const hidePassword = (uri) => uri.replace(/\/\/[^@/]*@/, '//***@');
const same = (a, b) => JSON.stringify(mongoose.mongo.BSON.EJSON.serialize(a)) === JSON.stringify(mongoose.mongo.BSON.EJSON.serialize(b));

const from = new mongoose.mongo.MongoClient(source.uri);
const to = new mongoose.mongo.MongoClient(target.uri);
try {
  await from.connect();
  await to.connect();
  const src = from.db(source.db);
  const dst = to.db(target.db);
  console.log(`From: ${hidePassword(source.uri)} / ${source.db}`);
  console.log(`To:   ${hidePassword(target.uri)} / ${target.db}\n`);

  // Which accounts.
  const email = value('--email')?.toLowerCase();
  const userFilter = email ? { email } : flag('--include-test') ? {} : { email: { $not: /@example\.com$/i } };
  const users = await src.collection('users').find(userFilter).toArray();
  if (!users.length) throw new Error(email ? `No local account with the email ${email}.` : 'No accounts to copy.');

  // The same email under a different account in production would clash: stop before writing anything.
  const clashes = [];
  for (const u of users) {
    const there = await dst.collection('users').findOne({ email: u.email });
    if (there && !there._id.equals(u._id)) clashes.push(u.email);
  }
  if (clashes.length) {
    throw new Error(`Production already has a different account with: ${clashes.join(', ')}. Nothing was copied. Delete that account in production first, or leave it out with --email.`);
  }

  const trips = await src.collection('trips').find({ ownerId: { $in: users.map((u) => u._id) } }).toArray();
  const tripIds = trips.map((tr) => tr._id);
  console.log(`Accounts: ${users.map((u) => `${u.name} <${u.email}>`).join(', ')}`);
  console.log(`Trips:    ${trips.map((tr) => tr.name).join(', ') || 'none'}\n`);

  // Parents before children, so a stop halfway never leaves a payment without its trip.
  const plan = [
    ['users', users, null],
    ['trips', trips, null],
    ['members', await src.collection('members').find({ tripId: { $in: tripIds } }).toArray(), { tripId: { $in: tripIds } }],
    ['costs', await src.collection('costs').find({ tripId: { $in: tripIds } }).toArray(), { tripId: { $in: tripIds } }],
    ['payments', await src.collection('payments').find({ tripId: { $in: tripIds } }).toArray(), { tripId: { $in: tripIds } }],
    ['activitylogs', await src.collection('activitylogs').find({ tripId: { $in: tripIds } }).toArray(), { tripId: { $in: tripIds } }],
  ];

  const work = [];
  for (const [name, list, scope] of plan) {
    const existing = new Map((await dst.collection(name).find({ _id: { $in: list.map((d) => d._id) } }).toArray()).map((d) => [String(d._id), d]));
    // A password already in production stays: logging in there re-saves it at full strength,
    // and the local copy may be the weaker development one.
    const docs = name !== 'users' ? list : list.map((d) => {
      const there = existing.get(String(d._id));
      return there?.passwordHash ? { ...d, passwordHash: there.passwordHash } : d;
    });
    const added = docs.filter((d) => !existing.has(String(d._id)));
    const changed = docs.filter((d) => existing.has(String(d._id)) && !same(existing.get(String(d._id)), d));
    // Inside the copied trips, anything production has that local no longer has was deleted locally.
    const keep = new Set(docs.map((d) => String(d._id)));
    const removed = scope ? (await dst.collection(name).find(scope, { projection: { _id: 1 } }).toArray()).filter((d) => !keep.has(String(d._id))) : [];
    work.push({ name, added, changed, removed, unchanged: docs.length - added.length - changed.length });
  }

  console.log('collection     add  update  remove  same');
  for (const w of work) {
    console.log(`${w.name.padEnd(13)} ${String(w.added.length).padStart(4)} ${String(w.changed.length).padStart(7)} ${String(w.removed.length).padStart(7)} ${String(w.unchanged).padStart(5)}`);
  }

  if (!write) {
    console.log('\nPreview only, nothing written. Run again with --yes to copy:  npm run db:migrate:prod -- --yes');
  } else {
    for (const w of work) {
      const ops = [...w.added, ...w.changed].map((d) => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } }));
      if (ops.length) await dst.collection(w.name).bulkWrite(ops, { ordered: true });
    }
    // Deletions children first, so a trip never loses its parent rows before its children.
    for (const w of [...work].reverse()) {
      if (w.removed.length) await dst.collection(w.name).deleteMany({ _id: { $in: w.removed.map((d) => d._id) } });
    }
    console.log('\nDone. Production now matches local for these accounts and trips.');
  }
} catch (err) {
  console.error(`\nMigration stopped: ${err.message}`);
  process.exitCode = 1;
} finally {
  await from.close();
  await to.close();
}
