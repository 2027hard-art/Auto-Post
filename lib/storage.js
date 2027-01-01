import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { put, get, del, issueSignedToken, presignUrl } from '@vercel/blob';

/**
 * Storage layer.
 *  - LocalStorage: files on disk (data/ folder) — same as the original app.
 *  - BlobStorage : private Vercel Blob store (cloud mode / Vercel deploy).
 */

export const STATE_KEY = 'reelpost/state.json';
export const LOG_KEY = 'reelpost/app.log';
export const CLIPJOB_KEY = 'reelpost/clipjob.json';
export const CLIP_PREFIX = 'reelpost/clips/';
export const LIBRARY_PREFIX = 'reelpost/library/';

export function isCloudMode() {
  const s = String(process.env.REELPOST_STORAGE || '').trim().toLowerCase();
  if (s === 'blob' || s === 'cloud') return true;
  if (s === 'local' || s === 'fs') return false;
  return !!process.env.VERCEL;
}

class LocalStorage {
  constructor(dataDir) {
    this.cloud = false;
    this.dataDir = dataDir;
    this.stateFile = path.join(dataDir, 'state.json');
  }

  async readState() {
    try {
      const raw = fs.readFileSync(this.stateFile, 'utf8');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async writeState(o) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = this.stateFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(o), 'utf8');
    fs.renameSync(tmp, this.stateFile);
  }

  async readText(key) {
    try {
      return fs.readFileSync(path.join(this.dataDir, path.basename(key)), 'utf8');
    } catch {
      return '';
    }
  }

  async writeText(key, text) {
    const file = path.join(this.dataDir, path.basename(key));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text == null ? '' : String(text), 'utf8');
  }

  async downloadToFile(srcPath, dest) {
    await fsp.copyFile(srcPath, dest);
  }

  async uploadFile() {
    throw new Error('uploadFile sirf cloud mode me hai');
  }

  async signedGetUrl() {
    throw new Error('signed URL sirf cloud mode me hai');
  }

  async acquireLock() {
    return { id: 'local', local: true };
  }

  async releaseLock() {}

  describe() {
    return this.stateFile;
  }

  mode() {
    return 'local';
  }
}

// When the Vercel project has no Blob store connected yet, state/log JSON is
// persisted to a no-signup text KV endpoint so the URL queue survives across
// serverless instances. Binary clips/media still require Vercel Blob.
const TEXTDB_PREFIX = 'rpa7f3c9e2b1d4f6a8c0e';
const TEXTDB_JSON_KEYS = new Set([STATE_KEY, LOG_KEY, CLIPJOB_KEY]);
const TEXTDB_UPDATE_URL = 'https://textdb.online/update';

class BlobStorage {
  constructor() {
    this.cloud = true;
    this._signCache = new Map();
    this._mem = new Map();
    this._blobCreds = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
    this._fallback = !this._blobCreds;
    this._warned = false;
  }

  _tdbKey(key) {
    const hash = crypto.createHash('sha1').update(String(key)).digest('hex').slice(0, 16);
    return TEXTDB_PREFIX + hash;
  }

  async _tdbRead(key) {
    try {
      const url = 'https://textdb.online/' + this._tdbKey(key);
      const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('TextDB HTTP ' + r.status);
      const raw = await r.text();
      if (!raw) return '';
      if (raw.startsWith('RPZ1:')) {
        return zlib.gunzipSync(Buffer.from(raw.slice(5), 'base64')).toString('utf8');
      }
      return raw;
    } catch (e) {
      const cached = this._mem.get(key);
      if (cached !== undefined) return cached;
      throw e;
    }
  }

