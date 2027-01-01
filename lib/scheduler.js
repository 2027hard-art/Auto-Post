import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { L } from './logger.js';
import * as graph from './graph.js';
import * as ytApi from './youtube-api.js';
import * as caption from './caption.js';
import * as media from './media.js';
import { fmtTime, alarmTime } from './util.js';
import { scanFolder } from './folders.js';
import * as urlsource from './urlsource.js';
import * as ytdlp from './ytdlp.js';

/**
 * Web replacement for Android's AlarmManager + Sched + AlarmReceiver +
 * UploadService (FB) + YouTubeUploadService (YT).
 * Everything runs in-process on a 1s tick; state lives in Store.
 */

let s = null;
let fbBusy = false;
let ytBusy = false;
let watchdogTimer = null;
let tickTimer = null;
let storage = null;
let cloud = false;
let tmpBase = '';

const FB_RETRY_MS = 10 * 60 * 1000;
const YT_RETRY_MS = 10 * 60 * 1000;
const MAX_RETRIES = 5;
const WD_INTERVAL_MS = 30 * 60 * 1000;
function intervalMs() {
  return Math.max(1, Number(s.intervalMin) || 300) * 60000;
}

// ------------------------------------------------------------ arming

export function armFb(at) {
  let t = Number(at) || 0;
  if (t < Date.now() + 2000) t = Date.now() + 2000;
  L.i('Alarm set: ' + alarmTime(t));
}

export function armYt(at) {
  let t = Number(at) || 0;
  if (t < Date.now() + 2000) t = Date.now() + 2000;
  L.i('Alarm set: ' + alarmTime(t));
}

export function cancelFb() {
  L.i('Alarm cancel (FB)');
}

export function cancelYt() {
  L.i('Alarm cancel (YT)');
}

// ------------------------------------------------------------ resume / boot

/**
 * Mirrors MainActivity.onResume(): if active + configured and the alarm time
 * has passed, push it 60s ahead and log "Alarm wapas set kiya"; then re-arm.
 */
export function resumeState() {
  if (!s) return;
  const now = Date.now();
  if (s.active && s.configured()) {
    if (s.nextAt <= now) {
      const at = now + 60000;
      s.nextAt = at;
      s.save();
      s.addLog('Alarm wapas set kiya');
      s.save();
    }
    armFb(s.nextAt);
  }
  if (s.ytActive && s.ytConfigured()) {
    if (s.ytNextAt <= now) {
      const at = now + 60000;
      s.ytNextAt = at;
      s.save();
      s.addLog('YT alarm wapas set kiya');
      s.save();
    }
    armYt(s.ytNextAt);
  }
}

// ------------------------------------------------------------ FB toggle / settings

export function toggleFb() {
  if (s.active) {
    s.active = false;
    s.nextAt = 0;
    s.save();
    cancelFb();
    s.addLog('STOP (user ne band kiya)');
    s.save();
    return { ok: true };
  }
  if (!s.configured()) return { ok: false, toast: 'Pehle Page connect karo' };
  if (s.videos.length === 0) return { ok: false, toast: 'Pehle source chuno (Folder, upload ya URL)' };
  if (s.current() === null) return { ok: false, toast: 'Queue khatam — nayi video scan karo ya Reset karo' };
  const at = Date.now() + 60000;
  s.active = true;
  s.nextAt = at;
  s.addLog('START — pehla upload ' + fmtTime(at));
  s.save();
  armFb(at);
  return { ok: true, toast: 'Chalu! Band karne tak chalta rahega.' };
}

export function toggleYt() {
  if (s.ytActive) {
    L.i('YT STOP dabaya');
    s.ytActive = false;
    s.ytNextAt = 0;
    s.save();
    cancelYt();
    s.addLog('YT STOP (user ne band kiya)');
    s.save();
    return { ok: true };
  }
  if (!s.ytConfigured()) return { ok: false, toast: 'Pehle Channel connect karo' };
  if (s.ytVideos.length === 0) return { ok: false, toast: 'Pehle source chuno (Folder, upload ya URL)' };
  if (s.ytCurrent() === null) return { ok: false, toast: 'Queue khatam — nayi video scan karo ya Reset karo' };
  const at = Date.now() + 60000;
  L.i('YT START — pehla upload ' + fmtTime(at));
  s.ytActive = true;
  s.ytNextAt = at;
  s.addLog('YT START — pehla upload ' + fmtTime(at));
  s.save();
  armYt(at);
  return { ok: true, toast: 'Chalu! Band karne tak chalta rahega.' };
}

