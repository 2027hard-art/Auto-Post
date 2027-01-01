// Temporary diagnostics for Facebook pagination from Vercel (removed before final).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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
    queryId = (/"queryID":"(\d+)"/.exec(head) || [])[1] || '';
    const vIdx = html.indexOf('"variables":', i);
    if (vIdx >= 0 && vIdx - i <= 4000) {
      const brace = html.indexOf('{', vIdx);
      const bal = brace >= 0 ? parseBalancedJsonAt(html, brace) : null;
      if (bal) { try { vars = JSON.parse(bal.raw); } catch {} }
    }
    pageId = vars && vars.pageID != null ? String(vars.pageID) : '';
  }
  const tok = {
    lsd,
    rev: (/"__spin_r":(\d+)/.exec(html) || [])[1] || (/"server_revision":(\d+)/.exec(html) || [])[1] || '',
    spinB: (/"__spin_b":"([^"]+)"/.exec(html) || [])[1] || '',
    spinT: (/"__spin_t":(\d+)/.exec(html) || [])[1] || '',
    haste: (/"haste_session":"([^"]+)"/.exec(html) || [])[1] || '',
    hsi: (/"hsi":"([^"]+)"/.exec(html) || [])[1] || '',
    dtsg: (/"DTSGInitialData",\[\],\{"token":"([^"]+)"\}/.exec(html) || [])[1] || '',
  };
  return { res, html, queryId, vars, pageId, cookies: cookiesFrom(res), tok };
}
async function gql(s, v) {
  const { docId, friendlyName, variables, style = 'full', asbd = '359341' } = v;
  const t = s.tok;
  const lsd = t.lsd;
  const jazoest = '2' + Array.from(lsd).reduce((n, ch) => n + ch.charCodeAt(0), 0);
  let params;
  if (style === 'full') {
    params = {
      av: '0', __user: '0', __a: '1', __req: '1', __hs: t.haste, dpr: '1', __ccg: 'EXCELLENT',
      __rev: t.rev, __hsi: t.hsi, __comet_req: '15', lsd, jazoest,
      __spin_r: t.rev, __spin_b: t.spinB, __spin_t: t.spinT,
      fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: friendlyName,
      variables: JSON.stringify(variables), server_timestamps: 'true', doc_id: docId,
    };
    if (t.dtsg) params.fb_dtsg = t.dtsg;
  } else {
    params = {
      av: '0', __user: '0', __a: '1', __req: '3', dpr: '1', __ccg: 'UNKNOWN', lsd, jazoest,
      variables: JSON.stringify(variables), server_timestamps: 'true', doc_id: docId,
      fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: friendlyName,
    };
  }
  const headers = {
    'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9',
    'Content-Type': 'application/x-www-form-urlencoded',
    Origin: 'https://www.facebook.com', Referer: s.res.url || 'https://www.facebook.com/',
    'X-FB-LSD': lsd, 'X-ASBD-ID': asbd, 'X-FB-Friendly-Name': friendlyName,
    'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin',
    Priority: 'u=1, i', Cookie: s.cookies.join('; '),
  };
  const res = await fetch('https://www.facebook.com/api/graphql/', {
    method: 'POST', headers, body: new URLSearchParams(params), signal: AbortSignal.timeout(25000),
  });
  const text = await res.text();
  const objs = parseJsonObjects(text);
  let err = '', count = 0, hasAll = false, hasNext = null;
  for (const o of objs) {
    if (o && Array.isArray(o.errors) && o.errors.length) {
      err = o.errors.map((e) => `${e.message}[${e.code}]`).join('; ').slice(0, 160);
    }
    if (o && o.error) err = err || `err ${o.error}: ${o.errorSummary || o.errorDescription || ''}`.slice(0, 160);
    const data = findKeyDeep(o, 'data');
    const av = (data && findKeyDeep(data, 'all_videos')) || findKeyDeep(o, 'all_videos');
    if (av) {
      hasAll = true;
      if (Array.isArray(av.edges)) count = Math.max(count, av.edges.length);
      if (av.page_info) hasNext = av.page_info.has_next_page;
    }
  }
  return { status: res.status, err, count, hasAll, hasNext, raw: text.slice(0, 220), objs };
}

