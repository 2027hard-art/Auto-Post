import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { L } from './logger.js';

/**
 * Telegram public channel video source.
 *
 * Reads the public web preview (t.me/s/<channel>) and paginates backwards with
 * ?before=<id> so every video posted in the channel is found. No bot token or
 * login is needed — only works for channels that are public (have a username).
 * Direct CDN links (telesco.pe) are resolved fresh at upload time via the
 * message embed page, downloaded to a temp file, uploaded, then deleted.
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_PAGES = Math.max(1, Number(process.env.TG_MAX_PAGES) || 100);
const FETCH_TIMEOUT_MS = 25000;

function errMsg(e) {
  return e && e.message != null ? e.message : String(e);
}

export function normalizeChannel(input) {
  let raw = input == null ? '' : String(input).trim();
  if (!raw) return { ok: false, error: 'Channel username ya link daalo' };
  raw = raw.replace(/^@+/, '');
  let s = raw;
  if (/^https?:\/\//i.test(s) || /^(www\.)?(t|telegram)\.me\//i.test(s)) {
    s = s.replace(/^https?:\/\//i, '').replace(/^(www\.)?(t|telegram)\.me\//i, '');
    s = s.replace(/^s\//i, '');
  }
  if (/^(\+|joinchat\/|c\/)/i.test(s)) {
    return {
      ok: false,
      error: 'Private/invite link support nahi hai. Channel ko public karo (username set karo), phir @username ya t.me/username daalo.',
    };
  }
  const m = s.match(/^([A-Za-z0-9_]+)(?:[/?#].*)?$/);
  if (!m) return { ok: false, error: 'Galat channel username/link. Example: @mychannel ya https://t.me/mychannel' };
  const username = m[1];
  if (username.length < 3 || username.length > 64) {
    return { ok: false, error: 'Channel username galat hai' };
  }
  const reserved = ['joinchat', 'share', 'addstickers', 'addemoji', 'proxy', 'socks', 'iv', 'login', 's'];
  if (reserved.includes(username.toLowerCase())) {
    return { ok: false, error: 'Ye channel username nahi hai — @username ya t.me/username daalo' };
  }
  return { ok: true, username };
}

function decodeEntities(s) {
  return String(s == null ? '' : s).replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos|#39);/g, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try {
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      } catch {
        return m;
      }
    }
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    return m;
  });
}

function htmlToText(h) {
  return decodeEntities(
    String(h == null ? '' : h)
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  ).replace(/\s+/g, ' ').trim();
}

function extractVideoUrl(block) {
  const m = String(block).match(/<video[^>]*\ssrc="([^"]+)"/i)
    || String(block).match(/<source[^>]*\ssrc="([^"]+)"/i);
  if (!m) return '';
  const u = decodeEntities(m[1]).trim();
  if (!/^https?:\/\//i.test(u)) return '';
  return u;
}

/** Parse one t.me/s/<channel> HTML page. Exported for tests. */
export function parseChannelPage(html) {
  const s = String(html || '');
  let title = '';
  let tm = s.match(/<meta\s+property="og:title"\s+content="([^"]*)"/i);
  if (tm) title = htmlToText(tm[1]);
  if (!title) {
    const hm = s.match(/<div class="tgme_channel_info_header_title"[^>]*>([\s\S]*?)<\/div>/i);
    if (hm) title = htmlToText(hm[1]);
  }
  const beforeM = s.match(/data-before="(\d+)"/);
  const before = beforeM ? parseInt(beforeM[1], 10) : 0;
  const posts = [...s.matchAll(/data-post="([^"\/]+)\/(\d+)"/g)];
  const ids = [];
  const videos = [];
  const seen = new Set();
  for (let i = 0; i < posts.length; i++) {
    const m = posts[i];
    const id = parseInt(m[2], 10);
    if (!Number.isFinite(id)) continue;
    ids.push(id);
    if (seen.has(id)) continue;
    const start = m.index;
    const end = i + 1 < posts.length ? posts[i + 1].index : s.length;
    const block = s.slice(start, end);
    const url = extractVideoUrl(block);
    if (!url) continue;
    seen.add(id);
    let caption = '';
    const cm = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    if (cm) caption = htmlToText(cm[1]);
    videos.push({ id, url, text: caption });
  }
  return {
    title,
    before: Number.isFinite(before) ? before : 0,
    ids,
    videos,
    isChannel: /tgme_channel_history|tgme_channel_info|tgme_widget_message/.test(s),
  };
}