export function resetFb() {
  s.resetQueue();
}

export function resetYt() {
  s.ytResetQueue();
}

function parseInterval(hoursRaw) {
  const hs = hoursRaw == null ? '' : String(hoursRaw).trim();
  let hh = Number(hs);
  if (hs === '' || !Number.isFinite(hh)) return 300;
  if (hh <= 0) hh = 5;
  return Math.max(1, Math.round(hh * 60));
}

export function saveFbSettings({ hours, maxCaption, reelMode } = {}) {
  s.intervalMin = parseInterval(hours);
  const mc = maxCaption == null ? '' : String(maxCaption).trim();
  const n = parseInt(mc, 10);
  s.maxCaption = Number.isNaN(n) ? 2100 : n;
  s.reelMode = !!reelMode;
  s.save();
  if (s.active) {
    const at = Date.now() + intervalMs();
    s.nextAt = at;
    s.save();
    armFb(at);
  }
  return { ok: true, toast: 'Save ho gaya' };
}

export function saveYtSettings({ hours, shortsMode } = {}) {
  s.intervalMin = parseInterval(hours);
  s.ytShortsMode = !!shortsMode;
  s.save();
  L.i(`YT settings save: interval=${s.intervalMin}min, privacy=${s.ytPrivacy}, shorts=${s.ytShortsMode}`);
  if (s.ytActive) {
    const at = Date.now() + intervalMs();
    s.ytNextAt = at;
    s.save();
    armYt(at);
  }
  return { ok: true, toast: 'Save ho gaya' };
}

export function setYtPrivacy(privacy) {
  const p = String(privacy == null ? '' : privacy);
  if (p === 'public' || p === 'unlisted' || p === 'private') s.ytPrivacy = p;
  return { ok: true };
}

export function disconnectFb() {
  s.pageId = '';
  s.pageName = '';
  s.token = '';
  s.save();
}

export function disconnectYt() {
  s.ytClientId = '';
  s.ytClientSecret = '';
  s.ytRefreshToken = '';
  s.ytChannelName = '';
  s.ytChannelId = '';
  s.save();
}

export function selectPage(page) {
  const name = page && page.name != null ? String(page.name) : '';
  s.pageId = page && page.id != null ? String(page.id) : '';
  s.token = page && page.token != null ? String(page.token) : '';
  s.pageName = name;
  s.addLog('Page connected: ' + name);
  s.save();
  return { ok: true, toast: 'Connected: ' + name };
}

// ------------------------------------------------------------ folder selection

export function selectFolder(rootPath) {
  if (cloud) return { ok: false, toast: 'Cloud me folder picker nahi — videos upload karo' };
  const scan = scanFolder(rootPath);
  if (!scan.ok) return { ok: false, toast: scan.error || 'Folder read nahi hua' };
  const count = scan.videos.length;
  s.videos = scan.videos.map((v) => ({
    uri: v.uri, docId: v.docId, name: v.name, postedAt: 0, asVideo: false,
  }));
  s.folderUri = scan.root;
  s.folderName = folderDisplayName(scan.root);
  s.fbUrlSource = '';
  s.cursor = 0;
  s.addLog(count + ' video mile');
  s.save();
  return { ok: true, count, toast: count + ' video mil gayi' };
}

export function selectYtFolder(rootPath) {
  if (cloud) return { ok: false, toast: 'Cloud me folder picker nahi — videos upload karo' };
  const scan = scanFolder(rootPath);
  if (!scan.ok) return { ok: false, toast: scan.error || 'Folder read nahi hua' };
  const count = scan.videos.length;
  s.ytVideos = scan.videos.map((v) => ({
    uri: v.uri, docId: v.docId, name: v.name, postedAt: 0, asVideo: false,
  }));
  s.ytFolderUri = scan.root;
  s.ytFolderName = folderDisplayName(scan.root);
  s.ytUrlSource = '';
  s.ytCursor = 0;
  s.addLog('YT folder: ' + count + ' video mile');
  s.save();
  return { ok: true, count, toast: count + ' video mil gayi (YT)' };
}

function folderDisplayName(root) {
  try {
    const base = root.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
    return base || root;
  } catch {
    return root;
  }
}

