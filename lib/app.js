import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { waitUntil } from '@vercel/functions';

import { initLogger, initCloudLogger, seedLogs, flushLogs, L } from './logger.js';
import { Store, loadStateForClient } from './store.js';
import { createStorage, isCloudMode, CLIPJOB_KEY, CLIP_PREFIX, LOG_KEY } from './storage.js';
import * as caption from './caption.js';
import * as util from './util.js';
import * as sched from './scheduler.js';
import { listDir } from './folders.js';
import * as ytdlp from './ytdlp.js';
import { fetchVisitorData, tryClients, pickMuxed, pickAdaptive, videoId } from './yt-download.js';
import * as media from './media.js';
import * as diag from './diag.js';
import * as diag2 from './diag2.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const ASSETS_DIR = path.join(ROOT, 'assets');
const CLOUD = isCloudMode();
const DATA_DIR = CLOUD
  ? path.join(os.tmpdir(), 'reelpost-data')
  : (process.env.REELPOST_DATA_DIR
    ? path.resolve(process.env.REELPOST_DATA_DIR)
    : path.join(ROOT, 'data'));
const CLIPS_DIR = path.join(DATA_DIR, 'clips');
const TMP_BASE = path.join(DATA_DIR, 'tmp');
const LOG_FILE = path.join(DATA_DIR, 'app.log');

const AUTH_COOKIE = 'rp_auth';
const CLIP_STALE_MS = 330 * 1000;

function errMsg(e) {
  return e && e.message != null ? e.message : String(e);
}

/** Keep the serverless function alive for background work (safe no-op locally). */
function background(promise) {
  try {
    waitUntil(promise);
  } catch {
    // outside Vercel request context — the promise still runs in-process
  }
  if (promise && typeof promise.catch === 'function') promise.catch(() => {});
}

// ============================================================ http helpers

function sendJson(res, obj, status = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, limit = 4 * 1024 * 1024) {
  // Vercel's Node runtime may pre-parse the JSON body into req.body.
  if (req.body !== undefined && req.body !== null) {
    try {
      if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
        return Promise.resolve(req.body);
      }
      const t = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
      const o = t.trim() ? JSON.parse(t) : {};
      return Promise.resolve(o && typeof o === 'object' ? o : {});
    } catch {
      return Promise.resolve({});
    }
  }
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let bad = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        bad = true;
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (bad) {
        resolve({});
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        const o = text ? JSON.parse(text) : {};
        resolve(o && typeof o === 'object' ? o : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function requestUrl(req) {
  const url = new URL(req.url || '/', 'http://localhost');
  // vercel.json rewrites /api/(.*) -> /api/index?__rp=$1. Rebuild the real
  // API path here so every route below works the same locally and on Vercel.
  if (url.pathname === '/api/index' && url.searchParams.has('__rp')) {
    const rest = url.searchParams.getAll('__rp')[0] || '';
    url.searchParams.delete('__rp');
    url.pathname = '/api/' + String(rest).replace(/^\/+/, '');
  }
  return url;
}

function toWebRequest(req) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (v === undefined) continue;
    try {
      headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
    } catch {}
  }
  const host = req.headers?.host || 'localhost';
  const proto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() || 'https';
  const u = requestUrl(req);
  return new Request(`${proto}://${host}${u.pathname}${u.search}`, {
    method: req.method || 'GET',
    headers,
  });
}

function getState(app) {
  return loadStateForClient(app.store, caption.pool, { fmtTime: util.fmtTime });
}

function payload(app, extra = {}) {
  return { ...extra, state: getState(app), serverTime: Date.now(), cloud: CLOUD };
}