async function fetchPage(url) {
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    headers: {
      'User-Agent': UA,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const text = await res.text();
  return { status: res.status, url: res.url || url, text };
}

/**
 * Scan a public channel's videos. Walks backwards through ?before= pages.
 * stopAtId: only collect videos with id > stopAtId, stop once we go past it
 * (used for fast incremental sync of new videos).
 */
export async function scanChannel(username, { maxPages = MAX_PAGES, stopAtId = 0 } = {}) {
  const user = String(username || '').replace(/^@+/, '').trim();
  if (!user) return { ok: false, error: 'Channel username daalo' };
  const seen = new Map();
  let before = 0;
  let pages = 0;
  let title = '';
  let truncated = false;
  let warning = '';
  const cap = Math.max(1, Math.min(Number(maxPages) || MAX_PAGES, 1000));

  while (pages < cap) {
    const url = 'https://t.me/s/' + encodeURIComponent(user) + (before ? '?before=' + before : '');
    let pg;
    try {
      pg = await fetchPage(url);
    } catch (e) {
      if (pages === 0) {
        return { ok: false, error: 'Channel fetch fail: ' + errMsg(e) };
      }
      warning = 'Page fetch fail: ' + errMsg(e);
      break;
    }
    if (pg.status === 404) {
      if (pages === 0) return { ok: false, error: 'Channel nahi mila (@' + user + ')' };
      warning = 'HTTP 404';
      break;
    }
    if (pg.status !== 200) {
      if (pages === 0) return { ok: false, error: 'Telegram ne HTTP ' + pg.status + ' diya' };
      warning = 'HTTP ' + pg.status;
      break;
    }
    const parsed = parseChannelPage(pg.text);
    if (pages === 0) {
      if (!parsed.isChannel) {
        return {
          ok: false,
          error: 'Channel public preview nahi mil raha. Channel ko public karo (username set karo) ya link check karo.',
        };
      }
      if (!title) title = parsed.title;
    }
    pages++;
    if (parsed.ids.length) {
      let pageMin = Infinity;
      for (const id of parsed.ids) if (id < pageMin) pageMin = id;
      if (!title && parsed.title) title = parsed.title;
      for (const v of parsed.videos) {
        if (stopAtId && v.id <= stopAtId) continue;
        if (!seen.has(v.id)) seen.set(v.id, v);
      }
      if (stopAtId && pageMin <= stopAtId) break;
      const nextBefore = parsed.before || 0;
      if (!nextBefore || (before && nextBefore >= before)) break;
      if (pages >= cap) {
        truncated = true;
        break;
      }
      before = nextBefore;
    } else {
      const nextBefore = parsed.before || 0;
      if (!nextBefore || (before && nextBefore >= before)) break;
      if (pages >= cap) {
        truncated = true;
        break;
      }
      before = nextBefore;
    }
  }

  const videos = [...seen.values()].sort((a, b) => a.id - b.id);
  return {
    ok: true,
    username: user,
    title: title || '',
    videos,
    pages,
    truncated,
    warning,
  };
}

/** Resolve a fresh direct video URL for one channel message. */
export async function resolveVideoUrl(username, msgId) {
  const user = String(username || '').replace(/^@+/, '').trim();
  const id = Number(msgId) || 0;
  if (!user || !id) return '';
  try {
    const pg = await fetchPage(`https://t.me/${encodeURIComponent(user)}/${id}?embed=1`);
    if (pg.status === 200) {
      const url = extractVideoUrl(pg.text);
      if (url) return url;
    }
  } catch {}
  try {
    const pg = await fetchPage(`https://t.me/s/${encodeURIComponent(user)}?before=${id + 1}`);
    if (pg.status === 200) {
      const parsed = parseChannelPage(pg.text);
      const v = parsed.videos.find((x) => x.id === id);
      if (v) return v.url;
    }
  } catch {}
  try {
    const pg = await fetchPage(`https://t.me/s/${encodeURIComponent(user)}`);
    if (pg.status === 200) {
      const parsed = parseChannelPage(pg.text);
      const v = parsed.videos.find((x) => x.id === id);
      if (v) return v.url;
    }
  } catch {}
  return '';
}

async function downloadUrlToFile(url, dest, timeoutMs = 240000) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': UA, 'Accept': '*/*' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (!res.body) throw new Error('Empty response body');
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
    const st = await fsp.stat(tmp);
    if (!st.size) throw new Error('Empty file');
    await fsp.rename(tmp, dest);
    return { ok: true, path: dest, size: st.size };
  } catch (e) {
    try {
      await fsp.rm(tmp, { force: true });
    } catch {}
    try {
      await fsp.rm(dest, { force: true });
    } catch {}
    return { ok: false, error: errMsg(e) };
  }
}

/** Best-effort cleanup of old stale temp downloads. */
export function pruneTempDir(dir, maxAgeMs = 60 * 60 * 1000) {
  const now = Date.now();
  try {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isFile()) continue;
      const full = path.join(dir, ent.name);
      try {
        const st = fs.statSync(full);
        if (now - st.mtimeMs > maxAgeMs) fs.rmSync(full, { force: true });
      } catch {}
    }
  } catch {}
}

/**
 * Download one Telegram channel video to destDir. Resolves a fresh CDN URL
 * first (cached URLs/tokens expire); writes to a temp .part then renames.
 * Caller is responsible for deleting the returned file after upload.
 */
export async function downloadMessageVideo(username, msgId, destDir, { timeoutMs = 240000 } = {}) {
  const user = String(username || '').replace(/^@+/, '').trim();
  const id = Number(msgId) || 0;
  if (!user || !id) return { ok: false, error: 'Galat Telegram video reference' };
  try {
    await fsp.mkdir(destDir, { recursive: true });
  } catch {}
  pruneTempDir(destDir);
  const url = await resolveVideoUrl(user, id);
  if (!url) {
    L.e(`TG resolve fail: @${user}/${id}`);
    return { ok: false, error: 'Video ka fresh URL nahi mila (message delete/hidden ho sakta hai)' };
  }
  const safeUser = user.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) || 'channel';
  const dest = path.join(destDir, `tg_${safeUser}_${id}_${Date.now()}.mp4`);
  const r = await downloadUrlToFile(url, dest, timeoutMs);
  if (!r.ok) {
    L.e(`TG download fail: @${user}/${id} -> ${r.error}`);
    return r;
  }
  return { ...r, url };
}
