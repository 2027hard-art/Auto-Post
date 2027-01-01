// Temporary diagnostics for Facebook pagination from Vercel (removed before final).
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const H = {
  'User-Agent': UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-Dest': 'document',
  'Upgrade-Insecure-Requests': '1',
};

function parseBalancedJsonAt(text, start) {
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
    else if (c === '}') {
      depth--;
      if (depth === 0) return { raw: text.slice(start, i + 1), end: i + 1 };
    }
  }
  return null;
}

function parseJsonObjects(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i++;
    if (i >= text.length) break;
    if (text.startsWith('for (;;);', i)) { i += 9; continue; }
    if (text[i] !== '{') {
      const j = text.indexOf('{', i);
      if (j < 0) break;
      i = j;
    }
    const bal = parseBalancedJsonAt(text, i);
    if (!bal) break;
    try { out.push(JSON.parse(bal.raw)); } catch {}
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
    if (Array.isArray(o)) for (let i = o.length - 1; i >= 0; i--) stack.push(o[i]);
    else { const vals = Object.values(o); for (let i = vals.length - 1; i >= 0; i--) stack.push(vals[i]); }
  }
  return null;
}

function cookiesFrom(res) {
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

async function getPage(url) {
  const res = await fetch(url, { headers: H, redirect: 'follow', signal: AbortSignal.timeout(25000) });
  const html = await res.text();
  const lsd = (/\["LSD",\[\],\{"token":"([^"]+)"\}/.exec(html) || [])[1] || '';
  const i = html.indexOf('"preloaderID":"adp_CometProfilePlusVideosRootQuery');
  let queryId = '', vars = null, pageId = '';
  if (i >= 0) {
    const head = html.slice(i, i + 400);
    queryId = (/\"queryID\":\"(\d+)\"/.exec(head) || [])[1] || '';
    const vIdx = html.indexOf('"variables":', i);
    if (vIdx >= 0 && vIdx - i <= 4000) {
      const brace = html.indexOf('{', vIdx);
      const bal = brace >= 0 ? parseBalancedJsonAt(html, brace) : null;
      if (bal) { try { vars = JSON.parse(bal.raw); } catch {} }
    }
    pageId = vars && vars.pageID != null ? String(vars.pageID) : '';
  }
  const spin = {
    spin_r: (/\"__spin_r\":(\d+)/.exec(html) || [])[1] || '',
    spin_b: (/\"__spin_b\":\"([^\"]+)\"/.exec(html) || [])[1] || '',
    spin_t: (/\"__spin_t\":(\d+)/.exec(html) || [])[1] || '',
    rev: (/\"__rev\":(\d+)/.exec(html) || [])[1] || '',
    hs: (/\"__hs\":\"([^\"]+)\"/.exec(html) || [])[1] || '',
  };
  return { res, html, lsd, queryId, vars, pageId, cookies: cookiesFrom(res), spin };
}

async function gql(s, { docId, friendlyName, variables, extra = {}, host = 'https://www.facebook.com/api/graphql/', useHost = false }) {
  const lsd = s.lsd;
  const jazoest = '2' + Array.from(lsd).reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const params = {
    av: '0', __user: '0', __a: '1', __req: '3', dpr: '1', __ccg: 'UNKNOWN',
    lsd, jazoest, variables: JSON.stringify(variables), server_timestamps: 'true',
    doc_id: docId, fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: friendlyName,
    ...extra,
  };
  if (useHost) delete params.__a;
  const headers = {
    'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9',
    'Content-Type': 'application/x-www-form-urlencoded',
    Referer: s.res.url || 'https://www.facebook.com/', 'X-FB-LSD': lsd, 'X-ASBD-ID': '129477',
    'X-FB-Friendly-Name': friendlyName, 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin', Priority: 'u=1, i', Cookie: s.cookies.join('; '),
  };
  if (!host.startsWith('https://www.facebook.com')) headers.Origin = new URL(host).origin;
  else headers.Origin = 'https://www.facebook.com';
  const res = await fetch(host, { method: 'POST', headers, body: new URLSearchParams(params), signal: AbortSignal.timeout(25000) });
  const text = await res.text();
  const objs = parseJsonObjects(text);
  let err = '';
  let av = null;
  for (const o of objs) {
    if (o && o.error) err = JSON.stringify(o.error).slice(0, 200);
    if (o && Array.isArray(o.errors) && o.errors.length) err = o.errors.map((e) => `${e.message}[${e.code}]`).join('; ').slice(0, 200);
    if (!av) {
      const data = findKeyDeep(o, 'data');
      const node = data && findKeyDeep(data, 'node');
      av = (node && findKeyDeep(node, 'all_videos')) || (data && findKeyDeep(data, 'all_videos')) || findKeyDeep(o, 'all_videos');
    }
  }
  let count = 0;
  if (av && Array.isArray(av.edges)) count = av.edges.length;
  return { status: res.status, err, count, raw: text.slice(0, 260), pageInfo: av && av.page_info, hasAll: !!av };
}

export async function diagFb() {
  const out = {};
  out.region = process.env.VERCEL_REGION || '';
  const url = 'https://www.facebook.com/NASA/videos?locale=en_US';
  const A = await getPage(url);
  out.A = { status: A.res.status, final: A.res.url, len: A.html.length, lsd: !!A.lsd, qid: A.queryId, pageId: A.pageId, vars: A.vars && Object.keys(A.vars), cookies: A.cookies.length, spin: A.spin };
  const rootVars = A.vars;
  const root = await gql(A, { docId: A.queryId, friendlyName: 'CometProfilePlusVideosRootQuery', variables: rootVars });
  out.root = { status: root.status, err: root.err, count: root.count, raw: root.raw.slice(0, 200), cursorLen: root.pageInfo && root.pageInfo.end_cursor ? root.pageInfo.end_cursor.length : 0, hasNext: root.pageInfo && root.pageInfo.has_next_page };
  let cursor = (root.pageInfo && root.pageInfo.end_cursor) || '';
  const pagVars = {
    alwaysIncludeAudioRooms: true, count: 9, cursor, id: String(A.pageId), pageID: String(A.pageId),
    scale: 4, showReactions: true, useDefaultActor: false,
  };
  const pagName = 'PagesCometChannelTabAllVideosCardImplPaginationQuery';
  // B: same session, plain (current behavior)
  const B = await gql(A, { docId: '29643863005208862', friendlyName: pagName, variables: pagVars });
  out.B_same = { status: B.status, err: B.err, count: B.count, raw: B.raw };
  // C: fresh page session, then pagination with cursor from A root
  const C = await getPage(url);
  const Cpag = await gql(C, { docId: '29643863005208862', friendlyName: pagName, variables: pagVars });
  out.C_fresh_session = { getStatus: C.res.status, lsd: !!C.lsd, pageId: C.pageId, status: Cpag.status, err: Cpag.err, count: Cpag.count, raw: Cpag.raw };
  // D: fresh session with extra browser params
  const D = await getPage(url);
  const extra = {};
  if (D.spin.spin_r) extra.__spin_r = D.spin.spin_r;
  if (D.spin.spin_b) extra.__spin_b = D.spin.spin_b;
  if (D.spin.spin_t) extra.__spin_t = D.spin.spin_t;
  if (D.spin.rev) extra.__rev = D.spin.rev;
  if (D.spin.hs) extra.__hs = D.spin.hs;
  extra.__comet_req = '15';
  extra.__jssesw = '1';
  const Dpag = await gql(D, { docId: '29643863005208862', friendlyName: pagName, variables: pagVars, extra });
  out.D_fresh_extra = { extra, status: Dpag.status, err: Dpag.err, count: Dpag.count, raw: Dpag.raw };
  // E: alternate hosts using fresh session D
  out.E_hosts = {};
  for (const host of ['https://web.facebook.com/api/graphql/', 'https://m.facebook.com/api/graphql/', 'https://mbasic.facebook.com/api/graphql/']) {
    try {
      const r = await gql(D, { docId: '29643863005208862', friendlyName: pagName, variables: pagVars, extra, host });
      out.E_hosts[host] = { status: r.status, err: r.err, count: r.count, raw: r.raw.slice(0, 160) };
    } catch (e) {
      out.E_hosts[host] = { threw: String(e && e.message ? e.message : e).slice(0, 120) };
    }
  }
  // F: discover doc id from page scripts
  try {
    const urls = [];
    const re = /<script[^>]+src="([^"]+\.js[^"]*)"/g;
    let m;
    while ((m = re.exec(D.html))) {
      const u = m[1].replace(/&amp;/g, '&');
      if (u.startsWith('https://static.xx.fbcdn.net/')) urls.push(u);
    }
    const found = [];
    for (const u of urls.slice(0, 25)) {
      try {
        const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
        const t = await r.text();
        if (t.includes('PagesCometChannelTabAllVideosCardImplPaginationQuery_facebookRelayOperation')) {
          const mm = /PagesCometChannelTabAllVideosCardImplPaginationQuery_facebookRelayOperation"[\s\S]{0,240}?"(\d{10,})"/.exec(t);
          found.push({ script: u.slice(-40), doc: mm ? mm[1] : '' });
        }
      } catch {}
    }
    out.F_discover = { scripts: urls.length, found };
  } catch (e) { out.F_discover = { error: String(e) }; }
  // G: alternative HTML routes for more items
  out.G_html = {};
  for (const [name, u] of [
    ['gbv', 'https://www.facebook.com/NASA/videos?locale=en_US&gbv=1'],
    ['sk', 'https://www.facebook.com/NASA/videos?locale=en_US&sk=videos'],
    ['reels', 'https://www.facebook.com/NASA/reels?locale=en_US'],
    ['photos', 'https://www.facebook.com/NASA/videos?locale=en_US&ref=page_internal'],
  ]) {
    try {
      const r = await fetch(u, { headers: H, redirect: 'follow', signal: AbortSignal.timeout(20000) });
      const t = await r.text();
      out.G_html[name] = { status: r.status, len: t.length, allVideos: t.includes('all_videos'), root: t.includes('CometProfilePlusVideosRootQuery'), lsd: t.includes('"LSD"') };
    } catch (e) { out.G_html[name] = { error: String(e).slice(0, 100) }; }
  }
  return out;
}