function fileExists(p) {
  try {
    return !!p && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function rmrfQuiet(p) {
  try {
    fs.rmSync(p, { recursive: true, force: true });
  } catch {}
}

// ============================================================ auth

function authConfig() {
  const password = process.env.APP_PASSWORD || '';
  const secret = process.env.APP_SECRET || ('reelpost::' + password);
  return { required: !!password, password, secret };
}

function authToken() {
  const { password, secret } = authConfig();
  return crypto.createHmac('sha256', secret).update('reelpost-auth-v1:' + password).digest('hex');
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function safeEq(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}

function isAuthed(req) {
  const cfg = authConfig();
  if (!cfg.required) return true;
  const cookies = parseCookies(req.headers?.cookie || '');
  const got = cookies[AUTH_COOKIE];
  if (!got) return false;
  return safeEq(got, authToken());
}

function authCookie(req, value, maxAgeSec) {
  const https = String(req.headers?.['x-forwarded-proto'] || '').includes('https')
    || !!process.env.VERCEL
    || req.socket?.encrypted;
  const parts = [
    `${AUTH_COOKIE}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (https) parts.push('Secure');
  return parts.join('; ');
}

function tickAuthorized(req, url) {
  const secret = process.env.CRON_SECRET || process.env.REELPOST_TICK_SECRET || '';
  if (!secret) return false;
  const auth = String(req.headers?.authorization || '');
  if (safeEq(auth, 'Bearer ' + secret)) return true;
  const key = url.searchParams.get('key') || '';
  return !!key && safeEq(key, secret);
}

/** Vercel Scheduler / legacy Cron Job request (schedule path target). */
function schedulerRequest(req) {
  const h = req.headers || {};
  if (h['x-vercel-cron-schedule']) return true;
  if (/vercel-cron/i.test(String(h['user-agent'] || ''))) return true;
  return /schedule/i.test(String(h['ce-type'] || ''));
}

// ============================================================ clip manager

const IDLE_CLIP_STATUS = 'Link paste karo → length + count choose karo → START.';

function freshJob() {
  return {
    id: 0,
    running: false,
    status: IDLE_CLIP_STATUS,
    statusColor: 'muted',
    clips: [],
    sec: 30,
    count: 1,
    toast: '',
    toastSeq: 0,
    updatedAt: 0,
  };
}

function normalizeJob(o) {
  const j = freshJob();
  if (!o || typeof o !== 'object') return j;
  j.id = Number(o.id) || 0;
  j.running = !!o.running;
  j.status = typeof o.status === 'string' ? o.status : j.status;
  j.statusColor = typeof o.statusColor === 'string' ? o.statusColor : 'muted';
  j.sec = Number(o.sec) || 30;
  j.count = Number(o.count) || 1;
  j.toast = typeof o.toast === 'string' ? o.toast : '';
  j.toastSeq = Number(o.toastSeq) || 0;
  j.updatedAt = Number(o.updatedAt) || 0;
  j.clips = Array.isArray(o.clips) ? o.clips.filter((c) => c && typeof c === 'object').map((c) => ({
    index: Number(c.index) || 0,
    startMs: Number(c.startMs) || 0,
    endMs: Number(c.endMs) || 0,
    vertical: !!c.vertical,
    saved: !!c.saved,
    pathname: c.pathname ? String(c.pathname) : '',
    file: '',
  })) : [];
  return j;
}

class ClipManager {
  constructor(app) {
    this.storage = app.storage;
    this.store = app.store;
    this.cloud = app.cloud;
    this.job = freshJob();
    this.jobLocal = false; // is instance ne job start kiya / chala raha hai
    this._persistChain = Promise.resolve();
    this._persistTimer = null;
    this._lastPersistAt = 0;
  }

  async init() {
    if (!this.cloud) return;
    try {
      const o = await this.storage.readJson(CLIPJOB_KEY, { useCache: false });
      if (o) this.job = normalizeJob(o);
    } catch (e) {
      L.w('clipjob load fail: ' + errMsg(e));
    }
    await this.expireIfStale();
  }

  serializeJob(j = this.job) {
    return {
      id: j.id,
      running: !!j.running,
      status: j.status,
      statusColor: j.statusColor,
      sec: j.sec,
      count: j.count,
      toast: j.toast,
      toastSeq: j.toastSeq,
      updatedAt: j.updatedAt,
      clips: (j.clips || []).map((c) => ({
        index: c.index,
        startMs: c.startMs,
        endMs: c.endMs,
        vertical: !!c.vertical,
        saved: !!c.saved,
        pathname: c.pathname || '',
      })),
    };
  }

  persist() {
    if (!this.cloud) return Promise.resolve();
    this.job.updatedAt = Date.now();
    const snapshot = JSON.stringify(this.serializeJob());
    this._persistChain = this._persistChain
      .catch(() => {})
      .then(() => this.storage.writeText(CLIPJOB_KEY, snapshot, 'application/json'))
      .catch((e) => {
        L.w('clipjob save fail: ' + errMsg(e));
      });
    return this._persistChain;
  }

  persistThrottled() {
    if (!this.cloud || !this.jobLocal) return;
    const now = Date.now();
    if (now - this._lastPersistAt >= 1500) {
      this._lastPersistAt = now;
      this.persist();
      return;
    }
    if (this._persistTimer) return;
    this._persistTimer = setTimeout(() => {
      this._persistTimer = null;
      this._lastPersistAt = Date.now();
      this.persist();
    }, 1600);
    if (this._persistTimer.unref) this._persistTimer.unref();
  }

  async loadFromBlob() {
    if (!this.cloud) return;
    try {
      const o = await this.storage.readJson(CLIPJOB_KEY, { useCache: false });
      if (o) this.job = normalizeJob(o);
    } catch (e) {
      L.w('clipjob read fail: ' + errMsg(e));
    }
  }

  async expireIfStale() {
    if (!this.cloud) return false;
    if (this.job.running && Date.now() - (this.job.updatedAt || 0) > CLIP_STALE_MS) {
      this.job.running = false;
      this.job.status = '❌ Fail: time limit (5 min) — dobara try karo.';
      this.job.statusColor = 'red';
      this.job.clips = [];
      this.job.toast = 'Clip nahi bana — Logs dekho';
      this.job.toastSeq++;
      await this.persist();
      return true;
    }
    return false;
  }

  async refreshFromBlobIfNeeded() {
    if (!this.cloud) return;
    await this._persistChain.catch(() => {});
    if (!this.jobLocal) await this.loadFromBlob();
    await this.expireIfStale();
  }

  setStatus(msg, color = 'muted') {
    this.job.status = msg;
    this.job.statusColor = color;
    this.persistThrottled();
  }

  toast(msg) {
    this.job.toast = msg;
    this.job.toastSeq++;
    this.persistThrottled();
  }

  publicClips() {
    return (this.job.clips || []).map((c) => {
      const dur = Math.max(0, c.endMs - c.startMs);
      return {
        index: c.index,
        label: `Short ${c.index}  ·  ${Math.floor(dur / 1000)}s`,
        startMs: c.startMs,
        endMs: c.endMs,
        range: media.fmtRange(c.startMs, c.endMs),
        vertical: !!c.vertical,
        saved: !!c.saved,
        exists: this.cloud ? !!c.pathname : fileExists(c.file),
      };
    });
  }

  statusPayload() {
    return {
      ok: true,
      cloud: this.cloud,
      running: !!this.job.running,
      jobId: this.job.id,
      status: this.job.status,
      statusColor: this.job.statusColor,
      clips: this.publicClips(),
      toast: this.job.toast,
      toastSeq: this.job.toastSeq,
    };
  }

  async getStatus() {
    await this.refreshFromBlobIfNeeded();
    return this.statusPayload();
  }

  cleanupClipTemp(tmpDir) {
    try {
      rmrfQuiet(tmpDir);
    } catch {}
    try {
      if (fs.existsSync(CLIPS_DIR)) {
        for (const name of fs.readdirSync(CLIPS_DIR)) {
          if (name.startsWith('_')) rmrfQuiet(path.join(CLIPS_DIR, name));
        }
      }
    } catch {}
  }

  async makeClipsFromYouTube(link, sec, cnt) {
    const id = videoId(link);
    if (!id) throw new Error('Link galat hai');
    const prog = (msg) => this.setStatus(msg, 'muted');
    let lastErr = null;

    // ---- 1) APK flow (innertube VISIONOS -> pickAdaptive -> two-pass remote cut)
    try {
      this.setStatus('visitorData…', 'muted');
      const visitorData = await fetchVisitorData();
      L.i('YT: visitorData len=' + (visitorData ? visitorData.length : 0));

      this.setStatus('Player info…', 'muted');
      const pr = await tryClients(id, visitorData);
      if (!pr || !pr.player) {
        throw new Error(!pr || !pr.error ? 'Player response nahi mila' : pr.error);
      }
      const playability = pr.player.playabilityStatus || {};
      const st = playability.status || '';
      const reason = playability.reason || '';
      L.i(`YT: playability=${st} reason=${reason}`);
      if (st !== 'OK') throw new Error(`Unavailable (${st}): ${reason}`);

      const streaming = pr.player.streamingData;
      if (!streaming) throw new Error('streamingData missing');
      const formats = streaming.formats || null;
      const adaptive = streaming.adaptiveFormats || null;
      L.i(`YT: formats=${formats ? formats.length : 0} adaptive=${adaptive ? adaptive.length : 0}`);

      const muxed = pickMuxed(formats);
      if (muxed != null) {
        L.i(`YT: primary — parallel muxed, want=${cnt} sec=${sec}`);
        try {
          return await media.makeFromUrlParallel(muxed, CLIPS_DIR, cnt, sec, prog);
        } catch (t) {
          L.e('YT: parallel muxed failed — two-pass fallback', t);
        }
      } else {
        L.i('YT: no muxed — two-pass only');
      }

      const av = pickAdaptive(adaptive);
      if (av != null) {
        L.i(`YT: fallback — two-pass, want=${cnt} sec=${sec}`);
        return await media.makeTwoPass(av[1], av[0], CLIPS_DIR, cnt, sec, prog);
      }
      throw new Error('Koi downloadable stream nahi mila');
    } catch (t) {
      lastErr = t;
      L.w('YT: APK/innertube flow failed — yt-dlp fallback: ' + errMsg(t));
    }

    // ---- 2) yt-dlp fallback (latest player changes / other clients)
    if (ytdlp.ytdlpAvailable()) {
      this.setStatus('Player info…', 'muted');
      L.i('YT: extract with yt-dlp…');
      const ex = await ytdlp.extractUrls(link);
      if (ex.ok) {
        L.i(`YT: yt-dlp -> ${ex.urls.length} url(s)`);
        if (ex.urls.length >= 2) {
          const videoUrl = ex.urls[0];
          const audioUrl = ex.urls[1];
          L.i(`YT: yt-dlp two-pass, want=${cnt} sec=${sec}`);
          try {
            return await media.makeTwoPass(audioUrl, videoUrl, CLIPS_DIR, cnt, sec, prog);
          } catch (t) {
            lastErr = t;
            L.e('YT: yt-dlp two-pass failed', t);
          }
        } else {
          L.i(`YT: yt-dlp muxed, want=${cnt} sec=${sec}`);
          try {
            return await media.makeFromUrlParallel(ex.urls[0], CLIPS_DIR, cnt, sec, prog);
          } catch (t) {
            lastErr = t;
            L.e('YT: yt-dlp muxed failed', t);
          }
        }
      } else {
        lastErr = new Error(ex.error || 'yt-dlp fail');
        L.w('YT: yt-dlp failed — ' + ex.error);
      }
    } else {
      L.w('YT: yt-dlp binary missing');
    }

    throw new Error(lastErr ? errMsg(lastErr) : 'YouTube stream nahi mila');
  }

  async runJob(link, sec, cnt) {
    const tmpDir = path.join(TMP_BASE, 'yt');
    let err = null;
    let made = null;
    try {
      made = await this.makeClipsFromYouTube(link, sec, cnt);
      if (made) {
        for (const cl of made) {
          this.setStatus('Copyright-safe transform…', 'muted');
          const safe = path.join(path.dirname(cl.file), 'safe_' + path.basename(cl.file));
          const ok = await media.transform(cl.file, safe);
          if (ok) {
            try {
              fs.rmSync(cl.file, { force: true });
            } catch {}
            cl.file = safe;
            L.i('YT: copyright transform OK for ' + cl.index);
          } else {
            L.w('YT: copyright transform failed — using raw clip');
          }
        }
      }
    } catch (t) {
      err = errMsg(t);
      L.e('YT: start failed', t);
    } finally {
      try {
        this.cleanupClipTemp(tmpDir);
      } catch {}
    }

    if (!made || made.length === 0) {
      this.job.clips = [];
      this.setStatus('❌ Fail: ' + (err || 'Clip nahi bana'), 'red');
      this.toast('Clip nahi bana — Logs dekho');
      this.job.running = false;
      return;
    }

    if (this.cloud) {
      this.setStatus('Clips cloud me upload ho rahe hain…', 'muted');
      const uploaded = [];
      for (const cl of made) {
        const key = `${CLIP_PREFIX}${this.job.id}/${cl.index}.mp4`;
        try {
          await this.storage.uploadFile(cl.file, key, 'video/mp4');
          uploaded.push({
            index: cl.index,
            startMs: cl.startMs,
            endMs: cl.endMs,
            vertical: !!cl.vertical,
            saved: false,
            pathname: key,
            file: '',
          });
          try {
            fs.rmSync(cl.file, { force: true });
          } catch {}
        } catch (e) {
          L.e('YT: clip upload fail ' + cl.index, e);
        }
      }
      if (!uploaded.length) {
        this.job.clips = [];
        this.setStatus('❌ Fail: clip cloud me upload nahi hua', 'red');
        this.toast('Clip nahi bana — Logs dekho');
        this.job.running = false;
        return;
      }
      this.job.clips = uploaded;
    } else {
      this.job.clips = made;
    }

    this.job.running = false;
    this.setStatus(`✅ ${this.job.clips.length} Short taiyar — play ya save karo.`, 'green');
    this.store.addLog(`Clip Studio: ${this.job.clips.length} short bane (${sec}s × ${cnt})`);
    this.store.save();
  }

  async start({ url, sec, count }) {
    if (this.cloud) {
      await this.refreshFromBlobIfNeeded();
      if (this.job.running) return { ok: false, toast: 'Kaam chal raha hai…' };
    } else if (this.job.running) {
      return { ok: false, toast: 'Kaam chal raha hai…' };
    }

    let raw = url == null ? '' : String(url).trim();
    if (!raw) return { ok: false, toast: 'Pehle YouTube link paste karo' };
    if (!raw.startsWith('http')) raw = 'https://' + raw;
    const link = raw;
    if (videoId(link) == null) return { ok: false, toast: 'YouTube link galat hai' };

    let s2 = parseInt(sec, 10);
    if (![10, 20, 30, 50].includes(s2)) s2 = 30;
    let c2 = parseInt(count, 10);
    if (![1, 2, 3].includes(c2)) c2 = 1;

    L.i(`YT: start link=${link} sec=${s2} count=${c2}`);
    this.job.id++;
    this.job.running = true;
    this.job.sec = s2;
    this.job.count = c2;
    this.job.clips = [];
    this.job.toast = '';
    this.job.toastSeq = 0;
    this.job.status = `Shuru ho rahe hain… (${s2}s × ${c2})`;
    this.job.statusColor = 'muted';
    this.job.updatedAt = Date.now();

    this.jobLocal = true;
    this._lastPersistAt = Date.now();
    if (this.cloud) {
      try {
        await this.persist();
      } catch {}
    }

    const work = (async () => {
      try {
        await this.runJob(link, s2, c2);
      } catch (e) {
        L.e('YT: clip job wrapper threw', e);
        this.job.clips = [];
        this.setStatus('❌ Fail: ' + errMsg(e), 'red');
        this.toast('Clip nahi bana — Logs dekho');
        this.job.running = false;
      } finally {
        try {
          if (this.cloud) await this.persist();
        } catch {}
        this.jobLocal = false;
      }
    })();

    if (this.cloud) background(work);
    else work.catch(() => {});
    return { ok: true };
  }

  async save(body) {
    const index = parseInt(body && body.index, 10);
    if (this.cloud) {
      await this.refreshFromBlobIfNeeded();
      const cl = this.job.clips.find((c) => c.index === index);
      if (!cl || !cl.pathname) {
        return { ...this.statusPayload(), ok: false, toast: 'File nahi mili' };
      }
      const name = 'short' + cl.index + '_' + util.fileStamp() + '.mp4';
      cl.saved = true;
      await this.markSaved(index);
      return {
        ...this.statusPayload(),
        ok: true,
        toast: 'Download shuru ho gaya',
        downloadUrl: `/api/clip/file/${cl.index}?download=1`,
        name,
      };
    }

    const cl = this.job.clips.find((c) => c.index === index);
    if (!cl || !fileExists(cl.file)) {
      return { ...this.statusPayload(), ok: false, toast: 'File nahi mili' };
    }
    this.setStatus('Save ho raha hai…', 'muted');
    const name = 'short' + cl.index + '_' + util.fileStamp() + '.mp4';
    const dir = path.join(os.homedir(), 'Downloads', 'shortclip');
    const dst = path.join(dir, name);
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(cl.file, dst);
      cl.saved = true;
      L.i('YT: saved ' + name);
      this.setStatus(`✅ Save ho gaya: Download/shortclip/${name}`, 'green');
      return {
        ...this.statusPayload(),
        ok: true,
        toast: 'Download/shortclip me save ho gaya',
        path: dst,
        name,
      };
    } catch (e) {
      L.e('YT: save fail', e);
      this.setStatus('Save fail: ' + errMsg(e), 'red');
      return { ...this.statusPayload(), ok: false, toast: 'Save fail' };
    }
  }

  async markSaved(index) {
    if (this.jobLocal) {
      try {
        await this.persist();
      } catch {}
      return;
    }
    try {
      const o = await this.storage.readJson(CLIPJOB_KEY, { useCache: false });
      if (!o) return;
      const j = normalizeJob(o);
      const c = j.clips.find((x) => x.index === index);
      if (!c) return;
      c.saved = true;
      j.updatedAt = Date.now();
      await this.storage.writeText(CLIPJOB_KEY, JSON.stringify(this.serializeJob(j)), 'application/json');
    } catch (e) {
      L.w('clipjob markSaved fail: ' + errMsg(e));
    }
  }

  /** For /api/clip/file/:index — returns local file path or a signed redirect URL. */
  async resolveFile(index, { download = false } = {}) {
    if (this.cloud) {
      await this.refreshFromBlobIfNeeded();
      const cl = this.job.clips.find((c) => c.index === index);
      if (!cl || !cl.pathname) return null;
      const url = await this.storage.signedGetUrl(cl.pathname, {
        expiresInMs: 60 * 60 * 1000,
        download: !!download,
      });
      return { redirect: url };
    }
    const cl = this.job.clips.find((c) => c.index === index);
    if (!cl || !fileExists(cl.file)) return null;
    return { file: cl.file };
  }
}

// ============================================================ app singleton

let appPromise = null;

export function getApp() {
  if (!appPromise) appPromise = initApp().catch((e) => {
    appPromise = null;
    throw e;
  });
  return appPromise;
}

async function initApp() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(CLIPS_DIR, { recursive: true });
  fs.mkdirSync(TMP_BASE, { recursive: true });
  const storage = createStorage({ dataDir: DATA_DIR, cloud: CLOUD });

  if (CLOUD) {
    initCloudLogger(async (text) => {
      await storage.writeText(LOG_KEY, text, 'text/plain; charset=utf-8');
    }, null);
    try {
      const old = await storage.readText(LOG_KEY);
      seedLogs(old);
    } catch (e) {
      L.w('log seed fail: ' + errMsg(e));
    }
    L.i('Application ready');
  } else {
    initLogger(LOG_FILE, 'Application ready');
  }

  const store = new Store({ dataDir: DATA_DIR, assetsDir: ASSETS_DIR, storage });
  await store.init();

  const app = { storage, store, cloud: CLOUD };
  app.clips = new ClipManager(app);
  await app.clips.init();
  sched.initScheduler(store, { storage, tmpBase: TMP_BASE });
  L.i('Web UI ready');
  return app;
}

async function cloudTickBackground() {
  try {
    const jobs = await sched.tickCloud();
    for (const p of jobs) background(p);
  } catch (e) {
    L.e('cloud tick fail', e);
  }
}

/** Cron entry: run due jobs and wait for them (within function maxDuration). */
export async function runCronTick() {
  await getApp();
  if (!CLOUD) {
    sched.tickNow();
    return { ok: true, local: true };
  }
  const jobs = await sched.tickCloud();
  await Promise.allSettled(jobs);
  try {
    const app = await getApp();
    await app.store.flush();
  } catch {}
  try {
    await flushLogs();
  } catch {}
  return { ok: true, started: jobs.length };
}

// ============================================================ static / media (local mode)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
};

function serveStatic(req, res, pathname) {
  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }
  let rel;
  try {
    rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  if (!st.isFile()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': String(st.size),
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(file).on('error', () => res.end()).pipe(res);
}

function serveClipFileLocal(req, res, filePath) {
  let st;
  try {
    st = fs.statSync(filePath);
  } catch {
    sendJson(res, { ok: false, error: 'File nahi mili' }, 404);
    return;
  }
  const size = st.size;
  const range = req.headers.range;
  const baseHeaders = {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!m || (m[1] === '' && m[2] === '')) {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    let start;
    let end;
    if (m[1] === '') {
      const suffix = parseInt(m[2], 10);
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = parseInt(m[1], 10);
      end = m[2] === '' ? size - 1 : Math.min(size - 1, parseInt(m[2], 10));
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath, { start, end }).on('error', () => res.end()).pipe(res);
    return;
  }
  res.writeHead(200, { ...baseHeaders, 'Content-Length': String(size) });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).on('error', () => res.end()).pipe(res);
}

// ============================================================ API router

async function handleApi(app, req, res, url) {
  const { store, clips } = app;
  const p = url.pathname;
  const method = req.method || 'GET';

  const tickKeyOk = (p === '/api/tick' || p === '/api/cron') && tickAuthorized(req, url);
  const schedulerOk = p === '/api/cron' && schedulerRequest(req);

  // ---------------- auth
  if (p === '/api/diag/fb5' && method === 'GET') {
    try {
      const d = await diag2.diagFb5();
      sendJson(res, { ok: true, ...d });
    } catch (e) {
      sendJson(res, { ok: false, error: String(e && e.stack ? e.stack : e) });
    }
    return;
  }
  if (p === '/api/diag/fb4' && method === 'GET') {
    try {
      const d = await diag2.diagFb4();
      sendJson(res, { ok: true, ...d });
    } catch (e) {
      sendJson(res, { ok: false, error: String(e && e.stack ? e.stack : e) });
    }
    return;
  }
  if (p === '/api/diag/fb3' && method === 'GET') {
    try {
      const d = await diag2.diagFb3();
      sendJson(res, { ok: true, ...d });
    } catch (e) {
      sendJson(res, { ok: false, error: String(e && e.stack ? e.stack : e) });
    }
    return;
  }
  if (p === '/api/diag/fb2' && method === 'GET') {
    try {
      const d = await diag2.diagFb2();
      sendJson(res, { ok: true, ...d });
    } catch (e) {
      sendJson(res, { ok: false, error: String(e && e.stack ? e.stack : e) });
    }
    return;
  }
  if (p === '/api/diag/fb' && method === 'GET') {
    try {
      const d = await diag.diagFb();
      sendJson(res, { ok: true, ...d });
    } catch (e) {
      sendJson(res, { ok: false, error: String(e && e.stack ? e.stack : e) });
    }
    return;
  }
  if (p === '/api/config' && method === 'GET') {
    sendJson(res, {
      ok: true,
      cloud: CLOUD,
      passwordRequired: authConfig().required,
    });
    return;
  }
  if (p === '/api/login' && method === 'POST') {
    const body = await readJsonBody(req);
    const cfg = authConfig();
    if (!cfg.required) {
      sendJson(res, { ok: true });
      return;
    }
    const given = body && body.password != null ? String(body.password) : '';
    const ok = safeEq(crypto.createHash('sha256').update(given).digest('hex'),
      crypto.createHash('sha256').update(cfg.password).digest('hex'));
    if (!ok) {
      L.w('Login fail (galat password)');
      sendJson(res, { ok: false, unauthorized: true, wrongPassword: true, error: 'Password galat hai' }, 401);
      return;
    }
    res.setHeader('Set-Cookie', authCookie(req, authToken(), 30 * 24 * 3600));
    L.i('Login OK');
    sendJson(res, { ok: true });
    return;
  }
  if (p === '/api/logout' && method === 'POST') {
    res.setHeader('Set-Cookie', authCookie(req, '', 0));
    sendJson(res, { ok: true });
    return;
  }
  if (!tickKeyOk && !schedulerOk && !isAuthed(req)) {
    sendJson(res, { ok: false, unauthorized: true, error: 'Login karo' }, 401);
    return;
  }

  // ---------------- scheduled tick (vercel.json schedules -> path /api/cron)
  if (p === '/api/cron' && (method === 'GET' || method === 'POST')) {
    const r = await runCronTick();
    sendJson(res, r);
    return;
  }

  // ---------------- tick (manual / external cron)
  if (p === '/api/tick' && (method === 'GET' || method === 'POST')) {
    if (!CLOUD) {
      sched.tickNow();
      sendJson(res, { ok: true, cloud: false });
      return;
    }
    const jobs = await sched.tickCloud();
    for (const j of jobs) background(j);
    sendJson(res, { ok: true, cloud: true, started: jobs.length });
    return;
  }

  // ---------------- state
  if (p === '/api/state' && method === 'GET') {
    if (CLOUD) {
      const resume = url.searchParams.get('resume') === '1';
      if (resume) {
        await store.reload({ fresh: true });
      } else if (store.active || store.ytActive) {
        await store.ensureFresh(120000, { fresh: true });
      }
      if (resume) {
        sched.resumeState();
        background(store.flush());
      }
      if (sched.hasDueWork()) background(cloudTickBackground());
    } else if (url.searchParams.get('resume') === '1') {
      sched.resumeState();
    }
    sendJson(res, payload(app, { ok: true }));
    return;
  }

  // ---------------- logs
  if (p === '/api/logs' && method === 'GET') {
    if (CLOUD) {
      try {
        await flushLogs();
      } catch {}
      let text = L.recent();
      if (!text) {
        try {
          const persisted = await app.storage.readText(LOG_KEY, { useCache: true });
          if (persisted) text = persisted;
        } catch {}
      }
      sendJson(res, {
        ok: true,
        text,
        size: L.size(),
        file: L.filePath(),
        tag: L.TAG,
      });
      return;
    }
    sendJson(res, {
      ok: true,
      text: L.recent(),
      size: L.size(),
      file: L.filePath(),
      tag: L.TAG,
    });
    return;
  }
  if (p === '/api/logs/clear' && method === 'POST') {
    L.clear();
    if (CLOUD) {
      try {
        await flushLogs();
      } catch {}
    }
    sendJson(res, { ok: true });
    return;
  }
  if (p === '/api/logs/open' && method === 'POST') {
    L.i('Logs screen khula');
    sendJson(res, { ok: true });
    return;
  }

  // ---------------- filesystem browse (local only)
  if (p === '/api/fs/list' && method === 'GET') {
    if (CLOUD) {
      sendJson(res, { ok: false, error: 'Cloud me folder browse nahi hota — videos upload karo' });
      return;
    }
    const dir = url.searchParams.get('path') || '';
    sendJson(res, listDir(dir));
    return;
  }

  // ---------------- cloud library uploads
  if (p === '/api/upload' && method === 'POST') {
    if (!CLOUD) {
      sendJson(res, { ok: false, error: 'Upload sirf cloud mode me hai' }, 400);
      return;
    }
    try {
      const body = await readJsonBody(req);
      const { handleUpload } = await import('@vercel/blob/client');
      const jsonResponse = await handleUpload({
        request: toWebRequest(req),
        body,
        onBeforeGenerateToken: async (pathname, clientPayload, multipart) => {
          const pn = String(pathname || '');
          if (!pn.startsWith('reelpost/library/') || pn.includes('..') || pn.includes('//')) {
            throw new Error('Galat upload path');
          }
          return {
            allowedContentTypes: ['video/*', 'application/octet-stream'],
            maximumSizeInBytes: 2 * 1024 * 1024 * 1024,
            addRandomSuffix: false,
            allowOverwrite: false,
            cacheControlMaxAge: 60,
          };
        },
      });
      sendJson(res, jsonResponse);
    } catch (e) {
      L.e('Upload token fail', e);
      sendJson(res, { ok: false, error: errMsg(e) }, 400);
    }
    return;
  }
  if (p === '/api/library/add' && method === 'POST') {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = sched.addLibraryVideos(body.mode === 'yt' ? 'yt' : 'fb', body.files);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }

  // ---------------- clip studio
  if (p === '/api/clip/start' && method === 'POST') {
    const body = await readJsonBody(req);
    sendJson(res, await clips.start(body));
    return;
  }
  if (p === '/api/clip/status' && method === 'GET') {
    sendJson(res, await clips.getStatus());
    return;
  }
  if (p === '/api/clip/save' && method === 'POST') {
    const body = await readJsonBody(req);
    sendJson(res, await clips.save(body));
    return;
  }
  const fileM = /^\/api\/clip\/file\/(\d+)$/.exec(p);
  if (fileM && (method === 'GET' || method === 'HEAD')) {
    const index = parseInt(fileM[1], 10);
    const download = url.searchParams.get('download') === '1';
    let info;
    try {
      info = await clips.resolveFile(index, { download });
    } catch (e) {
      L.e('Clip file resolve fail', e);
      sendJson(res, { ok: false, error: 'File nahi mili' }, 502);
      return;
    }
    if (!info) {
      sendJson(res, { ok: false, error: 'File nahi mili' }, 404);
      return;
    }
    if (info.redirect) {
      res.writeHead(302, { Location: info.redirect, 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    serveClipFileLocal(req, res, info.file);
    return;
  }

  // ---------------- permanent URL video source
  if (p === '/api/url/scan' && method === 'POST') {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = await sched.selectUrlSource(body.mode === 'yt' ? 'yt' : 'fb', body.url);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }

  // ---------------- facebook
  if (p === '/api/fb/connect' && method === 'POST') {
    const body = await readJsonBody(req);
    const r = await sched.connectFb(body);
    sendJson(res, payload(app, r));
    return;
  }
  if (p === '/api/fb/select-page' && method === 'POST') {
    const body = await readJsonBody(req);
    if (CLOUD) await store.ensureFresh(15000, { fresh: true });
    const r = sched.selectPage(body.page || body);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === '/api/fb/disconnect' && method === 'POST') {
    if (CLOUD) await store.reload({ fresh: true });
    sched.disconnectFb();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, { ok: true }));
    return;
  }
  if (p === '/api/fb/toggle' && method === 'POST') {
    if (CLOUD) await store.reload({ fresh: true });
    const r = sched.toggleFb();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === '/api/fb/reset' && method === 'POST') {
    if (CLOUD) await store.reload({ fresh: true });
    sched.resetFb();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, { ok: true }));
    return;
  }
  if (p === '/api/fb/settings' && method === 'POST') {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = sched.saveFbSettings(body);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === '/api/fb/folder' && method === 'POST') {
    if (CLOUD) {
      sendJson(res, payload(app, { ok: false, toast: 'Cloud me videos upload karo (Folder picker nahi hai)' }));
      return;
    }
    const body = await readJsonBody(req);
    sendJson(res, payload(app, sched.selectFolder(body.path)));
    return;
  }

  // ---------------- youtube auto post
  if (p === '/api/yt/connect' && method === 'POST') {
    const body = await readJsonBody(req);
    const r = await sched.connectYt(body);
    sendJson(res, payload(app, r));
    return;
  }
  if (p === '/api/yt/privacy' && method === 'POST') {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = sched.setYtPrivacy(body.privacy);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === '/api/yt/disconnect' && method === 'POST') {
    if (CLOUD) await store.reload({ fresh: true });
    sched.disconnectYt();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, { ok: true }));
    return;
  }
  if (p === '/api/yt/toggle' && method === 'POST') {
    if (CLOUD) await store.reload({ fresh: true });
    const r = sched.toggleYt();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === '/api/yt/reset' && method === 'POST') {
    if (CLOUD) await store.reload({ fresh: true });
    sched.resetYt();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, { ok: true }));
    return;
  }
  if (p === '/api/yt/settings' && method === 'POST') {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = sched.saveYtSettings(body);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === '/api/yt/folder' && method === 'POST') {
    if (CLOUD) {
      sendJson(res, payload(app, { ok: false, toast: 'Cloud me videos upload karo (Folder picker nahi hai)' }));
      return;
    }
    const body = await readJsonBody(req);
    sendJson(res, payload(app, sched.selectYtFolder(body.path)));
    return;
  }

  sendJson(res, { ok: false, error: 'Not found' }, 404);
}

// ============================================================ node handler

export async function handleRequest(req, res) {
  let app;
  try {
    app = await getApp();
    const url = requestUrl(req);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(app, req, res, url);
      if (CLOUD) background(flushLogs());
      return;
    }
    if (!CLOUD && (req.method === 'GET' || req.method === 'HEAD')) {
      serveStatic(req, res, url.pathname);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (e) {
    L.e('HTTP handler error', e);
    if (res && !res.headersSent) sendJson(res, { ok: false, error: errMsg(e) }, 500);
    else {
      try {
        res.end();
      } catch {}
    }
  }
}

export { CLOUD };
