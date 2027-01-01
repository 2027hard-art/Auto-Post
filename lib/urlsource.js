import { L } from './logger.js';
import * as ytdlp from './ytdlp.js';

/**
 * Permanent URL video source.
 * Supports:
 *  - YouTube channel links (oldest -> newest via yt-dlp playlist listing)
 *  - Facebook page links (public Videos tab, paginated GraphQL)
 *  - Facebook profile links (public Videos tab, paginated GraphQL)
 * The scan only returns video metadata (id/title). The actual media file is
 * downloaded fresh at upload time with yt-dlp and deleted right after upload.
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FB_PAGE_HEADERS = {
  'User-Agent': UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-Dest': 'document',
  'Upgrade-Insecure-Requests': '1',
};

// Current Facebook Relay doc id for the public all-videos pagination query.
// If Facebook rotates it, discoverFbPaginationDocId() re-reads the page JS.
const FB_PAGINATION_DOC_ID_FALLBACK = '29643863005208862';
const FB_GRAPH_VERSION = 'v27.0';
let cachedFbPaginationDocId = '';

function cleanInput(raw) {
  let s = raw == null ? '' : String(raw).trim();
  if (!s) return '';
  if (s.startsWith('@')) s = 'https://www.youtube.com/' + s;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s;
}

function stripTrailingSlash(s) {
  return String(s || '').replace(/\/+$/, '');
}

function cleanTitleText(s) {
  let t = s == null ? '' : String(s);
  t = t.replace(/\s+/g, ' ').trim();
  if (!t) return '';
  return t.length > 180 ? t.slice(0, 180).trim() : t;
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, n) => {
      try { return String.fromCodePoint(parseInt(n, 10)); } catch { return ''; }
    });
}

export function normalizeSource(input) {
  const s = cleanInput(input);
  if (!s) return { ok: false, error: 'Pehle URL daalo' };
  let u;
  try {
    u = new URL(s);
  } catch {
    return { ok: false, error: 'URL sahi format me nahi hai' };
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '').replace(/^web\./, '');
  let parts = u.pathname.split('/').filter(Boolean).map((p) => {
    try { return decodeURIComponent(p); } catch { return p; }
  });

  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'm.youtube.com') {
    if (!parts.length) return { ok: false, error: 'YouTube channel ka link daalo (e.g. youtube.com/@channel)' };
    const first = parts[0];
    if (first === 'watch' || first === 'playlist' || first === 'embed' || first === 'live' || first === 'results') {
      return { ok: false, error: 'YouTube channel ka link daalo (video/playlist link nahi)' };
    }
    if (first === 'channel' || first === 'c' || first === 'user') {
      if (parts.length < 2) return { ok: false, error: 'YouTube channel link adhura hai' };
      let baseParts = [first, parts[1]];
      let tab = '';
      if (parts[2] && ['videos', 'shorts', 'streams', 'live', 'featured', 'playlists', 'community'].includes(parts[2].toLowerCase())) {
        tab = parts[2].toLowerCase();
      } else if (parts.length > 2) {
        return { ok: false, error: 'Ye YouTube channel link samajh nahi aaya' };
      }
      const base = 'https://www.youtube.com/' + baseParts.join('/');
      const tabs = tab === 'shorts' ? ['shorts'] : (tab === 'streams' || tab === 'live') ? ['streams'] : ['videos', 'shorts'];
      return {
        ok: true,
        kind: 'youtube',
        sourceUrl: base,
        videoUrlBase: base,
        tabs,
        labelKind: 'YouTube',
      };
    }
    if (first.startsWith('@')) {
      let tab = '';
      if (parts[1] && ['videos', 'shorts', 'streams', 'live', 'featured', 'playlists', 'community'].includes(parts[1].toLowerCase())) {
        tab = parts[1].toLowerCase();
      } else if (parts.length > 1) {
        // Allow @handle/about etc? Only known tabs else reject.
        return { ok: false, error: 'YouTube channel link samajh nahi aaya' };
      }
      const base = 'https://www.youtube.com/' + first;
      const tabs = tab === 'shorts' ? ['shorts'] : (tab === 'streams' || tab === 'live') ? ['streams'] : ['videos', 'shorts'];
      return {
        ok: true,
        kind: 'youtube',
        sourceUrl: base,
        videoUrlBase: base,
        tabs,
        labelKind: 'YouTube',
      };
    }
    return { ok: false, error: 'YouTube channel link daalo (e.g. youtube.com/@channel ya /channel/UC...)' };
  }

  if (host === 'youtu.be') {
    return { ok: false, error: 'YouTube channel ka link daalo (video link nahi)' };
  }

  if (host === 'facebook.com' || host === 'fb.com' || host === 'm.facebook.com' || host === 'mbasic.facebook.com') {
    if (!parts.length) return { ok: false, error: 'Facebook page ya profile ka link daalo' };
    const p0 = parts[0].toLowerCase();
    if (p0 === 'profile.php') {
      const id = u.searchParams.get('id') || '';
      if (!/^\d+$/.test(id)) return { ok: false, error: 'Facebook profile link me id nahi mili' };
      const base = 'https://www.facebook.com/profile.php?id=' + id;
      return {
        ok: true,
        kind: 'facebook',
        sourceUrl: base,
        videosUrl: base + '&sk=videos&locale=en_US',
        labelKind: 'Facebook',
      };
    }
    if (p0 === 'people') {
      if (parts.length < 3 || !/^\d+$/.test(parts[2])) {
        return { ok: false, error: 'Facebook profile link sahi nahi hai' };
      }
      const base = 'https://www.facebook.com/people/' + encodeURIComponent(parts[1]) + '/' + parts[2];
      return {
        ok: true,
        kind: 'facebook',
        sourceUrl: base,
        videosUrl: base + '/videos?locale=en_US',
        labelKind: 'Facebook',
      };
    }
    const RESERVED = new Set([
      'watch', 'reel', 'reels', 'videos', 'video', 'story', 'stories', 'groups', 'events',
      'marketplace', 'gaming', 'login', 'login.php', 'reg', 'signup', 'share', 'sharer',
      'dialog', 'plugins', 'hashtag', 'search', 'pages', 'ads', 'business', 'help',
      'settings', 'messages', 'notifications', 'bookmarks', 'friends', 'memories', 'saved',
    ]);
    if (RESERVED.has(p0)) {
      if (p0 === 'watch' && u.searchParams.get('v')) {
        return { ok: false, error: 'Facebook page ya profile ka link daalo (single video link nahi)' };
      }
      return { ok: false, error: 'Facebook page ya profile ka link daalo (e.g. facebook.com/pagename)' };
    }
    if (parts.length > 1) {
      // /username/videos, /username/reels etc accepted; anything else is not a profile/page root.
      const sub = parts[1].toLowerCase();
      if (!['videos', 'reels', 'about', 'photos', 'posts', 'mentions', 'followers', 'following', 'reviews'].includes(sub)) {
        return { ok: false, error: 'Facebook page ya profile ka link samajh nahi aaya' };
      }
    }
    const username = parts[0];
    if (!/^[A-Za-z0-9._-]+$/.test(username)) {
      return { ok: false, error: 'Facebook page ya profile ka link sahi nahi hai' };
    }
    const base = 'https://www.facebook.com/' + username;
    return {
      ok: true,
      kind: 'facebook',
      sourceUrl: base,
      videosUrl: base + '/videos?locale=en_US',
      labelKind: 'Facebook',
    };
  }

  return { ok: false, error: 'Sirf YouTube channel, Facebook page ya Facebook profile ka link chalega' };
}

// ------------------------------------------------------------ YouTube

function ytChannelTitle(rawTitle) {
  let t = cleanTitleText(rawTitle);
  t = t.replace(/\s*-\s*(Videos|Shorts|Live|Streams|Playlists|Featured)\s*$/i, '').trim();
  if (!t || /^YouTube$/i.test(t)) return '';
  return t;
}

async function scanYoutube(norm, opts = {}) {
  const maxItems = Math.max(1, Number(opts.maxItems) || Number(process.env.URL_MAX_VIDEOS) || 3000);
  const tabTimeout = Math.max(10000, Number(opts.tabTimeoutMs) || 110000);
  const entries = [];
  const seen = new Set();
  let title = '';
  let truncated = false;
  const failErrors = [];

  for (const tab of norm.tabs) {
    const url = tab === 'videos' ? norm.sourceUrl + '/videos' : norm.sourceUrl + '/' + tab;
    const r = await ytdlp.listPlaylist(url, { maxItems, timeoutMs: tabTimeout });
    if (!title && r.ok) title = ytChannelTitle(r.title);
    if (!r.ok || !r.entries || !r.entries.length) {
      if (r.error && !/does not have a|no videos|404|not found/i.test(r.error)) failErrors.push(r.error);
      continue;
    }
    if (r.entries.length >= maxItems) truncated = true;
    // Flat playlist returns newest first; reverse to oldest -> newest.
    const oldestFirst = r.entries.slice().reverse();
    for (const e of oldestFirst) {
      const id = String(e.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      entries.push({
        urlKind: 'youtube',
        urlId: id,
        uri: 'https://www.youtube.com/watch?v=' + encodeURIComponent(id),
        name: cleanTitleText(e.title) || ('YouTube video ' + id),
        publishedAt: 0,
      });
    }
    L.i(`URL source YT: ${tab} -> ${r.entries.length} videos`);
  }

  if (!entries.length) {
    const msg = failErrors.length ? failErrors[0] : 'Channel me koi public video nahi mili';
    return { ok: false, error: 'YouTube scan fail: ' + msg };
  }
  const label = title ? `YouTube: ${title}` : 'YouTube channel';
  return {
    ok: true,
    kind: 'youtube',
    sourceUrl: norm.sourceUrl,
    label,
    title,
    videos: entries,
    truncated,
  };
}

// ------------------------------------------------------------ Facebook

function parseBalancedJsonAt(text, start) {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return { raw: text.slice(start, i + 1), end: i + 1 };
    }
  }
  return null;
}

function extractFbTokens(html) {
  const pick = (re) => {
    const m = re.exec(html);
    return m ? String(m[1] || '') : '';
  };
  return {
    lsd: pick(/\["LSD",\[\],\{"token":"([^"]+)"\}/),
    rev: pick(/"__spin_r":(\d+)/) || pick(/"server_revision":(\d+)/),
    spinB: pick(/"__spin_b":"([^"]+)"/),
    spinT: pick(/"__spin_t":(\d+)/),
    haste: pick(/"haste_session":"([^"]+)"/),
    hsi: pick(/"hsi":"([^"]+)"/),
    dtsg: pick(/"DTSGInitialData",\[\],\{"token":"([^"]+)"\}/),
    userId: pick(/"USER_ID":"(\d+)"/),
  };
}

function parsePreloaderDescriptor(html, start) {
  const sliceHead = html.slice(start, start + 1200);
  const idM = /^"preloaderID":"adp_([^"]+)"/.exec(sliceHead);
  if (!idM) return null;
  const rawId = idM[1];
  const opName = rawId.replace(/RelayPreloader.*$/i, '').replace(/RelayPreloader$/i, '');
  const qM = /"queryID":"(\d+)"/.exec(sliceHead);
  if (!qM) return null;
  const vIdx = html.indexOf('"variables":', start);
  if (vIdx < 0 || vIdx - start > 8000) return { opName, queryId: qM[1], vars: null };
  const brace = html.indexOf('{', vIdx);
  if (brace < 0 || brace - vIdx > 80) return { opName, queryId: qM[1], vars: null };
  const bal = parseBalancedJsonAt(html, brace);
  if (!bal) return { opName, queryId: qM[1], vars: null };
  let vars = null;
  try { vars = JSON.parse(bal.raw); } catch {}
  return { opName, queryId: qM[1], vars };
}

function parseRootPreloader(html) {
  const tokens = extractFbTokens(html);
  const descriptors = [];
  let from = 0;
  while (descriptors.length < 30) {
    const i = html.indexOf('"preloaderID":"adp_', from);
    if (i < 0) break;
    from = i + 20;
    const d = parsePreloaderDescriptor(html, i);
    if (d && d.queryId) descriptors.push(d);
  }
  const hasPageVar = (d) => !!d.vars && (d.vars.pageID != null || d.vars.page_id != null || d.vars.id != null || d.vars.profile_id != null);
  const good = descriptors.filter((d) => d.vars);
  let chosen = good.find((d) => /CometProfilePlusVideosRootQuery/i.test(d.opName))
    || good.find((d) => /VideosRootQuery|Profile.*Videos|VideosTab|AllVideos/i.test(d.opName) && hasPageVar(d))
    || good.find((d) => hasPageVar(d) && !/LogIn|Login|Header/i.test(d.opName))
    || good[0]
    || null;
  return {
    ...tokens,
    queryId: chosen ? chosen.queryId : '',
    queryName: chosen ? chosen.opName : '',
    vars: chosen ? chosen.vars : null,
  };
}

function parseJsonObjects(text) {
  const out = [];
  let i = 0;
  const len = text.length;
  while (i < len) {
    while (i < len && /\s/.test(text[i])) i++;
    if (i >= len) break;
    if (text.startsWith('for (;;);', i)) {
      i += 9;
      continue;
    }
    if (text[i] !== '{') {
      const j = text.indexOf('{', i);
      if (j < 0) break;
      i = j;
    }
    const bal = parseBalancedJsonAt(text, i);
    if (!bal) break;
    try {
      out.push(JSON.parse(bal.raw));
    } catch {}
    i = bal.end;
  }
  return out;
}

function findKeyDeep(root, key) {
  const stack = [root];
  while (stack.length) {
    const o = stack.pop();
    if (!o || typeof o !== 'object') continue;
    if (!Array.isArray(o) && Object.prototype.hasOwnProperty.call(o, key)) return o[key];
    if (Array.isArray(o)) {
      for (let i = o.length - 1; i >= 0; i--) stack.push(o[i]);
    } else {
      const vals = Object.values(o);
      for (let i = vals.length - 1; i >= 0; i--) stack.push(vals[i]);
    }
  }
  return null;
}

function normalizeCookieHeader(raw) {
  let s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  s = s.replace(/^cookie\s*:\s*/i, '').replace(/[\r\n]+/g, '; ');
  const parts = [];
  for (const part of s.split(';')) {
    const x = part.trim();
    if (!x) continue;
    const eq = x.indexOf('=');
    if (eq <= 0) continue;
    parts.push(x);
  }
  return parts.join('; ');
}

