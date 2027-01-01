import fs from 'node:fs';
import path from 'node:path';
import { L } from './logger.js';
import { activityTime } from './util.js';

/** All state — FB + YT auto-post queues, config, log. Mirrors Android Store.java. */

const DEFAULTS = {
  // Facebook Page auth
  pageId: '',
  pageName: '',
  token: '',
  reelMode: true,

  // Folder + queue (FB)
  folderUri: '',
  folderName: '',
  cursor: 0,
  intervalMin: 300,
  nextAt: 0,
  active: false,

  // Caption
  titleTpl: '{title}',
  tagPool: '',
  allTags: true,
  tagsPer: 5,
  footer: '',
  maxCaption: 2100,

  // Runtime FB
  retries: 0,
  lastPostedName: '',
  lastPostedAt: 0,

  // YouTube auto-post
  ytClientId: '',
  ytClientSecret: '',
  ytRefreshToken: '',
  ytChannelName: '',
  ytChannelId: '',
  ytPrivacy: 'public',
  ytShortsMode: true,
  ytActive: false,
  ytNextAt: 0,
  ytCursor: 0,
  ytRetries: 0,
  ytPostedCount: 0,
  ytFolderUri: '',
  ytFolderName: '',

  // Last used URL video source (saved permanently until changed)
  fbUrlSource: '',
  ytUrlSource: '',
};

const PERSIST_FIELDS = [
  'pageId', 'pageName', 'token', 'reelMode',
  'folderUri', 'folderName', 'cursor', 'intervalMin', 'nextAt', 'active',
  'titleTpl', 'tagPool', 'allTags', 'tagsPer', 'footer', 'maxCaption',
  'retries', 'lastPostedName', 'lastPostedAt',
  'ytClientId', 'ytClientSecret', 'ytRefreshToken', 'ytChannelName', 'ytChannelId',
  'ytPrivacy', 'ytShortsMode', 'ytActive', 'ytNextAt', 'ytCursor', 'ytRetries',
  'ytPostedCount', 'ytFolderUri', 'ytFolderName',
  'fbUrlSource', 'ytUrlSource',
];

function videoFromState(x) {
  const v = {
    uri: x && x.u ? String(x.u) : '',
    docId: x && x.d ? String(x.d) : '',
    name: x && x.n ? String(x.n) : '',
    postedAt: Number(x && x.p) || 0,
    asVideo: !!(x && x.av),
  };
  if (x && x.uk && x.ui) {
    v.urlKind = String(x.uk);
    v.urlId = String(x.ui);
  }
  if (x && Number(x.pa) > 0) v.publishedAt = Number(x.pa);
  return v;
}

function videoToState(v) {
  const o = {
    u: v.uri, d: v.docId, n: v.name, p: v.postedAt, av: !!v.asVideo,
  };
  if (v.urlKind && v.urlId) {
    o.uk = v.urlKind;
    o.ui = v.urlId;
  }
  if (Number(v.publishedAt) > 0) o.pa = Number(v.publishedAt);
  return o;
}

