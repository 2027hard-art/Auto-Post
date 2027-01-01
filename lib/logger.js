import fs from 'node:fs';
import path from 'node:path';

/**
 * Single logger for the whole app.
 * Every line goes to:
 *   1. console (server window)
 *   2. data/app.log (local) OR private Blob reelpost/app.log (cloud, on flush)
 *   3. in-memory ring (last 400 lines) -> Logs screen
 * Logging never throws.
 */

const MAX_LINES = 400;
const MAX_MSG = 4000;

const RING = [];
let logFile = '';
let ready = false;

// ---- cloud sink state
let cloudWriter = null;
let cloudDirty = false;
let flushTimer = null;
let flushChain = Promise.resolve();

function pad(n, w = 2) {
  return String(n).padStart(w, '0');
}

function timeStamp(d = new Date()) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

export function initLogger(file, banner) {
  logFile = file;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  } catch {}
  ready = true;
  if (banner) write('I', banner);
}

export function initCloudLogger(writer, banner) {
  logFile = 'Blob: reelpost/app.log';
  cloudWriter = writer;
  ready = false;
  if (banner) write('I', banner);
}

/** Fill the ring from persisted log text (cloud cold start). */
export function seedLogs(text) {
  if (!text) return;
  const lines = String(text).split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return;
  RING.length = 0;
  for (const line of lines.slice(-MAX_LINES)) RING.push(line);
}

function scheduleFlush() {
  if (!cloudWriter || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushLogs();
  }, 900);
  if (flushTimer.unref) flushTimer.unref();
}

function write(level, msg, err) {
  let text = msg == null ? '' : String(msg);
  if (err) {
    const name = err.name || 'Error';
    const message = err.message || String(err);
    text += `  (${name}: ${message})`;
  }
  if (text.length > MAX_MSG) text = text.slice(0, MAX_MSG) + '…';

  try {
    const tag = level === 'E' ? 'error' : level === 'W' ? 'warn' : level === 'D' ? 'debug' : 'info';
    console.log(`[ReelPostPro][${tag}] ${text}`);
  } catch {}

  let line;
  try {
    line = `${timeStamp()}  ${text}`;
  } catch {
    line = text;
  }
  RING.push(line);
  while (RING.length > MAX_LINES) RING.shift();

  if (ready) {
    try {
      fs.appendFile(logFile, line + '\n', () => {});
    } catch {}
  } else if (cloudWriter) {
    cloudDirty = true;
    scheduleFlush();
  }
}

/** Persist the in-memory ring to the cloud log blob (no-op locally). */
export function flushLogs() {
  if (!cloudWriter) return Promise.resolve();
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!cloudDirty) return flushChain;
  cloudDirty = false;
  const text = RING.length ? RING.join('\n') + '\n' : '';
  flushChain = flushChain
    .catch(() => {})
    .then(() => cloudWriter(text))
    .catch((e) => {
      try {
        console.log('[ReelPostPro][warn] log flush fail: ' + (e && e.message ? e.message : e));
      } catch {}
    });
  return flushChain;
}

export function logsDirty() {
  return cloudDirty;
}

export const L = {
  TAG: 'ReelPostPro',
  d: (m) => write('D', m),
  i: (m) => write('I', m),
  w: (m) => write('W', m),
  e: (m, err) => write('E', m, err),
  recent() {
    let out = '';
    for (const line of RING) out += line + '\n';
    return out;
  },
  size() {
    return RING.length;
  },
  clear() {
    RING.length = 0;
    if (cloudWriter) {
      cloudDirty = true;
      scheduleFlush();
    }
  },
  filePath() {
    return logFile;
  },
  flush: flushLogs,
};