function parseCookiePairs(header) {
  const out = [];
  for (const part of String(header || '').split(';')) {
    const x = part.trim();
    const eq = x.indexOf('=');
    if (eq <= 0) continue;
    out.push({ name: x.slice(0, eq).trim(), pair: x });
  }
  return out;
}

function mergeCookiePairs(setCookies, userCookieHeader) {
  const map = new Map();
  for (const line of setCookies || []) {
    const kv = String(line).split(';')[0].trim();
    const eq = kv.indexOf('=');
    if (eq > 0) map.set(kv.slice(0, eq).trim(), kv);
  }
  for (const p of parseCookiePairs(userCookieHeader)) map.set(p.name, p.pair);
  return Array.from(map.values());
}

function cookieValue(cookieHeader, name) {
  for (const p of parseCookiePairs(cookieHeader)) {
    if (p.name === name) {
      const i = p.pair.indexOf('=');
      return p.pair.slice(i + 1);
    }
  }
  return '';
}

function fbTitleOf(video, node) {
  const cands = [
    video && video.savable_title && video.savable_title.text,
    video && video.video_title && video.video_title.text,
    video && typeof video.title === 'string' ? video.title : (video && video.title && video.title.text),
    video && video.creation_story && video.creation_story.message && video.creation_story.message.text,
    node && node.savable_title && node.savable_title.text,
    node && node.video_title && node.video_title.text,
    node && typeof node.title === 'string' ? node.title : (node && node.title && node.title.text),
    node && node.creation_story && node.creation_story.message && node.creation_story.message.text,
  ];
  for (const c of cands) {
    const t = cleanTitleText(c);
    if (t) return t;
  }
  return '';
}

