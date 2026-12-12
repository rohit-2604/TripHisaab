import './config.js';
import http from 'node:http';
import { connectDb } from './db/connect.js';
import { createApp } from './app.js';
import { attachLive } from './live.js';

const port = Number(process.env.PORT) || 3000;

await connectDb();
const server = http.createServer(createApp());
const live = attachLive(server); // ws://…/ws: share-link pages refresh when the owner changes something
server.listen(port, () => console.log(`TripHisaab listening on port ${port} (all network interfaces)`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const ws of live.clients) ws.close(1001, 'restarting');
    server.close(() => process.exit(0));
  });
}
