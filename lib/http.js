import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { URL } from 'node:url';

/** Small HTTP layer — no external deps. */

export async function fetchText(url, { method = 'GET', headers = {}, body = null, timeout = 120000, redirect = 'follow' } = {}) {
  try {
    const res = await fetch(url, {
      method,
      headers,
      body,
      redirect,
      signal: AbortSignal.timeout(timeout),
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, error: null };
  } catch (e) {
    return { status: 0, headers: new Headers(), text: '', error: e };
  }
}

export async function fetchJson(url, opts = {}) {
  const r = await fetchText(url, opts);
  try {
    return { status: r.status, json: JSON.parse(r.text), text: r.text, error: r.error };
  } catch {
    return { status: r.status, json: null, text: r.text, error: r.error || new Error('Bad JSON') };
  }
}

export async function postForm(url, body, { headers = {}, timeout = 120000 } = {}) {
  return fetchText(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body,
    timeout,
  });
}

/**
 * Streamed request with known Content-Length.
 * parts: [{ buffer: Buffer } | { file: '/path/to/file' }]
 */
export function streamedRequest(url, { method = 'POST', headers = {}, parts = [], timeout = 30 * 60 * 1000 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (r) => {
      if (settled) return;
      settled = true;
      resolve(r);
    };
    let u;
    try {
      u = new URL(url);
    } catch (e) {
      done({ status: 0, headers: {}, text: '', error: e });
      return;
    }
    let size = 0;
    try {
      for (const p of parts) {
        if (p.buffer !== undefined) size += Buffer.isBuffer(p.buffer) ? p.buffer.length : Buffer.byteLength(String(p.buffer));
        else if (p.file) size += fs.statSync(p.file).size;
      }
    } catch (e) {
      done({ status: 0, headers: {}, text: '', error: e });
      return;
    }
    const h = { ...headers, 'Content-Length': String(size) };
    const mod = u.protocol === 'http:' ? http : https;
    let req;
    try {
      req = mod.request(u, { method, headers: h }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          done({
            status: res.statusCode || 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
            error: null,
          });
        });
        res.on('error', (e) => {
          done({ status: res.statusCode || 0, headers: res.headers, text: '', error: e });
        });
      });
    } catch (e) {
      done({ status: 0, headers: {}, text: '', error: e });
      return;
    }
    req.setTimeout(timeout, () => {
      try {
        req.destroy(new Error('Request timeout'));
      } catch {}
    });
    req.on('error', (e) => done({ status: 0, headers: {}, text: '', error: e }));

    (async () => {
      try {
        for (const p of parts) {
          if (p.buffer !== undefined) {
            const ok = req.write(p.buffer);
            if (!ok) await new Promise((r) => req.once('drain', r));
          } else if (p.file) {
            const rs = fs.createReadStream(p.file, { highWaterMark: 256 * 1024 });
            for await (const chunk of rs) {
              const ok = req.write(chunk);
              if (!ok) await new Promise((r) => req.once('drain', r));
            }
          }
        }
        req.end();
      } catch (e) {
        try {
          req.destroy(e);
        } catch {}
        done({ status: 0, headers: {}, text: '', error: e });
      }
    })();
  });
}

/** Streaming GET with redirect following. Resolves with the live IncomingMessage. */
export function streamGet(url, { headers = {}, timeout = 120000, redirects = 5, method = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL(url);
    } catch (e) {
      reject(e);
      return;
    }
    const mod = u.protocol === 'http:' ? http : https;
    const req = mod.request(u, { method, headers }, (res) => {
      const code = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirects > 0) {
        try {
          res.resume();
        } catch {}
        const next = new URL(res.headers.location, u).toString();
        streamGet(next, { headers, timeout, redirects: redirects - 1, method: code === 303 ? 'GET' : method })
          .then(resolve, reject);
        return;
      }
      resolve(res);
    });
    req.setTimeout(timeout, () => {
      try {
        req.destroy(new Error('Request timeout'));
      } catch {}
    });
    req.on('error', reject);
    req.end();
  });
}

export async function readStreamAll(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}