function addFbVideoNode(node, collector, seen) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return;
  const renderer = node.channel_tab_thumbnail_renderer || null;
  const overlayVideo = node.video_thumbnail_overlays_renderer && node.video_thumbnail_overlays_renderer.video;
  const nestedVideo = renderer && renderer.video ? renderer.video : null;
  const directLooks = !!(node.canonical_uri_with_fallback || node.savable_title || node.publish_time
    || node.playable_url || node.channel_tab_thumbnail_renderer || overlayVideo);
  if (!nestedVideo && !directLooks) return;
  const video = nestedVideo || node;
  const vid = String((video && video.id) || node.id || (overlayVideo && overlayVideo.id) || '').trim();
  if (!/^\d+$/.test(vid)) return;
  const title = fbTitleOf(video, node);
  const pub = Number((video && video.publish_time) || node.publish_time || 0) || 0;
  if (seen.has(vid)) {
    if (title && !/^Facebook video /.test(seen.get(vid).name || '')) {
      const prev = seen.get(vid);
      if (!prev.name || /^Facebook video /.test(prev.name)) prev.name = title;
    }
    return;
  }
  const entry = {
    urlKind: 'facebook',
    urlId: vid,
    uri: 'https://www.facebook.com/watch/?v=' + vid,
    name: title || ('Facebook video ' + vid),
    publishedAt: pub ? pub * 1000 : 0,
    _idx: collector.length,
  };
  seen.set(vid, entry);
  collector.push(entry);
}