/** Cloud: upload ki hui library videos queue me add karo. */
export function addLibraryVideos(mode, files) {
  const list = Array.isArray(files) ? files : [];
  const clean = [];
  for (const f of list) {
    if (!f || typeof f !== 'object') continue;
    const uri = f.pathname == null ? '' : String(f.pathname);
    const name = f.name == null ? '' : String(f.name);
    if (!uri || !name) continue;
    if (!uri.startsWith('reelpost/library/')) continue;
    clean.push({ uri, docId: uri, name, postedAt: 0, asVideo: false });
  }
  if (!clean.length) return { ok: false, toast: 'Koi video nahi mili' };
  const isYt = mode === 'yt';
  if (isYt) {
    s.ytVideos = s.ytVideos.concat(clean);
    s.ytCursor = Math.min(s.ytCursor, s.ytCursor);
    s.ytFolderUri = 'cloud://library';
    s.ytFolderName = 'Cloud library (' + s.ytVideos.length + ')';
    s.ytUrlSource = '';
    s.addLog('YT library: ' + clean.length + ' video add hui');
  } else {
    s.videos = s.videos.concat(clean);
    s.folderUri = 'cloud://library';
    s.folderName = 'Cloud library (' + s.videos.length + ')';
    s.fbUrlSource = '';
    s.addLog(clean.length + ' video library me add hui');
  }
  s.save();
  return { ok: true, count: clean.length, toast: clean.length + ' video queue me add ho gayi' };
}

// ------------------------------------------------------------ URL source

function urlEntryFromScan(v) {
  return {
    uri: v.uri,
    docId: v.urlKind + ':' + v.urlId,
    name: v.name,
    postedAt: 0,
    asVideo: false,
    urlKind: v.urlKind,
    urlId: v.urlId,
    publishedAt: Number(v.publishedAt) || 0,
  };
}

function urlVideoKey(v) {
  if (!v || !v.urlKind || !v.urlId) return '';
  return String(v.urlKind) + ':' + String(v.urlId);
}

function firstUnpostedIndex(arr) {
  for (let i = 0; i < arr.length; i++) {
    if (!(arr[i] && arr[i].postedAt > 0)) return i;
  }
  return arr.length;
}

/**
 * Merge a fresh oldest-first URL scan into an existing queue without touching
 * posted status. Existing items keep their object/identity; newly discovered
 * items are inserted at their chronological place, so a later full scan
 * (e.g. after adding FB cookies) can add older videos before already-posted
 * ones. Returns { items, added }.
 */
export function mergeUrlQueue(existing, freshList) {
  const old = Array.isArray(existing) ? existing : [];
  const byKey = new Map();
  for (const v of old) {
    const k = urlVideoKey(v);
    if (k) byKey.set(k, v);
  }
  const addedKeys = new Set();
  const seen = new Set();
  const merged = [];
  for (const fresh of freshList) {
    const k = urlVideoKey(fresh);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const prev = byKey.get(k);
    if (prev) {
      // Fill metadata that older saved entries may not have yet.
      if (!prev.name || /^Facebook video |^YouTube video /.test(prev.name)) {
        if (fresh.name) prev.name = fresh.name;
      }
      if (!prev.uri && fresh.uri) prev.uri = fresh.uri;
      if (!prev.publishedAt && fresh.publishedAt) prev.publishedAt = fresh.publishedAt;
      merged.push(prev);
    } else {
      addedKeys.add(k);
      merged.push(fresh);
    }
  }
  // Keep any old entries missing from this scan (e.g. scan was truncated or a
  // video became temporarily unavailable) so nothing already queued is lost.
  for (const v of old) {
    const k = urlVideoKey(v);
    if (k && seen.has(k)) continue;
    if (k) {
      if (seen.has(k)) continue;
      seen.add(k);
    }
    merged.push(v);
  }
  // Oldest first: known publish timestamps ascending; unknown timestamps keep
  // their relative order at the end.
  merged.sort((a, b) => {
    const pa = Number(a && a.publishedAt) || 0;
    const pb = Number(b && b.publishedAt) || 0;
    if (pa && pb) return pa - pb;
    if (pa && !pb) return -1;
    if (!pa && pb) return 1;
    return 0;
  });
  return { items: merged, added: addedKeys.size };
}

/**
 * Permanent URL source: YouTube channel, Facebook page or Facebook profile.
 * Scans the full public list (oldest first) and fills/replaces the module queue.
 * Re-scanning the same URL merges only newly found videos, preserving posted
 * status of existing ones.
 */