export async function diagFb2() {
  const out = {};
  const url = 'https://www.facebook.com/NASA/videos?locale=en_US';
  const A = await getPage(url);
  const root = await gql(A, { docId: A.queryId, friendlyName: 'CometProfilePlusVideosRootQuery', variables: A.vars, style: 'full' });
  out.root = root;
  out.tok = { ...A.tok, lsd: A.tok.lsd ? 'yes' : '' };
  let cursor = '';
  // find cursor from root response by re-fetching raw quickly? use A.vars no cursor; grab via regex on fresh root text not kept; do second request with raw capture
  const fullRoot = await fetch('https://www.facebook.com/api/graphql/', {
    method: 'POST',
    headers: {
      'User-Agent': UA, Accept: '*/*', 'Accept-Language': 'en-US,en;q=0.9',
      'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://www.facebook.com',
      Referer: A.res.url, 'X-FB-LSD': A.tok.lsd, 'X-ASBD-ID': '359341',
      'X-FB-Friendly-Name': 'CometProfilePlusVideosRootQuery',
      'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin',
      Cookie: A.cookies.join('; '),
    },
    body: new URLSearchParams({
      av: '0', __user: '0', __a: '1', __req: '1', __hs: A.tok.haste, dpr: '1', __ccg: 'EXCELLENT',
      __rev: A.tok.rev, __hsi: A.tok.hsi, __comet_req: '15', lsd: A.tok.lsd,
      jazoest: '2' + Array.from(A.tok.lsd).reduce((n, ch) => n + ch.charCodeAt(0), 0),
      __spin_r: A.tok.rev, __spin_b: A.tok.spinB, __spin_t: A.tok.spinT,
      fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: 'CometProfilePlusVideosRootQuery',
      variables: JSON.stringify(A.vars), server_timestamps: 'true', doc_id: A.queryId,
    }),
    signal: AbortSignal.timeout(25000),
  }).then((r) => r.text());
  const m = /"end_cursor":"([^"]+)"/.exec(fullRoot);
  cursor = m ? m[1] : '';
  out.cursorLen = cursor.length;
  const pageId = String(A.pageId);
  const baseVars = {
    alwaysIncludeAudioRooms: true, count: 9, cursor, id: pageId, pageID: pageId,
    scale: 4, showReactions: true, useDefaultActor: false,
  };
  const merged = { ...A.vars, ...baseVars };
  const pagName = 'PagesCometChannelTabAllVideosCardImplPaginationQuery';
  const doc = '29643863005208862';
  out.V1_full_tokens_merged = await gql(A, { docId: doc, friendlyName: pagName, variables: merged, style: 'full' });
  out.V2_full_tokens_base = await gql(A, { docId: doc, friendlyName: pagName, variables: baseVars, style: 'full' });
  out.V3_old_style_merged = await gql(A, { docId: doc, friendlyName: pagName, variables: merged, style: 'old' });
  out.V4_rootop_with_cursor = await gql(A, { docId: A.queryId, friendlyName: 'CometProfilePlusVideosRootQuery', variables: merged, style: 'full' });
  out.V5_full_tokens_asbd129 = await gql(A, { docId: doc, friendlyName: pagName, variables: merged, style: 'full', asbd: '129477' });
  // fresh page + full tokens merged
  const B = await getPage(url);
  const mergedB = { ...B.vars, ...baseVars };
  out.V6_fresh_full_merged = await gql(B, { docId: doc, friendlyName: pagName, variables: mergedB, style: 'full' });
  return out;
}