function collectFbVideosFromAllVideos(allVideos, collector, seenMap) {
  if (!allVideos || !Array.isArray(allVideos.edges)) return;
  for (const edge of allVideos.edges) {
    const node = edge && edge.node ? edge.node : null;
    if (node) addFbVideoNode(node, collector, seenMap);
  }
}

function walkFbVideoNodes(obj, collector, seenMap, depth = 0, budget = { n: 0 }) {
  if (!obj || typeof obj !== 'object' || depth > 22 || budget.n > 25000) return;
  budget.n++;
  if (Array.isArray(obj)) {
    for (const x of obj) walkFbVideoNodes(x, collector, seenMap, depth + 1, budget);
    return;
  }
  if (obj.channel_tab_thumbnail_renderer || obj.canonical_uri_with_fallback || obj.video_thumbnail_overlays_renderer) {
    addFbVideoNode(obj, collector, seenMap);
  }
  for (const k of Object.keys(obj)) {
    if (k.startsWith('__module_')) continue;
    const v = obj[k];
    if (v && typeof v === 'object') walkFbVideoNodes(v, collector, seenMap, depth + 1, budget);
  }
}

function extractFbPageData(html, norm) {
  const titleM = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  const title = cleanTitleText(decodeHtml(titleM ? titleM[1] : ''));
  const root = parseRootPreloader(html);
  let pageId = root.vars && root.vars.pageID != null ? String(root.vars.pageID)
    : root.vars && root.vars.page_id != null ? String(root.vars.page_id)
    : root.vars && root.vars.id != null ? String(root.vars.id)
    : root.vars && root.vars.profile_id != null ? String(root.vars.profile_id)
    : '';
  if (!pageId) {
    const m = /"profile_id":"(\d+)"/.exec(html) || /"delegate_page_id":"(\d+)"/.exec(html) || /"pageID":"(\d+)"/.exec(html);
    if (m) pageId = m[1];
  }
  if (!pageId && norm && norm.videosUrl) {
    try {
      const q = new URL(norm.videosUrl).searchParams.get('id');
      if (q && /^\d+$/.test(q)) pageId = q;
    } catch {}
  }
  return { title, ...root, pageId };
}