export function loadBundledTags(assetsDir) {
  let sb = '';
  try {
    const raw = fs.readFileSync(path.join(assetsDir, 'hashtags.txt'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      if (sb) sb += ' ';
      sb += t;
    }
  } catch {}
  return sb;
}

export class Store {
  constructor({ dataDir, assetsDir, storage }) {
    this.dataDir = dataDir;
    this.assetsDir = assetsDir;
    this.storage = storage;
    this.cloud = !!(storage && storage.cloud);
    for (const [k, v] of Object.entries(DEFAULTS)) this[k] = v;
    this.videos = [];
    this.ytVideos = [];
    this.log = [];
    this._dirty = false;
    this._saving = null;
    this._saveTimer = null;
    this.lastSyncAt = 0;
  }

  async init() {
    try {
      const o = await this.storage.readState();
      if (o) this.applyStateObject(o);
      this.lastSyncAt = Date.now();
    } catch (e) {
      try {
        L.e('Store.load fail', e);
      } catch {}
    }
    if (!this.tagPool || !String(this.tagPool).trim()) {
      const bundled = bundledTags(this.assetsDir);
      this.tagPool = bundled || 'viral, trending, reels, fyp, foryou';
    }
  }

  applyStateObject(o) {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(DEFAULTS)) this[k] = v;
    this.videos = Array.isArray(o.videos) ? o.videos.map(videoFromState) : [];
    this.ytVideos = Array.isArray(o.ytVideos) ? o.ytVideos.map(videoFromState) : [];
    this.log = Array.isArray(o.log) ? o.log.map(String) : [];
    for (const f of PERSIST_FIELDS) {
      if (o[f] !== undefined && o[f] !== null) {
        if (typeof DEFAULTS[f] === 'boolean') this[f] = !!o[f];
        else if (typeof DEFAULTS[f] === 'number') this[f] = Number(o[f]) || 0;
        else this[f] = String(o[f]);
      }
    }
    if (!this.tagPool || !String(this.tagPool).trim()) {
      const bundled = bundledTags(this.assetsDir);
      this.tagPool = bundled || 'viral, trending, reels, fyp, foryou';
    }
  }

  // ---- FB helpers

  current() {
    while (this.cursor < this.videos.length && this.videos[this.cursor].postedAt > 0) this.cursor++;
    if (this.cursor >= 0 && this.cursor < this.videos.length) return this.videos[this.cursor];
    return null;
  }

  postedCount() {
    let n = 0;
    for (const v of this.videos) if (v.postedAt > 0) n++;
    return n;
  }

  configured() {
    return !!(this.pageId && String(this.pageId).trim() && this.token && String(this.token).trim());
  }

  confirmPosted(idx, videoId) {
    if (idx < 0 || idx >= this.videos.length) return;
    const v = this.videos[idx];
    v.postedAt = Date.now();
    this.lastPostedName = v.name;
    this.lastPostedAt = v.postedAt;
    if (this.cursor <= idx) this.cursor = idx + 1;
    this.retries = 0;
    this.addLog(`POSTED: ${v.name}  -> id ${videoId}`);
    this.save();
  }

  resetQueue() {
    for (const v of this.videos) v.postedAt = 0;
    this.cursor = 0;
    this.retries = 0;
    this.addLog('Queue reset');
    this.save();
  }

  // ---- YT helpers

  ytCurrent() {
    while (this.ytCursor < this.ytVideos.length && this.ytVideos[this.ytCursor].postedAt > 0) this.ytCursor++;
    if (this.ytCursor >= 0 && this.ytCursor < this.ytVideos.length) return this.ytVideos[this.ytCursor];
    return null;
  }

  ytPostedCountNow() {
    let n = 0;
    for (const v of this.ytVideos) if (v.postedAt > 0) n++;
    return n;
  }

  ytConfigured() {
    return !!(this.ytClientId && String(this.ytClientId).trim()
      && this.ytClientSecret && String(this.ytClientSecret).trim()
      && this.ytRefreshToken && String(this.ytRefreshToken).trim());
  }

  ytConfirmPosted(idx, videoId) {
    if (idx < 0 || idx >= this.ytVideos.length) return;
    const v = this.ytVideos[idx];
    v.postedAt = Date.now();
    if (this.ytCursor <= idx) this.ytCursor = idx + 1;
    this.ytRetries = 0;
    this.ytPostedCount++;
    this.addLog(`YT POSTED: ${v.name} -> id ${videoId}`);
    this.save();
  }

  ytResetQueue() {
    for (const v of this.ytVideos) v.postedAt = 0;
    this.ytCursor = 0;
    this.ytRetries = 0;
    this.addLog('YT queue reset');
    this.save();
  }

  addLog(msg) {
    const t = activityTime();
    this.log.unshift(`${t}  ${msg}`);
    while (this.log.length > 300) this.log.pop();
    try {
      L.i('[activity] ' + msg);
    } catch {}
  }

  // ---- persistence

  serialize() {
    const o = {
      videos: this.videos.map(videoToState),
      ytVideos: this.ytVideos.map(videoToState),
      log: this.log,
    };
    for (const f of PERSIST_FIELDS) o[f] = this[f];
    return o;
  }

  /** Queue a save. Local mode writes sync; cloud mode writes async (awaited by flush()). */
  save() {
    this._dirty = true;
    if (!this.cloud) {
      // local: write synchronously right now (same behaviour as before)
      while (this._dirty) {
        this._dirty = false;
        try {
          const r = this.storage.writeState(this.serialize());
          if (r && typeof r.catch === 'function') r.catch(() => {});
        } catch (e) {
          try {
            L.e('Store.save fail', e);
          } catch {}
        }
      }
      return;
    }
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      if (this._dirty && !this._saving) this._saving = this._drain();
    }, 120);
    if (this._saveTimer.unref) this._saveTimer.unref();
  }

  async _drain() {
    try {
      while (this._dirty) {
        this._dirty = false;
        const snapshot = this.serialize();
        try {
          await this.storage.writeState(snapshot);
          this.lastSyncAt = Date.now();
        } catch (e) {
          try {
            L.e('Store.save fail', e);
          } catch {}
        }
      }
    } finally {
      this._saving = null;
    }
  }

  /** Wait until all queued saves are written to storage. */
  async flush() {
    if (!this.cloud) return;
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
      if (this._dirty && !this._saving) this._saving = this._drain();
    }
    while (this._saving) {
      try {
        await this._saving;
      } catch {}
    }
    if (this._dirty && !this._saving) this._saving = this._drain();
    while (this._saving) {
      try {
        await this._saving;
      } catch {}
    }
  }

  /** Cloud: re-read state from storage. `fresh:true` bypasses CDN cache (use before mutations). */
  async reload({ fresh = true } = {}) {
    if (!this.cloud) return;
    await this.flush();
    try {
      const o = await this.storage.readState({ useCache: !fresh });
      if (o) this.applyStateObject(o);
      this.lastSyncAt = Date.now();
    } catch (e) {
      try {
        L.w('Store.reload fail: ' + (e && e.message ? e.message : e));
      } catch {}
    }
  }

  async ensureFresh(maxAgeMs, { fresh = true } = {}) {
    if (!this.cloud) return;
    if (Date.now() - this.lastSyncAt <= maxAgeMs) return;
    await this.reload({ fresh });
  }
}

