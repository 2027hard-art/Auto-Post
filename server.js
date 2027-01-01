import http from 'node:http';
import { getApp, handleRequest, CLOUD } from './lib/app.js';

/**
 * Local launcher. On Vercel the same request handler runs through
 * api/index.js via vercel.json rewrite. Local mode keeps the 1s scheduler and
 * serves public/ + API from one process, exactly like before.
 */

async function main() {
  await getApp();

  if (CLOUD) {
    console.log('REELPOST_STORAGE=blob / VERCEL detect hua — local server cloud storage ke saath chal raha hai.');
  }

  const server = http.createServer(async (req, res) => {
    try {
      await handleRequest(req, res);
    } catch (e) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: String(e) }));
      } else {
        try {
          res.end();
        } catch {}
      }
    }
  });

  const HOST = process.env.REELPOST_HOST || '127.0.0.1';
  const BASE_PORT = Number(process.env.PORT || process.env.REELPOST_PORT || 3000);

  function listenOn(port, triesLeft) {
    const onError = (err) => {
      server.removeListener('listening', onListening);
      if (err && err.code === 'EADDRINUSE' && triesLeft > 0) {
        listenOn(port + 1, triesLeft - 1);
      } else {
        console.error('Server start fail:', err);
        process.exit(1);
      }
    };
    const onListening = () => {
      server.removeListener('error', onError);
      console.log('');
      console.log('  ReelPost Pro web chal raha hai:  http://localhost:' + port);
      console.log('  Band karne ke liye is window me Ctrl+C dabao.');
      console.log('');
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, HOST);
  }

  listenOn(BASE_PORT, 30);
}

main().catch((e) => {
  console.error('Server start fail:', e);
  process.exit(1);
});