export async function selectUrlSource(mode, rawUrl, opts = {}) {
  const m = mode === 'yt' ? 'yt' : 'fb';
  const isYt = m === 'yt';
  L.i(`URL scan start (${m}): ${rawUrl}`);
  const scanOpts = isYt ? {} : {
    ...(opts || {}),
    fbToken: (opts && opts.fbToken) || s.token,
    fbPageId: (opts && opts.fbPageId) || s.pageId,
  };
  const scan = await urlsource.scanUrlSource(rawUrl, scanOpts);
  if (!scan.ok) {
    const msg = scan.error || 'URL scan fail';
    L.e('URL scan fail: ' + msg);
    s.addLog((isYt ? 'YT ' : '') + 'URL scan fail: ' + msg);
    s.save();
    return { ok: false, toast: msg };
  }
  const list = scan.videos.map(urlEntryFromScan);
  const sourceKey = 'url://' + scan.kind + '/' + encodeURIComponent(scan.sourceUrl);
  const curUri = isYt ? s.ytFolderUri : s.folderUri;
  const sameSource = String(curUri || '') === sourceKey;
  const label = scan.label || (scan.kind === 'youtube' ? 'YouTube channel' : 'Facebook page/profile');

  if (!list.length && !sameSource) {
    const msg = 'Is source me koi public video nahi mili.';
    s.addLog('URL: koi video nahi mili (' + scan.sourceUrl + ')');
    s.save();
    return { ok: false, toast: msg };
  }

  let added = 0;
  let replaced = false;
  let total = 0;
  if (sameSource) {
    const arr = isYt ? s.ytVideos : s.videos;
    const merged = mergeUrlQueue(arr, list);
    added = merged.added;
    if (isYt) {
      s.ytVideos = merged.items;
      s.ytCursor = firstUnpostedIndex(s.ytVideos);
      s.ytFolderName = label;
    } else {
      s.videos = merged.items;
      s.cursor = firstUnpostedIndex(s.videos);
      s.folderName = label;
    }
    total = merged.items.length;
    if (added > 0) {
      s.addLog(`URL ${scan.sourceUrl}: ${added} nayi video add hui (total ${total})`);
    }
  } else {
    if (isYt) {
      s.ytVideos = list;
      s.ytCursor = 0;
      s.ytFolderUri = sourceKey;
      s.ytFolderName = label;
    } else {
      s.videos = list;
      s.cursor = 0;
      s.folderUri = sourceKey;
      s.folderName = label;
    }
    added = list.length;
    replaced = true;
    total = list.length;
    s.addLog(`URL ${scan.sourceUrl}: ${added} video mile (oldest first)`);
  }
  if (isYt) s.ytUrlSource = scan.sourceUrl;
  else s.fbUrlSource = scan.sourceUrl;
  s.save();

  let toast;
  if (replaced) toast = `🔗 ${added} video mili — oldest-first queue me add ho gayi`;
  else if (added > 0) toast = `🔗 ${added} nayi video add ho gayi (total ${total})`;
  else toast = 'Koi nayi video nahi mili — queue same hai';
  if (scan.truncated) {
    toast += '\n(Source bahut bada hai — pehle ' + total + ' videos scan hue' + (scan.warning ? '; ' + scan.warning : '') + ')';
  } else if (scan.warning) {
    toast += '\n(' + scan.warning + ')';
  }
  return {
    ok: true,
    count: added,
    total,
    replaced,
    truncated: !!scan.truncated,
    kind: scan.kind,
    toast,
  };
}

// ------------------------------------------------------------ FB connect

async function hasPermission(userToken, perm) {
  try {
    const r = await graph.get(graph.BASE + '/me/permissions?fields=permission,status'
      + '&access_token=' + graph.enc(userToken));
    const o = JSON.parse(r.raw);
    const d = o && o.data;
    if (!Array.isArray(d)) return false;
    for (const x of d) {
      if (x && String(x.permission) === perm && String(x.status) === 'granted') return true;
    }
  } catch {}
  return false;
}