async function discoverFbPaginationDocId(html) {
  try {
    const urls = [];
    const re = /<script[^>]+src="([^"]+\.js[^"]*)"/g;
    let m;
    while ((m = re.exec(html))) {
      const u = decodeHtml(m[1]);
      if (/^https:\/\/static\.xx\.fbcdn\.net\//.test(u)) urls.push(u);
    }
    if (!urls.length) return '';
    const chunks = await Promise.all(urls.slice(0, 25).map(async (u) => {
      try {
        const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) return '';
        return await r.text();
      } catch {
        return '';
      }
    }));
    for (const txt of chunks) {
      if (!txt || !txt.includes('PagesCometChannelTabAllVideosCardImplPaginationQuery_facebookRelayOperation')) continue;
      const mm = /PagesCometChannelTabAllVideosCardImplPaginationQuery_facebookRelayOperation"[\s\S]{0,240}?"(\d{10,})"/.exec(txt);
      if (mm) return mm[1];
    }
  } catch (e) {
    L.w('FB doc id discovery fail: ' + (e && e.message ? e.message : e));
  }
  return '';
}

function fbCookiesFromResponse(res) {
  const out = [];
  try {
    if (typeof res.headers.getSetCookie === 'function') {
      for (const line of res.headers.getSetCookie()) {
        const kv = String(line).split(';')[0].trim();
        if (kv) out.push(kv);
      }
    } else {
      const raw = res.headers.get('set-cookie') || '';
      for (const line of raw.split(/,(?=[^;,]+=)/)) {
        const kv = line.split(';')[0].trim();
        if (kv) out.push(kv);
      }
    }
  } catch {}
  return out;
}

