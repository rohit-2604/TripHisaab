// Vercel entry point: every /api/* request runs the same Express app as `npm start`.
// Pages, CSS, JS and icons are served by Vercel's CDN from public/ (see vercel.json), and live
// updates fall back to checking /api/public/:token/version, because Vercel has no WebSockets.
import '../src/config.js';
import { connectDb } from '../src/db/connect.js';
import { createApp } from '../src/app.js';

// One database connection and one app per warm function instance, reused across requests.
let ready = null;
function start() {
  ready ??= connectDb()
    .then(() => createApp())
    .catch((err) => {
      ready = null; // try again on the next request
      throw err;
    });
  return ready;
}

export default async function handler(req, res) {
  const app = await start();
  return app(req, res);
}
