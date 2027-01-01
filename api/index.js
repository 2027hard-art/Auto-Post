import { handleRequest } from '../lib/app.js';

/**
 * Single Vercel Function for every /api/* route.
 * vercel.json rewrites `/api/(.*)` to `/api/index?__rp=$1` (Vercel's plain
 * Node runtime does not support a multi-segment `[...slug].js` catch-all).
 * The same handler is used by local `node server.js`.
 */
export default async function handler(req, res) {
  await handleRequest(req, res);
}
