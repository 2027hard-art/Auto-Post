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

function parseRootPreloader(html) {
  const lsdM = /\["LSD",\[\],\{"token":"([^"]+)"\}/.exec(html);
  const lsd = lsdM ? lsdM[1] : '';
  const i = html.indexOf('"preloaderID":"adp_CometProfilePlusVideosRootQuery');
  if (i < 0) return { lsd, queryId: '', vars: null };
  const head = html.slice(i, i + 400);
  const qM = /"queryID":"(\d+)"/.exec(head);
  const vIdx = html.indexOf('"variables":', i);
  if (!qM || vIdx < 0 || vIdx - i > 4000) return { lsd, queryId: qM ? qM[1] : '', vars: null };
  const brace = html.indexOf('{', vIdx);
  if (brace < 0) return { lsd, queryId: qM[1], vars: null };
  const bal = parseBalancedJsonAt(html, brace);
  if (!bal) return { lsd, queryId: qM[1], vars: null };
  let vars = null;
  try { vars = JSON.parse(bal.raw); } catch {}
  return { lsd, queryId: qM[1], vars };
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

function collectFbVideosFromAllVideos(allVideos, collector, seen) {
  if (!allVideos || !Array.isArray(allVideos.edges)) return;
  for (const edge of allVideos.edges) {
    const node = edge && edge.node ? edge.node : null;
    if (!node) continue;
    const vid = String(node.id || (node.video && node.video.id) || '').trim();
    if (!/^\d+$/.test(vid) || seen.has(vid)) continue;
    seen.add(vid);
    const renderer = node.channel_tab_thumbnail_renderer || {};
    const video = renderer.video || node.video || node;
    const titleRaw =
      (video.video_title && video.video_title.text)
      || (node.video_title && node.video_title.text)
      || (video.savable_title && video.savable_title.text)
      || (video.creation_story && video.creation_story.message && video.creation_story.message.text)
      || (node.creation_story && node.creation_story.message && node.creation_story.message.text)
      || '';
    const pub = Number(video.publish_time || node.publish_time || 0) || 0;
    collector.push({
      urlKind: 'facebook',
      urlId: vid,
      uri: 'https://www.facebook.com/watch/?v=' + vid,
      name: cleanTitleText(titleRaw) || ('Facebook video ' + vid),
      publishedAt: pub ? pub * 1000 : 0,
      _idx: collector.length,
    });
  }
}

function extractFbPageData(html) {
  const titleM = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  const title = cleanTitleText(decodeHtml(titleM ? titleM[1] : ''));
  const root = parseRootPreloader(html);
  const pageId = root.vars && root.vars.pageID != null ? String(root.vars.pageID) : '';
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

async function fbGraphQL({ lsd, cookies, referer, docId, friendlyName, variables, timeoutMs = 30000 }) {
  const jazoest = '2' + Array.from(lsd).reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const body = new URLSearchParams({
    av: '0',
    __user: '0',
    __a: '1',
    __req: '3',
    dpr: '1',
    __ccg: 'UNKNOWN',
    lsd,
    jazoest,
    variables: JSON.stringify(variables),
    server_timestamps: 'true',
    doc_id: docId,
    fb_api_caller_class: 'RelayModern',
    fb_api_req_friendly_name: friendlyName,
  });
  const headers = {
    'User-Agent': UA,
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Content-Type': 'application/x-www-form-urlencoded',
    'Origin': 'https://www.facebook.com',
    'Referer': referer,
    'X-FB-LSD': lsd,
    'X-ASBD-ID': '129477',
    'X-FB-Friendly-Name': friendlyName,
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
    'Priority': 'u=1, i',
    'Cookie': cookies.join('; '),
  };
  const res = await fetch('https://www.facebook.com/api/graphql/', {
    method: 'POST',
    headers,
    body,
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

async function fetchFbVideosPage(norm) {
  const urls = [norm.videosUrl];
  // Fallback variants if facebook serves a desktop error shell.
  if (norm.kind === 'facebook' && norm.videosUrl) {
    urls.push(norm.videosUrl.replace('://www.facebook.com/', '://m.facebook.com/'));
    urls.push(norm.videosUrl.replace(/[?&]locale=en_US/g, ''));
  }
  let lastErr = '';
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: FB_PAGE_HEADERS,
        redirect: 'follow',
        signal: AbortSignal.timeout(30000),
      });
      const html = await res.text();
      const info = extractFbPageData(html);
      const cookies = fbCookiesFromResponse(res);
      if (!res.ok || !info.lsd || !info.queryId || !info.vars || !info.pageId) {
        lastErr = !res.ok ? `Facebook HTTP ${res.status}` : 'Page ka public videos data nahi mila';
        L.w(`FB page fetch unusable (${res.status}): ${url}`);
        continue;
      }
      if (/login\/?\?|You must log in|Log in to Facebook/i.test(html) && info.pageId === '') {
        lastErr = 'Facebook page/profile public nahi hai (login maang raha hai)';
        continue;
      }
      return {
        ok: true,
        html,
        referer: res.url || url,
        ...info,
        cookies,
      };
    } catch (e) {
      lastErr = e && e.message ? e.message : String(e);
    }
  }
  return { ok: false, error: lastErr || 'Facebook page fetch fail' };
}

async function scanFacebook(norm, opts = {}) {
  const maxPages = Math.max(1, Number(opts.maxPages) || Number(process.env.FB_MAX_PAGES) || 200);
  const deadline = Date.now() + Math.max(30000, Number(opts.timeoutMs) || Number(process.env.FB_SCAN_TIMEOUT_MS) || 210000);
  const page = await fetchFbVideosPage(norm);
  if (!page.ok) return { ok: false, error: page.error };

  const collected = [];
  const seen = new Set();
  let truncated = false;
  let lsd = page.lsd;
  let cookies = page.cookies;
  let referer = page.referer;

  // Initial root query gives the first page + cursor + first video metadata.
  const rootRes = await fbGraphQL({
    lsd,
    cookies,
    referer,
    docId: page.queryId,
    friendlyName: 'CometProfilePlusVideosRootQuery',
    variables: page.vars,
    timeoutMs: 30000,
  });
  if (rootRes.error && !/not logged in/i.test(rootRes.error)) {
    return { ok: false, error: 'Facebook scan fail: ' + rootRes.error };
  }
  let allVideos = null;
  let rootObjects = rootRes.objects;
  if (rootObjects.length) {
    const data = findKeyDeep(rootObjects.length === 1 ? rootObjects[0] : rootObjects, 'data');
    if (data) allVideos = findKeyDeep(data, 'all_videos');
    if (!allVideos) allVideos = findKeyDeep(rootObjects.length === 1 ? rootObjects[0] : rootObjects, 'all_videos');
  }
  if (!allVideos) {
    return { ok: false, error: 'Facebook page/profile ka videos data nahi mila (public videos check karo)' };
  }
  collectFbVideosFromAllVideos(allVideos, collected, seen);
  let pageInfo = allVideos.page_info || {};
  let cursor = pageInfo.end_cursor || '';
  let hasNext = !!pageInfo.has_next_page;
  L.i(`FB root: edges=${collected.length} hasNext=${hasNext} cursorLen=${String(cursor).length} pageId=${page.pageId} qid=${page.queryId}`);

  let docId = cachedFbPaginationDocId || FB_PAGINATION_DOC_ID_FALLBACK;
  let pages = 0;
  let discoveryDone = false;
  let lastError = '';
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
      lsd,
      cookies,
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
          lsd,
          cookies,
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
      L.w(`FB pagination error (doc ${docId}): ${res.error} | raw=${String(res.raw || '').slice(0, 240).replace(/\s+/g, ' ')}`);
      // One short retry for transient blocks.
      if (/couldn't be processed|try again|rate|temporar/i.test(res.error)) {
        await new Promise((r) => setTimeout(r, 1200));
        res = await fbGraphQL({
          lsd,
          cookies,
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
      // Some responses are not wrapped in data.node.
      for (const o of res.objects) {
        const av = findKeyDeep(o, 'all_videos');
        if (av) { pageObj = av; break; }
      }
    }
    if (!pageObj) {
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

  if (!collected.length) {
    return { ok: false, error: lastError ? ('Facebook scan fail: ' + lastError) : 'Page/profile me koi public video nahi mili' };
  }
  if (hasNext) truncated = true;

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
  L.i(`URL source FB: ${ordered.length} videos (${pages} pages)${truncated ? ' [truncated]' : ''}${lastError ? ' err=' + lastError : ''}`);
  return {
    ok: true,
    kind: 'facebook',
    sourceUrl: norm.sourceUrl,
    label,
    title,
    videos: ordered,
    truncated,
    pages,
    warning: lastError || '',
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