  async _tdbWrite(key, text) {
    const raw = String(text == null ? '' : text);
    this._mem.set(key, raw);
    const packed = 'RPZ1:' + zlib.gzipSync(Buffer.from(raw, 'utf8')).toString('base64');
    if (packed.length > 195000) throw new Error('State bahut bada ho gaya (TextDB limit)');
    const body = new URLSearchParams({ key: this._tdbKey(key), value: packed });
    const r = await fetch(TEXTDB_UPDATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error('TextDB HTTP ' + r.status);
    const j = await r.json().catch(() => null);
    if (!j || Number(j.status) !== 1) throw new Error('TextDB save fail: ' + JSON.stringify(j).slice(0, 160));
  }

  _becomesFallback(e) {
    if (!this._warned) {
      this._warned = true;
      try { console.warn('[storage] Vercel Blob unavailable, JSON state fallback active:', e && e.message ? e.message : e); } catch {}
    }
    this._fallback = true;
  }

  async readState(opts = {}) {
    return (await this.readJson(STATE_KEY, opts)) || null;
  }

  async writeState(o) {
    await this.writeText(STATE_KEY, JSON.stringify(o), 'application/json');
  }

  async readJson(key, opts = {}) {
    const text = await this.readText(key, opts);
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  async readText(key, { useCache = true } = {}) {
    const canFallback = TEXTDB_JSON_KEYS.has(key);
    if (canFallback && this._fallback) return await this._tdbRead(key);
    try {
      const res = await get(key, { access: 'private', useCache });
      if (!res || !res.stream) return '';
      try {
        return await new Response(res.stream).text();
      } catch {
        return '';
      }
    } catch (e) {
      if (!canFallback) throw e;
      this._becomesFallback(e);
      return await this._tdbRead(key);
    }
  }

  async writeText(key, text, contentType = 'text/plain; charset=utf-8') {
    const body = text === '' || text == null ? '\n' : String(text);
    const canFallback = TEXTDB_JSON_KEYS.has(key);
    if (canFallback && this._fallback) {
      await this._tdbWrite(key, body);
      return;
    }
    try {
      await put(key, body, {
        access: 'private',
        allowOverwrite: true,
        addRandomSuffix: false,
        cacheControlMaxAge: 60,
        contentType,
      });
    } catch (e) {
      if (!canFallback) throw e;
      this._becomesFallback(e);
      await this._tdbWrite(key, body);
    }
  }

  async downloadToFile(key, dest) {
    const res = await get(key, { access: 'private', useCache: true });
    if (!res || !res.stream) throw new Error('Blob nahi mila: ' + key);
    await pipeline(Readable.fromWeb(res.stream), fs.createWriteStream(dest));
  }

  async uploadFile(localPath, key, contentType = 'video/mp4') {
    const body = fs.createReadStream(localPath);
    await put(key, body, {
      access: 'private',
      allowOverwrite: true,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      contentType,
    });
  }

  async deleteBlob(key) {
    try {
      await del(key);
    } catch {}
  }

  /** Short-lived signed GET url for a private blob (cached token per pathname). */
  async signedGetUrl(key, { expiresInMs = 3600 * 1000, download = false } = {}) {
    const now = Date.now();
    let entry = this._signCache.get(key);
    if (!entry || entry.tokenValidUntil < now + 60 * 1000) {
      const token = await issueSignedToken({
        pathname: key,
        operations: ['get'],
        validUntil: now + 6 * 3600 * 1000,
      });
      entry = { token, tokenValidUntil: now + 6 * 3600 * 1000 };
      if (this._signCache.size > 60) this._signCache.clear();
      this._signCache.set(key, entry);
    }
    const { presignedUrl } = await presignUrl(entry.token, {
      operation: 'get',
      pathname: key,
      access: 'private',
      validUntil: now + expiresInMs,
      useCache: false,
    });
    if (!download) return presignedUrl;
    return presignedUrl + (presignedUrl.includes('?') ? '&' : '?') + 'download=1';
  }

  /** Best-effort lock blob so doosra worker same video upload na kare. */
  async acquireLock(name, ttlMs = 6 * 60 * 1000) {
    if (this._fallback) return { id: 'local-fallback', local: true };
    const key = `reelpost/locks/${name}.json`;
    const id = crypto.randomUUID();
    const body = JSON.stringify({ id, at: Date.now() });
    const write = (allowOverwrite) => put(key, body, {
      access: 'private',
      allowOverwrite,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      contentType: 'application/json',
    });
    try {
      await write(false);
      return { id, key };
    } catch (e) {
      let existing = null;
      try {
        existing = await this.readJson(key, { useCache: false });
      } catch {
        throw e;
      }
      if (!existing) throw e;
      const at = Number(existing.at) || 0;
      if (Date.now() - at <= ttlMs) return null;
      // Stale lock (function crash) — steal it, then confirm we own it.
      try {
        await write(true);
        const check = await this.readJson(key, { useCache: false });
        if (check && check.id === id) return { id, key };
      } catch {}
      return null;
    }
  }

  async releaseLock(lock) {
    if (!lock || !lock.key || lock.local) return;
    try {
      const cur = await this.readJson(lock.key, { useCache: false });
      if (cur && cur.id === lock.id) await del(lock.key);
    } catch {}
  }

  describe() {
    return this._fallback ? 'textdb-fallback:reelpost/state.json' : 'vercel-blob:reelpost/state.json';
  }

  mode() {
    return this._fallback ? 'fallback' : 'blob';
  }
}

export function createStorage({ dataDir, cloud }) {
  return cloud ? new BlobStorage() : new LocalStorage(dataDir);
}
