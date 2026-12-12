import dns from 'node:dns';
import mongoose from 'mongoose';

mongoose.set('strictQuery', true);

/** Connect once to MONGODB_URI, using MONGODB_DB as the database name. */
export async function connectDb({ uri = process.env.MONGODB_URI, dbName = process.env.MONGODB_DB || 'triphisaab' } = {}) {
  if (!uri) throw new Error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  // Optional, e.g. "1.1.1.1,8.8.8.8": for machines whose local DNS won't answer
  // the SRV lookup a mongodb+srv:// address needs.
  if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(',').map((s) => s.trim()));
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000 });
  return mongoose.connection;
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