function bundledTags(assetsDir) {
  try {
    return loadBundledTags(assetsDir);
  } catch {
    return '';
  }
}

export function loadStateForClient(s, captionPool, helpers) {
  const fbLog = s.log.slice(0, 30).join('\n');
  let ytLog = '';
  let shown = 0;
  for (let i = 0; i < s.log.length && shown < 20; i++) {
    const line = s.log[i];
    if (line.toLowerCase().includes('yt')) {
      ytLog += (ytLog ? '\n' : '') + line;
      shown++;
    }
  }
  return {
    configured: s.configured(),
    ytConfigured: s.ytConfigured(),
    pageId: s.pageId,
    pageName: s.pageName,
    active: !!s.active,
    nextAt: s.nextAt,
    nextAtText: helpers.fmtTime(s.nextAt),
    videosCount: s.videos.length,
    postedCount: s.postedCount(),
    cursor: s.cursor,
    reelMode: !!s.reelMode,
    intervalMin: s.intervalMin,
    maxCaption: s.maxCaption,
    tagCount: captionPool(s).length,
    folderName: s.folderName || '',
    fbLogText: fbLog || 'Abhi tak kuch nahi.',
    log: s.log.slice(0, 60),
    ytActive: !!s.ytActive,
    ytNextAt: s.ytNextAt,
    ytNextAtText: helpers.fmtTime(s.ytNextAt),
    ytVideosCount: s.ytVideos.length,
    ytPostedCount: s.ytPostedCountNow(),
    ytCursor: s.ytCursor,
    ytPrivacy: s.ytPrivacy || 'public',
    ytShortsMode: !!s.ytShortsMode,
    ytChannelName: s.ytChannelName || '',
    ytChannelId: s.ytChannelId || '',
    ytFolderName: s.ytFolderName || '',
    ytLogText: ytLog || 'Abhi tak koi YT activity nahi.',
    fbUrlSource: s.fbUrlSource || '',
    ytUrlSource: s.ytUrlSource || '',
  };
}