export async function connectFb({ appId, appSecret, userToken } = {}) {
  const a = appId == null ? '' : String(appId).trim();
  const b = appSecret == null ? '' : String(appSecret).trim();
  const c = userToken == null ? '' : String(userToken).trim();
  if (!a || !b || !c) return { ok: false, toast: 'Teeno fields bharo' };

  let longToken = '';
  let err = null;
  try {
    const ex = await graph.exchange(a, b, c);
    try {
      const o = JSON.parse(ex.raw);
      longToken = o && o.access_token ? String(o.access_token) : '';
    } catch {
      longToken = '';
    }
    if (!longToken) err = 'Exchange fail: ' + ex.raw;
  } catch (e) {
    err = 'Exchange error: ' + e;
  }
  if (!longToken) {
    L.e('Connect fail: ' + err);
    return { ok: false, toast: err };
  }

  const [pages, hasManage, hasPublish] = await Promise.all([
    graph.myPages(longToken),
    hasPermission(longToken, 'pages_manage_posts'),
    hasPermission(longToken, 'publish_video'),
  ]);

  let list = null;
  try {
    const o = JSON.parse(pages.raw);
    const d = o && o.data;
    if (Array.isArray(d)) {
      list = d.map((p, i) => ({
        id: p && p.id != null ? String(p.id) : '',
        name: p && p.name != null ? String(p.name) : ('Page ' + i),
        token: p && p.access_token != null ? String(p.access_token) : '',
      }));
    }
  } catch {
    list = null;
  }

  const missing = [];
  if (!hasManage) missing.push('pages_manage_posts');
  if (!hasPublish) missing.push('publish_video');

  return { ok: true, pagesRaw: pages.raw, pages: list, missing };
}

// ------------------------------------------------------------ YT connect

export async function connectYt({ clientId, clientSecret, refreshToken } = {}) {
  const cid = clientId == null ? '' : String(clientId).trim();
  const csec = clientSecret == null ? '' : String(clientSecret).trim();
  const rtok = refreshToken == null ? '' : String(refreshToken).trim();
  if (!cid || !csec || !rtok) return { ok: false, toast: 'Teeno fields bharo' };
  const r = await ytApi.verify(cid, csec, rtok);
  if (r.ok) {
    s.ytClientId = cid;
    s.ytClientSecret = csec;
    s.ytRefreshToken = rtok;
    s.ytChannelName = r.channelName;
    s.ytChannelId = r.channelId;
    s.addLog('YT connected: ' + r.channelName);
    s.save();
    return { ok: true, toast: 'Connected: ' + r.channelName };
  }
  const message = (r.error || 'Unknown error') + '\n\n'
    + 'Check karo: Client ID, Secret, Refresh Token sahi hai aur YouTube Data API v3 enabled hai.';
  return { ok: false, dialog: { title: '⚠️ Connect fail', message } };
}

let cachedFfmpegDir = '';

function ytDlpFfmpegDir() {
  if (cachedFfmpegDir) return cachedFfmpegDir;
  try {
    const dir = path.join(tmpBase || os.tmpdir(), 'ffbin');
    fs.mkdirSync(dir, { recursive: true });
    const linkOne = (src, name) => {
      if (!src) return;
      try { fs.accessSync(src, fs.constants.X_OK); } catch { return; }
      const dst = path.join(dir, name);
      try { fs.rmSync(dst, { force: true }); } catch {}
      try {
        fs.symlinkSync(src, dst);
      } catch {
        try {
          fs.copyFileSync(src, dst);
          fs.chmodSync(dst, 0o755);
        } catch {}
      }
    };
    try { linkOne(media.ffmpegPath(), 'ffmpeg'); } catch {}
    try { linkOne(media.ffprobePath(), 'ffprobe'); } catch {}
    cachedFfmpegDir = dir;
  } catch {
    cachedFfmpegDir = '';
  }
  return cachedFfmpegDir;
}

// ------------------------------------------------------------ shared file helpers

/**
 * Local mode: returns the source file path if it exists and is readable.
 * Cloud mode: downloads the Blob to /tmp and returns { path, cleanup }.
 * Returns null if the source is not usable.
 */