export async function diagFb3() {
  const out = {};
  const url = 'https://www.facebook.com/NASA/videos?locale=en_US';
  const A = await getPage(url);
  const root = await gql(A, { docId: A.queryId, friendlyName: 'CometProfilePlusVideosRootQuery', variables: A.vars, style: 'old' });
  const latest = root.objs && findKeyDeep(root.objs, 'latest_videos');
  const allv = root.objs && findKeyDeep(root.objs, 'all_videos');
  const shows = root.objs && findKeyDeep(root.objs, 'shows');
  out.root = { err: root.err, allCount: allv && allv.edges ? allv.edges.length : 0, latestCount: latest && latest.edges ? latest.edges.length : 0, latestHasNext: latest && latest.page_info ? latest.page_info.has_next_page : null };
  const pageId = String(A.pageId);
  const lcur = latest && latest.page_info ? latest.page_info.end_cursor : '';
  const acur = allv && allv.page_info ? allv.page_info.end_cursor : '';
  const test = async (label, docId, friendlyName, variables) => {
    try {
      const r = await gql(A, { docId, friendlyName, variables, style: 'old' });
      const lv = findKeyDeep(r.objs, 'latest_videos');
      const av = findKeyDeep(r.objs, 'all_videos');
      const sv = findKeyDeep(r.objs, 'shows');
      const series = findKeyDeep(r.objs, 'series_videos');
      const sel = lv || av || sv || series || null;
      out[label] = {
        err: r.err, raw: r.raw.slice(0, 120),
        latest: lv ? (lv.edges ? lv.edges.length : 'noedges') : null,
        allv: av ? (av.edges ? av.edges.length : 'noedges') : null,
        shows: sv ? (sv.edges ? sv.edges.length : 'noedges') : null,
        series: series ? (series.edges ? series.edges.length : 'noedges') : null,
        hasNext: sel && sel.page_info ? sel.page_info.has_next_page : null,
        cursorLen: sel && sel.page_info && sel.page_info.end_cursor ? sel.page_info.end_cursor.length : 0,
        keys: sel ? Object.keys(sel).slice(0, 8) : [],
      };
    } catch (e) { out[label] = { threw: String(e && e.message || e) }; }
  };
  await test('latest_6', '28893630133641002', 'CometChannelTabLatestVideosCardPaginationQuery', { id: pageId, count: 6, cursor: lcur, scale: 4, useDefaultActor: false });
  await test('latest_50', '28893630133641002', 'CometChannelTabLatestVideosCardPaginationQuery', { id: pageId, count: 50, cursor: lcur, scale: 4, useDefaultActor: false });
  await test('latest_50_nocursor', '28893630133641002', 'CometChannelTabLatestVideosCardPaginationQuery', { id: pageId, count: 50, scale: 4, useDefaultActor: false });
  await test('latest_50_idfull', '28893630133641002', 'CometChannelTabLatestVideosCardPaginationQuery', { id: pageId, count: 50, cursor: lcur, scale: 4, useDefaultActor: false, pageID: pageId });
  await test('allv_control', '29643863005208862', 'PagesCometChannelTabAllVideosCardImplPaginationQuery', { alwaysIncludeAudioRooms: true, count: 9, cursor: acur, id: pageId, pageID: pageId, scale: 4, showReactions: true, useDefaultActor: false });
  // series test: use first show id
  let showId = '';
  const s0 = shows && shows.edges && shows.edges[0] && shows.edges[0].node;
  if (s0) showId = String(s0.id || (s0.channel_tab_series_card_renderer && s0.channel_tab_series_card_renderer.videolist && s0.channel_tab_series_card_renderer.videolist.id) || '');
  out.showId = showId;
  if (showId) {
    const sv = s0.channel_tab_series_card_renderer && s0.channel_tab_series_card_renderer.videolist && s0.channel_tab_series_card_renderer.videolist.series_videos;
    const scur = sv && sv.page_info ? sv.page_info.end_cursor : '';
    await test('series_4_showid', '28649172828093274', 'CometChannelTabSeriesCardPaginationQuery', { id: showId, count: 4, cursor: scur, scale: 4, useDefaultActor: false });
    await test('series_4_pageid', '28649172828093274', 'CometChannelTabSeriesCardPaginationQuery', { id: pageId, count: 4, cursor: scur, scale: 4, useDefaultActor: false });
  }
  return out;
}


