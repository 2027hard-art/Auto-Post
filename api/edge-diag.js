// Temporary edge-runtime diagnostic (removed before final).
export const config = { runtime: 'edge' };

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PAGE_HEADERS = {
  'User-Agent': UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-Dest': 'document',
  'Upgrade-Insecure-Requests': '1',
};
function balanced(text, start) {
  let depth = 0, inStr = false, esc = false;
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
    else if (c === '}') { depth--; if (depth === 0) return { raw: text.slice(start, i + 1), end: i + 1 }; }
  }
  return null;
}
function parseObjects(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i++;
    if (i >= text.length) break;
    if (text.startsWith('for (;;);', i)) { i += 9; continue; }
    if (text[i] !== '{') { const j = text.indexOf('{', i); if (j < 0) break; i = j; }
    const b = balanced(text, i);
    if (!b) break;
    try { out.push(JSON.parse(b.raw)); } catch {}
    i = b.end;
  }
  return out;
}
function findKey(root, key) {
  const stack = [root];
  while (stack.length) {
    const o = stack.pop();
    if (!o || typeof o !== 'object') continue;
    if (!Array.isArray(o) && Object.prototype.hasOwnProperty.call(o, key)) return o[key];
    const vals = Array.isArray(o) ? o : Object.values(o);
    for (let i = vals.length - 1; i >= 0; i--) stack.push(vals[i]);
  }
  return null;
}
function cookiesFrom(res) {
  const out = [];
  try {
    for (const line of res.headers.getSetCookie()) {
      const kv = String(line).split(';')[0].trim();
      if (kv) out.push(kv);
    }
  } catch {}
  return out;
}
async function gql({ lsd, cookies, referer, docId, friendlyName, variables }) {
  const jazoest = '2' + Array.from(lsd).reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const body = new URLSearchParams({
    av: '0', __user: '0', __a: '1', __req: '3', dpr: '1', __ccg: 'UNKNOWN', lsd, jazoest,
    variables: JSON.stringify(variables), server_timestamps: 'true', doc_id: docId,
    fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: friendlyName,
  });
  const res = await fetch('https://www.facebook.com/api/graphql/', {
    method: 'POST',
    headers: {
      'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9',
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: 'https://www.facebook.com', Referer: referer,
      'X-FB-LSD': lsd, 'X-ASBD-ID': '129477', 'X-FB-Friendly-Name': friendlyName,
      'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin',
      Cookie: cookies.join('; '),
    },
    body,
    signal: AbortSignal.timeout(25000),
  });
  const text = await res.text();
  const objs = parseObjects(text);
  let err = '', count = 0, av = null;
  for (const o of objs) {
    if (o && Array.isArray(o.errors) && o.errors.length) err = o.errors.map((e) => `${e.message}[${e.code}]`).join('; ');
    if (!av) {
      const data = findKey(o, 'data');
      const node = data && findKey(data, 'node');
      av = (node && findKey(node, 'all_videos')) || (data && findKey(data, 'all_videos')) || findKey(o, 'all_videos');
    }
  }
  if (av && Array.isArray(av.edges)) count = av.edges.length;
  return { err, count, pageInfo: av && av.page_info, raw: text.slice(0, 200) };
}

export default async function handler() {
  const out = {};
  try {
    const ipRes = await fetch('https://ipinfo.io/json', { signal: AbortSignal.timeout(8000) });
    out.ipinfo = await ipRes.json();
  } catch (e) { out.ipinfo = { error: String(e && e.message || e) }; }
  try {
    const url = 'https://www.facebook.com/NASA/videos?locale=en_US';
    const res = await fetch(url, { headers: PAGE_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(25000) });
    const html = await res.text();
    const lsd = (/"LSD",\[\],\{"token":"([^"]+)"\}/.exec(html) || [])[1] || '';
    const i = html.indexOf('"preloaderID":"adp_CometProfilePlusVideosRootQuery');
    const head = i >= 0 ? html.slice(i, i + 400) : '';
    const queryId = (/"queryID":"(\d+)"/.exec(head) || [])[1] || '';
    let vars = null;
    if (i >= 0) {
      const vIdx = html.indexOf('"variables":', i);
      const brace = vIdx >= 0 ? html.indexOf('{', vIdx) : -1;
      const b = brace >= 0 ? balanced(html, brace) : null;
      if (b) { try { vars = JSON.parse(b.raw); } catch {} }
    }
    const cookies = cookiesFrom(res);
    const pageId = vars && vars.pageID != null ? String(vars.pageID) : '';
    out.page = { status: res.status, len: html.length, lsd: !!lsd, qid: queryId, pageId, cookies: cookies.length };
    const root = await gql({ lsd, cookies, referer: res.url || url, docId: queryId, friendlyName: 'CometProfilePlusVideosRootQuery', variables: vars });
    out.root = { err: root.err, count: root.count, hasNext: root.pageInfo && root.pageInfo.has_next_page, cursorLen: root.pageInfo && root.pageInfo.end_cursor ? root.pageInfo.end_cursor.length : 0, raw: root.raw };
    const pagVars = {
      alwaysIncludeAudioRooms: true, count: 9, cursor: root.pageInfo && root.pageInfo.end_cursor || '',
      id: pageId, pageID: pageId, scale: 4, showReactions: true, useDefaultActor: false,
      ...vars,
    };
    const pag = await gql({ lsd, cookies, referer: res.url || url, docId: '29643863005208862', friendlyName: 'PagesCometChannelTabAllVideosCardImplPaginationQuery', variables: pagVars });
    out.pag = { err: pag.err, count: pag.count, hasNext: pag.pageInfo && pag.pageInfo.has_next_page, raw: pag.raw };
  } catch (e) {
    out.error = String(e && e.stack ? e.stack : e);
  }
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
}
