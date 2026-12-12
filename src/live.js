// Live updates for people looking at a trip through its share link.
//
// The browser opens ws(s)://host/ws?token=<share token>. The socket only ever carries a tiny
// signal, never trip data: {type:'changed'} after the owner changes anything (the page then
// fetches the trip again through the normal read-only API), {type:'gone'} when the link was
// replaced or the trip deleted. Nothing a browser sends is acted on.
//
// Rooms live in this process's memory, so run one app instance (or add a shared bus to scale out).
import { WebSocketServer } from 'ws';
import { Trip } from './models/index.js';

const TOKEN = /^[A-Za-z0-9_-]{22}$/;
const MAX_CLIENTS = 10000;
// tripId -> Set of sockets. Kept on globalThis so that a second copy of this module (the test
// runner on Windows can load one file twice, as g:\… and G:\…) still shares the same rooms.
const rooms = (globalThis.__triphisaabLiveRooms ??= new Map());

export const CLOSE_NOT_FOUND = 4404;
export const CLOSE_GONE = 4410;

const send = (ws, type) => ws.readyState === ws.OPEN && ws.send(JSON.stringify({ type }));

/** Adds the /ws endpoint to an http server. */
export function attachLive(server, { path = '/ws', heartbeatMs = 30000 } = {}) {
  const wss = new WebSocketServer({ server, path, maxPayload: 512 });

  wss.on('connection', async (ws, req) => {
    ws.isAlive = true;
    ws.on('pong', () => (ws.isAlive = true));
    ws.on('error', () => {});
    if (wss.clients.size > MAX_CLIENTS) return ws.close(1013, 'busy');

    const token = new URL(req.url, 'http://local').searchParams.get('token') ?? '';
    const trip = TOKEN.test(token) ? await Trip.findOne({ shareToken: token }).select('_id').lean().catch(() => null) : null;
    if (!trip) return ws.close(CLOSE_NOT_FOUND, 'not found');
    if (ws.readyState !== ws.OPEN) return; // left while we looked the link up

    const id = String(trip._id);
    ws.token = token;
    if (!rooms.has(id)) rooms.set(id, new Set());
    rooms.get(id).add(ws);
    ws.on('close', () => {
      const room = rooms.get(id);
      room?.delete(ws);
      if (room && !room.size) rooms.delete(id);
    });
    send(ws, 'ready');
  });

  // Drop sockets whose phone went away without saying goodbye.
  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, heartbeatMs);
  timer.unref();
  wss.on('close', () => clearInterval(timer));
  globalThis.__triphisaabLiveSockets = true;
  return wss;
}

/** Tell everyone watching this trip that it changed (or that their link no longer works). */
export async function notifyTrip(tripId) {
  const room = rooms.get(String(tripId));
  if (!room?.size) return;
  const trip = await Trip.findById(tripId).select('shareToken').lean();
  for (const ws of [...room]) {
    if (!trip || trip.shareToken !== ws.token) {
      send(ws, 'gone');
      ws.close(CLOSE_GONE, 'gone');
    } else send(ws, 'changed');
  }
}

/** True when this server takes WebSockets (npm start, Docker, Fly); false on Vercel. */
export const socketsOn = () => globalThis.__triphisaabLiveSockets === true;

/** Number of sockets watching a trip (for tests). */
export const watchers = (tripId) => rooms.get(String(tripId))?.size ?? 0;
