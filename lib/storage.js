import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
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
}

class BlobStorage {
  constructor() {
    this.cloud = true;
    this._signCache = new Map();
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
    const res = await get(key, { access: 'private', useCache });
    if (!res || !res.stream) return '';
    try {
      return await new Response(res.stream).text();
    } catch {
      return '';
    }
  }

  async writeText(key, text, contentType = 'text/plain; charset=utf-8') {
    // Blob put rejects an empty body, so a cleared log is stored as one newline.
    const body = text === '' || text == null ? '\n' : String(text);
    await put(key, body, {
      access: 'private',
      allowOverwrite: true,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      contentType,
    });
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
    if (!lock || !lock.key) return;
    try {
      const cur = await this.readJson(lock.key, { useCache: false });
      if (cur && cur.id === lock.id) await del(lock.key);
    } catch {}
  }

  describe() {
    return 'vercel-blob:reelpost/state.json';
  }
}

export function createStorage({ dataDir, cloud }) {
  return cloud ? new BlobStorage() : new LocalStorage(dataDir);
}