export async function diagFb4() {
  const out = {};
  const repoBin = path.join(process.cwd(), 'bin');
  const wrapper = path.join(repoBin, 'curl_chrome131');
  const rawBin = path.join(repoBin, 'curl-impersonate');
  out.files = {
    wrapper: fs.existsSync(wrapper), raw: fs.existsSync(rawBin),
    wrapperSize: fs.existsSync(wrapper) ? fs.statSync(wrapper).size : 0,
    rawSize: fs.existsSync(rawBin) ? fs.statSync(rawBin).size : 0,
  };
  try { fs.chmodSync(wrapper, 0o755); fs.chmodSync(rawBin, 0o755); } catch {}
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fbc-'));
  const run = (bin, args, timeout = 45000) => {
    const r = spawnSync(bin, args, { encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024 });
    return { status: r.status, err: r.error ? String(r.error.message || r.error) : (r.stderr || '').slice(0, 400), stdout: r.stdout || '' };
  };
  out.ver = run(wrapper, ['--version'], 15000);
  const curlBin = (() => {
    for (const p of ['/usr/bin/curl', '/bin/curl', '/usr/local/bin/curl']) if (fs.existsSync(p)) return p;
    return 'curl';
  })();
  out.sysCurl = run(curlBin, ['--version'], 10000);

  const url = 'https://www.facebook.com/NASA/videos?locale=en_US';
  const htmlFile = path.join(tmp, 'page.html');
  const jar = path.join(tmp, 'jar.txt');
  const pageRun = run(wrapper, ['-sS', '-L', '-c', jar, '-o', htmlFile, url]);
  out.pageRun = { status: pageRun.status, err: pageRun.err.slice(0, 250) };
  if (!fs.existsSync(htmlFile)) return out;
  const html = fs.readFileSync(htmlFile, 'utf8');
  out.page = { len: html.length, hasRoot: html.includes('CometProfilePlusVideosRootQuery') };
  const lsd = (/\["LSD",\[\],\{"token":"([^"]+)"\}/.exec(html) || [])[1] || '';
  const i = html.indexOf('"preloaderID":"adp_CometProfilePlusVideosRootQuery');
  let queryId = '', vars = null, pageId = '';
  if (i >= 0) {
    queryId = (/"queryID":"(\d+)"/.exec(html.slice(i, i + 400)) || [])[1] || '';
    const vIdx = html.indexOf('"variables":', i);
    if (vIdx >= 0 && vIdx - i <= 4000) {
      const brace = html.indexOf('{', vIdx);
      const bal = brace >= 0 ? parseBalancedJsonAt(html, brace) : null;
      if (bal) { try { vars = JSON.parse(bal.raw); } catch {} }
      pageId = vars && vars.pageID != null ? String(vars.pageID) : '';
    }
  }
  out.page.lsd = !!lsd; out.page.queryId = queryId; out.page.pageId = pageId;
  if (!lsd || !queryId || !vars) return out;

  const jazoest = '2' + Array.from(lsd).reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const postGql = (label, docId, friendlyName, variables) => {
    const bodyFile = path.join(tmp, label + '.body');
    const outFile = path.join(tmp, label + '.out');
    const params = new URLSearchParams({
      av: '0', __user: '0', __a: '1', __req: '1', dpr: '1', __ccg: 'EXCELLENT',
      lsd, jazoest, __comet_req: '15',
      fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: friendlyName,
      variables: JSON.stringify(variables), server_timestamps: 'true', doc_id: docId,
    });
    fs.writeFileSync(bodyFile, params.toString());
    const r = run(wrapper, [
      '-sS', '-b', jar, '-X', 'POST', 'https://www.facebook.com/api/graphql/',
      '-H', 'Accept: */*', '-H', 'Content-Type: application/x-www-form-urlencoded',
      '-H', 'Origin: https://www.facebook.com', '-H', 'Referer: https://www.facebook.com/NASA/videos?locale=en_US',
      '-H', 'Sec-Fetch-Mode: cors', '-H', 'Sec-Fetch-Site: same-origin', '-H', 'Sec-Fetch-Dest: empty',
      '-H', 'Sec-Fetch-User:', '-H', 'Priority: u=1, i',
      '-H', 'X-FB-LSD: ' + lsd, '-H', 'X-ASBD-ID: 359341', '-H', 'X-FB-Friendly-Name: ' + friendlyName,
      '--data-binary', '@' + bodyFile, '-o', outFile,
    ], 45000);
    let text = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
    const errM = /"errors":\[\{[^}]*"message":"([^"]+)"[^}]*"code":(\d+)/.exec(text);
    let count = 0, hasNext = null;
    const objs = parseJsonObjects(text);
    for (const o of objs) {
      const av = findKeyDeep(o, 'all_videos');
      if (av) { if (Array.isArray(av.edges)) count = Math.max(count, av.edges.length); if (av.page_info) hasNext = av.page_info.has_next_page; }
    }
    return { label, status: r.status, err: r.err.slice(0, 250), htmlLen: text.length, gqlErr: errM ? `${errM[1]}[${errM[2]}]` : '', count, hasNext, head: text.slice(0, 180).replace(/\s+/g, ' ') };
  };

  const root = postGql('root', queryId, 'CometProfilePlusVideosRootQuery', vars);
  out.root = root;
  const rootFile = path.join(tmp, 'root.out');
  let cursor = '', gotRoot = '';
  if (fs.existsSync(rootFile)) gotRoot = fs.readFileSync(rootFile, 'utf8');
  const cm = /"all_videos":\{[^{}]*?"edges":\[[\s\S]*?"page_info":\{"end_cursor":"([^"]+)"/.exec(gotRoot) || /"end_cursor":"([^"]+)"/.exec(gotRoot);
  cursor = cm ? cm[1] : '';
  out.cursorLen = cursor.length;
  const baseVars = { alwaysIncludeAudioRooms: true, count: 9, cursor, id: pageId, pageID: pageId, scale: 4, showReactions: true, useDefaultActor: false };
  out.pagination = postGql('pagination', '29643863005208862', 'PagesCometChannelTabAllVideosCardImplPaginationQuery', baseVars);
  out.paginationMerged = postGql('pagination2', '29643863005208862', 'PagesCometChannelTabAllVideosCardImplPaginationQuery', { ...vars, ...baseVars });
  return out;
}


export async function diagFb5() {
  const out = { tried: 0, ok: [], fails: {} };
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fbp-'));
  const wrapper = path.join(process.cwd(), 'bin', 'curl_chrome131');
  try { fs.chmodSync(wrapper, 0o755); fs.chmodSync(path.join(process.cwd(), 'bin', 'curl-impersonate'), 0o755); } catch {}

  const lists = [
    'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/countries/IN/data.txt',
    'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/countries/BD/data.txt',
    'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/countries/US/data.txt',
    'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/countries/GB/data.txt',
    'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/countries/DE/data.txt',
    'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/countries/SG/data.txt',
    'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/countries/AE/data.txt',
    'https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt',
    'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt',
  ];
  const texts = await Promise.all(lists.map(async (u) => {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(12000) }); return r.ok ? await r.text() : ''; } catch { return ''; }
  }));
  const seen = new Set();
  const proxies = [];
  for (const t of texts) {
    for (const line of String(t).split(/\r?\n/)) {
      const x = line.trim().replace(/^https?:\/\//, '');
      if (!/^\d+\.\d+\.\d+\.\d+:\d+$/.test(x) || seen.has(x)) continue;
      seen.add(x);
      proxies.push('http://' + x);
    }
  }
  out.pool = proxies.length;
  // deterministic shuffle
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = proxies.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [proxies[i], proxies[j]] = [proxies[j], proxies[i]]; }
  const candidates = proxies.slice(0, 36);

  const run = (bin, args, timeout) => {
    const r = spawnSync(bin, args, { encoding: 'utf8', timeout, maxBuffer: 8 * 1024 * 1024 });
    return { status: r.status, err: (r.stderr || '').slice(0, 120) + (r.error ? ' ' + r.error.message : ''), stdout: r.stdout || '' };
  };
  const attempt = (proxy) => {
    const dir = fs.mkdtempSync(path.join(tmpRoot, 'p-'));
    const jar = path.join(dir, 'jar');
    const pageFile = path.join(dir, 'page');
    const common = ['-sS', '-x', proxy, '--connect-timeout', '4', '--max-time', '10', '-b', jar, '-c', jar];
    const pg = run(wrapper, [...common, '-L', '-o', pageFile, 'https://www.facebook.com/NASA/videos?locale=en_US'], 15000);
    if (!fs.existsSync(pageFile)) return { ok: false, stage: 'get', st: pg.status, err: pg.err };
    const html = fs.readFileSync(pageFile, 'utf8');
    const lsd = (/\["LSD",\[\],\{"token":"([^"]+)"\}/.exec(html) || [])[1] || '';
    const i = html.indexOf('"preloaderID":"adp_CometProfilePlusVideosRootQuery');
    let queryId = '', vars = null, pageId = '';
    if (i >= 0) {
      queryId = (/"queryID":"(\d+)"/.exec(html.slice(i, i + 400)) || [])[1] || '';
      const vIdx = html.indexOf('"variables":', i);
      if (vIdx >= 0 && vIdx - i <= 4000) {
        const brace = html.indexOf('{', vIdx);
        const bal = brace >= 0 ? parseBalancedJsonAt(html, brace) : null;
        if (bal) { try { vars = JSON.parse(bal.raw); } catch {} }
        pageId = vars && vars.pageID != null ? String(vars.pageID) : '';
      }
    }
    if (!lsd || !queryId || !vars) return { ok: false, stage: 'parse', len: html.length };
    const jazoest = '2' + Array.from(lsd).reduce((n, ch) => n + ch.charCodeAt(0), 0);
    const gql = (label, docId, friendlyName, variables) => {
      const bodyFile = path.join(dir, label + '.body');
      const outFile = path.join(dir, label + '.out');
      const params = new URLSearchParams({
        av: '0', __user: '0', __a: '1', __req: '1', dpr: '1', __ccg: 'EXCELLENT',
        lsd, jazoest, __comet_req: '15',
        fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: friendlyName,
        variables: JSON.stringify(variables), server_timestamps: 'true', doc_id: docId,
      });
      fs.writeFileSync(bodyFile, params.toString());
      const r = run(wrapper, [
        ...common, '-X', 'POST', 'https://www.facebook.com/api/graphql/',
        '-H', 'Accept: */*', '-H', 'Content-Type: application/x-www-form-urlencoded',
        '-H', 'Origin: https://www.facebook.com', '-H', 'Referer: https://www.facebook.com/NASA/videos?locale=en_US',
        '-H', 'Sec-Fetch-Mode: cors', '-H', 'Sec-Fetch-Site: same-origin', '-H', 'Sec-Fetch-Dest: empty',
        '-H', 'Sec-Fetch-User:', '-H', 'Priority: u=1, i', '-H', 'X-FB-LSD: ' + lsd,
        '-H', 'X-ASBD-ID: 359341', '-H', 'X-FB-Friendly-Name: ' + friendlyName,
        '--data-binary', '@' + bodyFile, '-o', outFile,
      ], 15000);
      let text = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
      let count = 0, hasNext = null, err = '';
      const em = /"errors":\[\{[^}]*"message":"([^"]+)"[^}]*"code":(\d+)/.exec(text);
      if (em) err = `${em[1]}[${em[2]}]`;
      if (text.includes('<!DOCTYPE')) err = 'html:' + text.slice(0, 80).replace(/\s+/g, ' ');
      const objs = parseJsonObjects(text);
      for (const o of objs) {
        const av = findKeyDeep(o, 'all_videos');
        if (av) { if (Array.isArray(av.edges)) count = Math.max(count, av.edges.length); if (av.page_info) hasNext = av.page_info.has_next_page; }
      }
      return { text, count, hasNext, err, ast: r.status, aerr: r.err };
    };
    const root = gql('root', queryId, 'CometProfilePlusVideosRootQuery', vars);
    if (!root.count) return { ok: false, stage: 'root', err: root.err || ('st' + root.ast + ':' + root.aerr), len: html.length };
    const cm = /"all_videos":\{[\s\S]*?"page_info":\{"end_cursor":"([^"]+)"/.exec(root.text) || /"end_cursor":"([^"]+)"/.exec(root.text);
    const cursor = cm ? cm[1] : '';
    if (!cursor) return { ok: false, stage: 'cursor', rootCount: root.count };
    const pv = { alwaysIncludeAudioRooms: true, count: 9, cursor, id: pageId, pageID: pageId, scale: 4, showReactions: true, useDefaultActor: false };
    const pag = gql('pag', '29643863005208862', 'PagesCometChannelTabAllVideosCardImplPaginationQuery', pv);
    if (!pag.count) return { ok: false, stage: 'pag', err: pag.err || ('st' + pag.ast + ':' + pag.aerr), rootCount: root.count, rootHasNext: root.hasNext };
    return { ok: true, proxy, rootCount: root.count, pagCount: pag.count, hasNext: pag.hasNext };
  };

  let next = 0;
  const results = [];
  const worker = async () => {
    while (next < candidates.length) {
      const idx = next++;
      const proxy = candidates[idx];
      let r;
      try { r = attempt(proxy); } catch (e) { r = { ok: false, stage: 'throw', err: String(e && e.message || e) }; }
      out.tried++;
      if (r.ok) { out.ok.push(r); }
      else { const k = r.stage + ':' + String(r.err || '').slice(0, 50); out.fails[k] = (out.fails[k] || 0) + 1; }
      results.push({ proxy, ...r });
      if (out.ok.length >= 2) break;
    }
  };
  await Promise.all(Array.from({ length: 8 }, () => worker()));
  out.results = results;
  return out;
}