async function usableSource(v) {
  if (!v || !v.uri) return null;
  if (v && v.urlKind && v.urlId) {
    const dir = path.join(tmpBase || os.tmpdir(), 'urlsrc');
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
    const base = `url_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const dest = path.join(dir, base + '.mp4');
    const cleanup = () => {
      try {
        for (const name of fs.readdirSync(dir)) {
          if (name === base + '.mp4' || name.startsWith(base + '.') || name.startsWith(base + '-')) {
            try { fs.rmSync(path.join(dir, name), { force: true }); } catch {}
          }
        }
      } catch {}
    };
    const url = v.uri || (v.urlKind === 'youtube'
      ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.urlId)
      : 'https://www.facebook.com/watch/?v=' + encodeURIComponent(v.urlId));
    try {
      const r = await ytdlp.downloadToFile(url, dest, {
        ffmpegDir: ytDlpFfmpegDir(),
        timeoutMs: 240000,
      });
      if (!r || !r.ok) {
        L.e(`URL download fail: ${v.name} -> ${r ? r.error : 'unknown'}`);
        cleanup();
        return null;
      }
      L.i(`URL downloaded: ${v.name} (${r.size} bytes)`);
      return { path: r.path, cleanup };
    } catch (e) {
      L.e('URL download threw: ' + v.name, e);
      cleanup();
      return null;
    }
  }
  if (storage && storage.cloud) {
    const dir = path.join(tmpBase || os.tmpdir(), 'src');
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
    const dest = path.join(dir, `src_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp4`);
    try {
      await storage.downloadToFile(v.uri, dest);
      return {
        path: dest,
        cleanup: () => {
          try {
            fs.rmSync(dest, { force: true });
          } catch {}
        },
      };
    } catch (e) {
      L.e('Blob download fail: ' + v.name, e);
      return null;
    }
  }
  try {
    const st = fs.statSync(v.uri);
    if (!st.isFile()) return null;
    fs.accessSync(v.uri, fs.constants.R_OK);
    return { path: v.uri, cleanup: () => {} };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ FB work

function isFbAuthError(err) {
  if (err == null) return false;
  const e = String(err).toLowerCase();
  return e.includes('code 190') || e.includes('code 102') || e.includes('code 200')
    || e.includes('pages_manage_posts') || e.includes('publish_video')
    || e.includes('oauth') || e.includes('access token')
    || e.includes('permission') || e.includes('session has expired');
}

function retryLaterFb(reason) {
  s.retries++;
  let at;
  if (s.retries >= MAX_RETRIES) {
    s.addLog('5 baar fail — video skip: ' + reason);
    if (s.cursor >= 0 && s.cursor < s.videos.length) {
      s.videos[s.cursor].postedAt = Date.now();
    }
    if (s.cursor < s.videos.length) s.cursor++;
    s.retries = 0;
    at = Date.now() + intervalMs();
  } else {
    at = Date.now() + FB_RETRY_MS;
  }
  s.nextAt = at;
  s.save();
  armFb(at);
}

export async function workFb() {
  L.i('UploadService.work START');
  try {
    if (!s.active || !s.configured()) {
      L.i('UploadService.work: inactive, abort');
      return;
    }
    const now = Date.now();
    const next = now + intervalMs();
    s.nextAt = next;
    s.save();
    armFb(next);

    let v = s.current();
    if (v == null) {
      s.active = false;
      s.addLog('Queue poori — sab videos upload ho gaye');
      s.save();
      L.i('UploadService: queue done');
      return;
    }
    L.i('UploadService: uploading ' + v.name);

    const src = await usableSource(v);
    if (!src) {
      s.addLog('Copy fail: ' + v.name);
      s.save();
      retryLaterFb('Video read nahi hui');
      L.e('UploadService: copy fail ' + v.name);
      return;
    }

    const f = src.path;
    try {
      let title = '';
      try {
        const an = await media.analyze(f, null);
        title = caption.autoTitle(an, v.name);
        L.i('UploadService: title = ' + title);
      } catch (t) {
        L.w('UploadService: analyze fail — ' + t);
      }

      const tags = caption.build(s, v.name, s.cursor);
      const cap = caption.joinTitleTags(s, title, tags);
      L.i('UploadService: caption len=' + cap.length);

      const asReel = s.reelMode && !v.asVideo;
      const vt = title.length > 100 ? title.slice(0, 100) : title;
      const idx = s.cursor;
      const r = asReel
        ? await graph.uploadReel(s.pageId, s.token, f, cap)
        : await graph.uploadVideo(s.pageId, s.token, f, vt, cap);

      if (r && r.ok) {
        s.confirmPosted(idx, r.id);
        s.save();
        L.i('UploadService: success id=' + r.id);
      } else {
        const err = r == null ? 'unknown' : (r.error || 'unknown');
        L.e('UploadService: upload fail -> ' + err);
        s.addLog('FAIL: ' + v.name + ' -> ' + err);
        if (isFbAuthError(err)) {
          s.active = false;
          s.nextAt = 0;
          s.save();
        } else {
          retryLaterFb(err);
        }
        s.save();
      }
    } finally {
      try {
        src.cleanup();
      } catch {}
    }
  } catch (t) {
    L.e('UploadService.work threw', t);
    try {
      s.addLog('Error: ' + t);
      s.save();
    } catch {}
  } finally {
    L.i('UploadService.work END');
    try {
      await s.flush();
    } catch {}
  }
}

// ------------------------------------------------------------ YT work

function isYtAuthError(err) {
  if (err == null) return false;
  const e = String(err).toLowerCase();
  return e.includes('invalid_grant') || e.includes('unauthorized')
    || e.includes('401') || e.includes('403')
    || e.includes('access_denied') || e.includes('invalid_client')
    || e.includes('refresh token');
}

function retryLaterYt(reason) {
  s.ytRetries++;
  let at;
  if (s.ytRetries >= MAX_RETRIES) {
    s.addLog('YT 5 fail — skip: ' + reason);
    if (s.ytCursor >= 0 && s.ytCursor < s.ytVideos.length) {
      s.ytVideos[s.ytCursor].postedAt = Date.now();
    }
    if (s.ytCursor < s.ytVideos.length) s.ytCursor++;
    s.ytRetries = 0;
    at = Date.now() + intervalMs();
  } else {
    at = Date.now() + YT_RETRY_MS;
  }
  s.ytNextAt = at;
  s.save();
  armYt(at);
}

export async function workYt() {
  L.i('YT UploadService.work START');
  try {
    if (!s.ytActive || !s.ytConfigured()) {
      L.i('YT work: inactive');
      return;
    }
    const now = Date.now();
    const next = now + intervalMs();
    s.ytNextAt = next;
    s.save();
    armYt(next);

    let v = s.ytCurrent();
    if (v == null) {
      s.ytActive = false;
      s.addLog('YT queue poori — sab videos upload ho gaye');
      s.save();
      return;
    }
    L.i('YT uploading ' + v.name);

    const src = await usableSource(v);
    if (!src) {
      s.addLog('YT copy fail: ' + v.name);
      s.save();
      retryLaterYt('Video read nahi hui');
      return;
    }

    const f = src.path;
    try {
      let title = '';
      try {
        const an = await media.analyze(f, null);
        title = caption.autoTitle(an, v.name);
        L.i('YT title = ' + title);
      } catch (t) {
        L.w('YT analyze fail — ' + t);
      }

      const tags = caption.build(s, v.name, s.ytCursor);
      let cap = caption.joinTitleTags(s, title, tags);
      let ytTitle = !title ? 'Short' : title;
      if (s.ytShortsMode) {
        if (!ytTitle.toLowerCase().includes('#shorts')) {
          if (ytTitle.length + 8 <= 100) ytTitle = ytTitle + ' #Shorts';
        }
        if (!cap.toLowerCase().includes('#shorts')) {
          cap = cap + '\n\n#Shorts';
        }
      }
      if (ytTitle.length > 100) ytTitle = ytTitle.slice(0, 100);
      L.i('YT title len=' + ytTitle.length + ' caption len=' + cap.length);

      const privacy = s.ytPrivacy == null || s.ytPrivacy === '' ? 'public' : s.ytPrivacy;
      const idx = s.ytCursor;
      const r = await ytApi.upload(s.ytClientId, s.ytClientSecret, s.ytRefreshToken, f, ytTitle, cap, privacy);

      if (r && r.ok) {
        s.ytConfirmPosted(idx, r.videoId);
        s.save();
        L.i('YT success id=' + r.videoId);
      } else {
        const err = r == null ? 'unknown' : (r.error || 'unknown');
        L.e('YT fail -> ' + err);
        s.addLog('YT FAIL: ' + v.name + ' -> ' + err);
        if (isYtAuthError(err)) {
          s.ytActive = false;
          s.ytNextAt = 0;
          s.save();
        } else {
          retryLaterYt(err);
        }
        s.save();
      }
    } finally {
      try {
        src.cleanup();
      } catch {}
    }
  } catch (t) {
    L.e('YT work threw', t);
    try {
      s.addLog('YT Error: ' + t);
      s.save();
    } catch {}
  } finally {
    L.i('YT UploadService.work END');
    try {
      await s.flush();
    } catch {}
  }
}

// ------------------------------------------------------------ tick / watchdog

export function tickNow() {
  if (!s) return;
  const now = Date.now();
  if (!fbBusy && s.active && s.configured() && s.nextAt > 0 && s.nextAt <= now) {
    fbBusy = true;
    workFb()
      .catch((e) => L.e('workFb unhandled', e))
      .finally(() => { fbBusy = false; });
  }
  if (!ytBusy && s.ytActive && s.ytConfigured() && s.ytNextAt > 0 && s.ytNextAt <= now) {
    ytBusy = true;
    workYt()
      .catch((e) => L.e('workYt unhandled', e))
      .finally(() => { ytBusy = false; });
  }
}

// ------------------------------------------------------------ cloud tick (Vercel)

/** Cheap in-memory check — koi kaam due hai ya nahi (no Blob ops). */
export function hasDueWork() {
  if (!s) return false;
  const now = Date.now();
  const fb = !fbBusy && s.active && s.configured() && s.nextAt > 0 && s.nextAt <= now;
  const yt = !ytBusy && s.ytActive && s.ytConfigured() && s.ytNextAt > 0 && s.ytNextAt <= now;
  return fb || yt;
}

async function runCloudJob(kind) {
  const isFb = kind === 'fb';
  if (!s) return;
  if (isFb ? fbBusy : ytBusy) return;
  if (isFb) fbBusy = true; else ytBusy = true;
  let lock = null;
  try {
    if (storage && storage.cloud) {
      lock = await storage.acquireLock('job-' + kind, 6 * 60 * 1000);
      if (!lock) {
        L.i(`tick ${kind}: dusra worker already chal raha hai — skip`);
        return;
      }
    }
    // Fresh state after lock so doosre instance ke changes na ude.
    await s.reload({ fresh: true });
    const now = Date.now();
    const due = isFb
      ? (s.active && s.configured() && s.nextAt > 0 && s.nextAt <= now)
      : (s.ytActive && s.ytConfigured() && s.ytNextAt > 0 && s.ytNextAt <= now);
    if (!due) return;
    await (isFb ? workFb() : workYt());
  } catch (e) {
    L.e(`tick ${kind} error`, e);
  } finally {
    try {
      await s.flush();
    } catch {}
    if (lock) {
      try {
        await storage.releaseLock(lock);
      } catch {}
    }
    if (isFb) fbBusy = false; else ytBusy = false;
  }
}

/**
 * Cloud tick: reload fresh state, claim locks and start due jobs.
 * Returns the job promises so the caller can hand them to waitUntil()/await.
 */
export async function tickCloud() {
  const jobs = [];
  if (!s) return jobs;
  let dueFb = false;
  let dueYt = false;
  try {
    await s.reload({ fresh: true });
    const now = Date.now();
    dueFb = !fbBusy && s.active && s.configured() && s.nextAt > 0 && s.nextAt <= now;
    dueYt = !ytBusy && s.ytActive && s.ytConfigured() && s.ytNextAt > 0 && s.ytNextAt <= now;
  } catch (e) {
    L.w('tickCloud reload fail: ' + (e && e.message ? e.message : e));
    return jobs;
  }
  if (dueFb) jobs.push(runCloudJob('fb'));
  if (dueYt) jobs.push(runCloudJob('yt'));
  return jobs;
}

function watchdog() {
  if (!s) return;
  const now = Date.now();
  if (!s.active || !s.configured()) {
    // Sched.cancelWatchdog is silent; nothing to do.
  } else if (s.nextAt > 0 && s.nextAt < now - 120000) {
    s.addLog('Watchdog: alarm wapas set kiya');
    s.save();
    armFb(now + 3000);
  } else if (s.nextAt > now) {
    armFb(s.nextAt);
  }
  if (!s.ytActive || !s.ytConfigured()) {
    // nothing
  } else if (s.ytNextAt > 0 && s.ytNextAt < now - 120000) {
    s.addLog('YT Watchdog: alarm wapas set kiya');
    s.save();
    armYt(now + 3000);
  } else if (s.ytNextAt > now) {
    armYt(s.ytNextAt);
  }
}

export function initScheduler(store, opts = {}) {
  s = store;
  storage = opts.storage || (store && store.storage) || null;
  cloud = !!(storage && storage.cloud);
  tmpBase = opts.tmpBase || '';
  if (cloud) {
    // Vercel: no long-running interval. Ticks come from /api/state polling,
    // /api/tick and the scheduled cron function.
    return;
  }
  // Like BootReceiver/onResume: an alarm that elapsed while the server was
  // down is pushed 60s ahead instead of firing instantly.
  resumeState();
  if (tickTimer) clearInterval(tickTimer);
  if (watchdogTimer) clearInterval(watchdogTimer);
  tickTimer = setInterval(tickNow, 1000);
  watchdogTimer = setInterval(watchdog, WD_INTERVAL_MS);
  if (tickTimer.unref) tickTimer.unref();
  if (watchdogTimer.unref) watchdogTimer.unref();
}

export function isCloudScheduler() {
  return cloud;
}

export function stopScheduler() {
  if (tickTimer) clearInterval(tickTimer);
  if (watchdogTimer) clearInterval(watchdogTimer);
  tickTimer = null;
  watchdogTimer = null;
}