async function fbGraphQL({ tokens, cookies, referer, docId, friendlyName, variables, timeoutMs = 30000 }) {
  const t = tokens || {};
  const lsd = t.lsd || '';
  const jazoest = '2' + Array.from(lsd).reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const params = new URLSearchParams();
  params.set('av', t.userId || '0');
  params.set('__user', t.userId || '0');
  params.set('__a', '1');
  params.set('__req', '1');
  if (t.haste) params.set('__hs', t.haste);
  params.set('dpr', '1');
  params.set('__ccg', 'EXCELLENT');
  if (t.rev) params.set('__rev', t.rev);
  if (t.hsi) params.set('__hsi', t.hsi);
  params.set('__comet_req', '15');
  params.set('lsd', lsd);
  params.set('jazoest', jazoest);
  if (t.rev) params.set('__spin_r', t.rev);
  if (t.spinB) params.set('__spin_b', t.spinB);
  if (t.spinT) params.set('__spin_t', t.spinT);
  if (t.dtsg) params.set('fb_dtsg', t.dtsg);
  params.set('fb_api_caller_class', 'RelayModern');
  params.set('fb_api_req_friendly_name', friendlyName);
  params.set('variables', JSON.stringify(variables));
  params.set('server_timestamps', 'true');
  params.set('doc_id', docId);
  const headers = {
    'User-Agent': UA,
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Content-Type': 'application/x-www-form-urlencoded',
    'Origin': 'https://www.facebook.com',
    'Referer': referer,
    'X-FB-LSD': lsd,
    'X-ASBD-ID': '359341',
    'X-FB-Friendly-Name': friendlyName,
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
    'Priority': 'u=1, i',
  };
  const cookieHeader = (cookies || []).join('; ');
  if (cookieHeader) headers.Cookie = cookieHeader;
  const res = await fetch('https://www.facebook.com/api/graphql/', {
    method: 'POST',
    headers,
    body: params,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  const objects = parseJsonObjects(text);
  let error = '';
  if (objects.length) {
    for (const o of objects) {
      if (o && o.error) {
        error = o.errorSummary || o.errorDescription || ('GraphQL error ' + o.error);
        break;
      }
      if (o && Array.isArray(o.errors) && o.errors.length) {
        const e0 = o.errors[0] || {};
        error = (e0.message || 'GraphQL error') + (e0.code != null ? ` [code ${e0.code}]` : '');
        break;
      }
    }
  } else if (text.trim()) {
    error = text.slice(0, 200);
  }
  return { objects, error, raw: text };
}

async function fetchFbVideosPage(norm, userCookieHeader) {
  const urls = [norm.videosUrl];
  if (norm.kind === 'facebook' && norm.videosUrl) {
    urls.push(norm.videosUrl.replace(/[?&]locale=en_US/g, ''));
    urls.push(norm.videosUrl.replace('://www.facebook.com/', '://web.facebook.com/'));
  }
  const unique = Array.from(new Set(urls));
  async function attempt(cookieHeader) {
    let lastErr = '';
    for (const url of unique) {
      try {
        const headers = { ...FB_PAGE_HEADERS };
        if (cookieHeader) headers.Cookie = cookieHeader;
        const res = await fetch(url, {
          headers,
          redirect: 'follow',
          signal: AbortSignal.timeout(30000),
        });
        const html = await res.text();
        const info = extractFbPageData(html, norm);
        const setCookies = fbCookiesFromResponse(res);
        if (!res.ok || !info.lsd || !info.queryId || !info.vars || !info.pageId) {
          lastErr = !res.ok ? `Facebook HTTP ${res.status}` : 'Page ka public videos data nahi mila';
          L.w(`FB page fetch unusable (${res.status}${cookieHeader ? ', cookie' : ''}): ${url}`);
          continue;
        }
        return {
          ok: true,
          html,
          referer: res.url || url,
          setCookies,
          ...info,
        };
      } catch (e) {
        lastErr = e && e.message ? e.message : String(e);
      }
    }
    return { ok: false, error: lastErr || 'Facebook page fetch fail' };
  }
  if (userCookieHeader) {
    const withCookie = await attempt(userCookieHeader);
    if (withCookie.ok) return { ...withCookie, usedCookie: true };
    L.w('FB page fetch with cookie fail, anonymous fallback: ' + withCookie.error);
  }
  const anon = await attempt('');
  if (anon.ok) return { ...anon, usedCookie: false };
  return anon;
}

function parseFbGraphTime(v) {
  const t = Date.parse(String(v || ''));
  return Number.isFinite(t) && t > 0 ? t : 0;
}

function addFbGraphVideo(node, collector, seenMap) {
  if (!node || typeof node !== 'object') return;
  const vid = String(node.id || '').trim();
  if (!/^\d+$/.test(vid)) return;
  const title = cleanTitleText(node.title || node.description || '');
  const pa = parseFbGraphTime(node.created_time);
  const permalink = typeof node.permalink_url === 'string' && /^https?:\/\//i.test(node.permalink_url)
    ? node.permalink_url : '';
  if (seenMap.has(vid)) {
    const prev = seenMap.get(vid);
    if (title && (!prev.name || /^Facebook video /.test(prev.name))) prev.name = title;
    if (pa && !prev.publishedAt) prev.publishedAt = pa;
    if (permalink && !prev.uri) prev.uri = permalink;
    return;
  }
  const entry = {
    urlKind: 'facebook',
    urlId: vid,
    uri: permalink || ('https://www.facebook.com/watch/?v=' + vid),
    name: title || ('Facebook video ' + vid),
    publishedAt: pa,
    _idx: collector.length,
  };
  seenMap.set(vid, entry);
  collector.push(entry);
}

// For a Page the user has connected in this app, its Page access token can
// list videos/reels through Graph API without signed-out GraphQL pagination.
// Works when the token has pages_read_engagement (or equivalent) permission.
async function fetchFbGraphEdge(pageId, token, edge, fieldSets, collector, seenMap) {
  let lastErr = '';
  for (const fields of fieldSets) {
    let url = 'https://graph.facebook.com/' + FB_GRAPH_VERSION + '/'
      + encodeURIComponent(pageId) + '/' + edge
      + '?fields=' + encodeURIComponent(fields)
      + '&limit=100&access_token=' + encodeURIComponent(token);
    let pages = 0;
    let found = 0;
    let ok = true;
    let failed = '';
    let complete = false;
    while (url && pages < 80) {
      pages++;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
        const text = await res.text();
        let o = null;
        try { o = JSON.parse(text); } catch {}
        if (!res.ok || !o || o.error) {
          ok = false;
          failed = (o && o.error && (o.error.message || o.error.type)) || ('Graph HTTP ' + res.status);
          break;
        }
        const arr = Array.isArray(o.data) ? o.data : [];
        for (const item of arr) addFbGraphVideo(item, collector, seenMap);
        found += arr.length;
        url = o.paging && o.paging.next ? String(o.paging.next) : '';
        if (url && !/^https:\/\/graph\.facebook\.com\//i.test(url)) url = '';
        if (!url) complete = true;
      } catch (e) {
        ok = false;
        failed = e && e.message ? e.message : String(e);
        break;
      }
    }
    if (ok) return { ok: true, edge, fields, count: found, pages, complete };
    lastErr = failed || 'Graph API error';
    // Only try fallback field lists for field/permission style errors.
    if (!/nonexisting field|unknown field|valid field|invalid parameter|cannot be empty/i.test(lastErr)) break;
  }
  return { ok: false, edge, count: 0, error: lastErr };
}

async function fetchFbGraphVideos(pageId, token, collector, seenMap) {
  if (!pageId || !token) return { ok: false, count: 0, error: 'token nahi' };
  const edges = [
    ['videos', ['id,title,description,created_time,permalink_url', 'id,description,created_time']],
    ['video_reels', ['id,description,created_time,permalink_url', 'id,description,created_time']],
  ];
  const results = [];
  let anyOk = false;
  let complete = true;
  let addedBefore = collector.length;
  for (const [edge, fieldSets] of edges) {
    const r = await fetchFbGraphEdge(pageId, token, edge, fieldSets, collector, seenMap);
    results.push(r);
    if (r.ok) anyOk = true;
    else complete = false;
    if (r.error) L.w(`FB Graph API ${edge} fail: ${r.error}`);
  }
  return {
    ok: anyOk,
    count: collector.length - addedBefore,
    complete: anyOk && complete,
    results,
    error: results.map((r) => r.ok ? '' : `${r.edge}: ${r.error}`).filter(Boolean).join(' | '),
  };
}

async function scanFacebook(norm, opts = {}) {
  const maxPages = Math.max(1, Number(opts.maxPages) || Number(process.env.FB_MAX_PAGES) || 200);
  const deadline = Date.now() + Math.max(30000, Number(opts.timeoutMs) || Number(process.env.FB_SCAN_TIMEOUT_MS) || 210000);
  const rawCookie = opts.fbCookie != null ? opts.fbCookie : (opts.cookie != null ? opts.cookie : process.env.FB_COOKIE);
  const userCookie = normalizeCookieHeader(rawCookie);
  const page = await fetchFbVideosPage(norm, userCookie);
  if (!page.ok) {
    if (userCookie) {
      return { ok: false, error: 'Facebook page fetch fail (cookie check karo): ' + page.error };
    }
    return { ok: false, error: page.error };
  }

  const combinedCookies = mergeCookiePairs(page.setCookies, userCookie);
  const tokens = {
    ...page,
    lsd: page.lsd || (userCookie ? cookieValue(userCookie, 'lsd') : ''),
    userId: (page && page.userId) || (userCookie ? cookieValue(userCookie, 'c_user') : '') || '',
  };
  if (!tokens.lsd) return { ok: false, error: 'Facebook page token nahi mila, dobara try karo' };

  const collected = [];
  const seen = new Map();
  let truncated = false;
  let referer = page.referer;
  const rootName = page.queryName || 'CometProfilePlusVideosRootQuery';
  const ownPageToken = (opts.fbToken && opts.fbPageId && String(opts.fbPageId) === String(page.pageId))
    ? String(opts.fbToken) : '';

  const rootRes = await fbGraphQL({
    tokens,
    cookies: combinedCookies,
    referer,
    docId: page.queryId,
    friendlyName: rootName,
    variables: page.vars,
    timeoutMs: 30000,
  });
  let rootError = '';
  let allVideos = null;
  let pageInfo = {};
  let cursor = '';
  let hasNext = false;
  if (rootRes.error) {
    rootError = rootRes.error;
    L.w('FB root query error: ' + rootError);
  } else {
    walkFbVideoNodes(rootRes.objects, collected, seen);
    allVideos = findKeyDeep(rootRes.objects.length === 1 ? rootRes.objects[0] : rootRes.objects, 'all_videos')
      || findKeyDeep(rootRes.objects, 'all_videos');
    if (allVideos) collectFbVideosFromAllVideos(allVideos, collected, seen);
    pageInfo = (allVideos && allVideos.page_info) || {};
    cursor = pageInfo.end_cursor || '';
    hasNext = !!pageInfo.has_next_page;
    L.i(`FB root: unique=${collected.length} allVideos=${allVideos && allVideos.edges ? allVideos.edges.length : 0} hasNext=${hasNext} cursorLen=${String(cursor).length} pageId=${page.pageId} qid=${page.queryId} op=${rootName} cookie=${userCookie ? 'yes' : 'no'}`);
  }
  if (!allVideos && !collected.length && !ownPageToken) {
    return { ok: false, error: rootError ? ('Facebook scan fail: ' + rootError) : 'Facebook page/profile ka videos data nahi mila (public videos check karo)' };
  }

  let docId = cachedFbPaginationDocId || FB_PAGINATION_DOC_ID_FALLBACK;
  let pages = 0;
  let discoveryDone = false;
  let lastError = '';
  let refused = false;
  const seenCursors = new Set(cursor ? [cursor] : []);

  while (hasNext && cursor && pages < maxPages && Date.now() < deadline) {
    pages++;
    const vars = {
      alwaysIncludeAudioRooms: true,
      count: 9,
      cursor,
      id: String(page.pageId),
      pageID: String(page.pageId),
      scale: 4,
      showReactions: true,
      useDefaultActor: false,
    };
    let res = await fbGraphQL({
      tokens,
      cookies: combinedCookies,
      referer,
      docId,
      friendlyName: 'PagesCometChannelTabAllVideosCardImplPaginationQuery',
      variables: vars,
      timeoutMs: 30000,
    });
    if (res.error && !discoveryDone) {
      discoveryDone = true;
      const freshDoc = await discoverFbPaginationDocId(page.html);
      if (freshDoc && freshDoc !== docId) {
        docId = freshDoc;
        cachedFbPaginationDocId = freshDoc;
        res = await fbGraphQL({
          tokens,
          cookies: combinedCookies,
          referer,
          docId,
          friendlyName: 'PagesCometChannelTabAllVideosCardImplPaginationQuery',
          variables: vars,
          timeoutMs: 30000,
        });
      }
    }
    if (res.error) {
      lastError = res.error;
      L.w(`FB pagination error (doc ${docId}, cookie=${userCookie ? 'yes' : 'no'}): ${res.error} | raw=${String(res.raw || '').slice(0, 240).replace(/\s+/g, ' ')}`);
      if (/1675004|rate limit|allowlist/i.test(res.error)) {
        refused = true;
        break;
      }
      if (/couldn't be processed|try again|temporar/i.test(res.error)) {
        await new Promise((r) => setTimeout(r, 1200));
        res = await fbGraphQL({
          tokens,
          cookies: combinedCookies,
          referer,
          docId,
          friendlyName: 'PagesCometChannelTabAllVideosCardImplPaginationQuery',
          variables: vars,
          timeoutMs: 30000,
        });
        if (res.error) lastError = res.error;
      }
      if (res.error) break;
    }
    let pageObj = null;
    for (const o of res.objects) {
      const data = findKeyDeep(o, 'data');
      const node = data && findKeyDeep(data, 'node');
      const av = node && findKeyDeep(node, 'all_videos');
      if (av) { pageObj = av; break; }
    }
    if (!pageObj) {
      for (const o of res.objects) {
        const av = findKeyDeep(o, 'all_videos');
        if (av) { pageObj = av; break; }
      }
    }
    if (!pageObj) {
      walkFbVideoNodes(res.objects, collected, seen);
      lastError = lastError || 'Facebook response me videos nahi mile';
      L.w(`FB pagination no all_videos (doc ${docId}) | raw=${String(res.raw || '').slice(0, 240).replace(/\s+/g, ' ')}`);
      break;
    }
    collectFbVideosFromAllVideos(pageObj, collected, seen);
    pageInfo = pageObj.page_info || {};
    const nextCursor = pageInfo.end_cursor || '';
    hasNext = !!pageInfo.has_next_page;
    if (!nextCursor || seenCursors.has(nextCursor)) break;
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  let graphRes = null;
  if (ownPageToken) {
    graphRes = await fetchFbGraphVideos(page.pageId, ownPageToken, collected, seen);
    L.i(`FB Graph API: ok=${graphRes.ok} new=${graphRes.count} complete=${graphRes.complete}${graphRes.error ? ' err=' + graphRes.error : ''}`);
    if (graphRes.ok && graphRes.count > 0 && graphRes.complete) {
      // Page token ne videos + reels dono edges complete paginate kar liye.
      truncated = false;
      refused = false;
      lastError = '';
      hasNext = false;
    }
  }

  if (!collected.length) {
    const why = lastError || rootError;
    return { ok: false, error: why ? ('Facebook scan fail: ' + why) : 'Page/profile me koi public video nahi mili' };
  }
  if (hasNext && !(graphRes && graphRes.ok && graphRes.complete)) truncated = true;

  let warning = lastError || '';
  if (truncated && refused) {
    if (userCookie) {
      warning = `Facebook ne cookie ke saath bhi aage ke videos block kiye (${lastError}). Cookie expire ho sakti hai — naya FB cookie paste karo.`;
    } else if (graphRes && !graphRes.ok && graphRes.error) {
      warning = `Facebook server IP se aage ke videos block kar raha hai — abhi ${collected.length} videos mile. Page token se Graph API bhi fail hua (${graphRes.error}). 🔗 URL dialog me Facebook cookies paste karo (c_user + xs) ya connected page token me pages_read_engagement permission do.`;
    } else {
      warning = `Facebook server IP se aage ke videos block kar raha hai — abhi ${collected.length} videos mile. 🔗 URL dialog me Facebook cookies paste karo (c_user + xs), phir SAARE videos scan honge.`;
    }
  }

  // Oldest first: sort by publish timestamp ascending; unknown timestamps go last
  // in reverse connection order.
  const ordered = collected.slice().sort((a, b) => {
    if (a.publishedAt && b.publishedAt) return a.publishedAt - b.publishedAt;
    if (a.publishedAt && !b.publishedAt) return -1;
    if (!a.publishedAt && b.publishedAt) return 1;
    return b._idx - a._idx;
  }).map((v) => ({
    urlKind: v.urlKind,
    urlId: v.urlId,
    uri: v.uri,
    name: v.name,
    publishedAt: v.publishedAt,
  }));

  const title = page.title || '';
  const label = title ? `Facebook: ${title}` : 'Facebook page/profile';
  L.i(`URL source FB: ${ordered.length} videos (${pages} pages, root unique)${truncated ? ' [truncated]' : ''} cookie=${userCookie ? 'yes' : 'no'}${lastError ? ' err=' + lastError : ''}`);
  return {
    ok: true,
    kind: 'facebook',
    sourceUrl: norm.sourceUrl,
    label,
    title,
    videos: ordered,
    truncated,
    pages,
    usedCookie: !!userCookie,
    warning,
  };
}

// ------------------------------------------------------------ public API

export async function scanUrlSource(input, opts = {}) {
  const norm = normalizeSource(input);
  if (!norm.ok) return norm;
  try {
    if (norm.kind === 'youtube') return await scanYoutube(norm, opts);
    if (norm.kind === 'facebook') return await scanFacebook(norm, opts);
    return { ok: false, error: 'URL source support nahi karta' };
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    L.e('URL scan threw: ' + msg);
    return { ok: false, error: 'Scan fail: ' + msg };
  }
}
