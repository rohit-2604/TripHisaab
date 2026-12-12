// Builds every index. `npm run db:setup` uses .env (local);
// `npm run db:setup:prod` uses .env.production (Atlas).
if (process.argv.includes('--prod')) process.env.NODE_ENV = 'production';
await import('../src/config.js');

const { default: mongoose } = await import('mongoose');
const { connectDb, disconnectDb } = await import('../src/db/connect.js');
const { syncAllIndexes, supportsTransactions } = await import('../src/models/index.js');

try {
  const conn = await connectDb();
  await syncAllIndexes();
  console.log(`Indexes ready on ${conn.host} / ${conn.name}. Transactions: ${(await supportsTransactions()) ? 'yes' : 'no (standalone)'}.`);
} catch (err) {
  console.error(`Database setup failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState) await disconnectDb();
}
