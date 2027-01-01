import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { Readable } from 'node:stream';
import { fetchText } from './http.js';
import { streamGet } from './http.js';
import { L } from './logger.js';

/** YouTube link parsing + innertube player calls + parallel stream download. */

export const YT_RE = /(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/;

const PLAYER_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';
const VISITOR_URL = 'https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false';

const VISIONOS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 '
  + '(KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const UA_ANDROID = 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip';
const PARALLEL_CONNS = 12;

export function videoId(raw) {
  if (raw == null) return null;
  const m = YT_RE.exec(String(raw).trim());
  if (m) return m[1];
  const s = String(raw).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  return null;
}

async function postJson(url, body, ua, clientNum, clientVer, visitorData) {
  const headers = {
    'Content-Type': 'application/json; charset=UTF-8',
    'User-Agent': ua,
    'X-YouTube-Client-Name': clientNum,
    'X-YouTube-Client-Version': clientVer,
    'X-Goog-Api-Format-Version': '2',
    'Accept-Language': 'en-US,en;q=0.9',
  };
  if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;
  const resp = await fetchText(url, { method: 'POST', headers, body, timeout: 60000 });
  if (resp.error) throw resp.error;
  L.d(`YT: POST -> HTTP ${resp.status} len=${resp.text.length}`);
  return resp.text;
}

function visionOsClient(visitorData) {
  const client = {
    clientName: 'VISIONOS',
    clientVersion: '1.02',
    clientId: '101',
    deviceMake: 'Apple',
    deviceModel: 'RealityDevice14,1',
    osName: 'visionOS',
    osVersion: '2.0.21O207',
    userAgent: VISIONOS_UA,
    hl: 'en',
    gl: 'US',
  };
  if (visitorData) client.visitorData = visitorData;
  return client;
}

export async function fetchVisitorData() {
  try {
    const body = JSON.stringify({ context: { client: visionOsClient(null) } });
    const resp = await postJson(VISITOR_URL, body, VISIONOS_UA, '101', '1.02', null);
    if (resp) {
      try {
        const j = JSON.parse(resp);
        const vd = j.visitorData || (j.responseContext && j.responseContext.visitorData) || '';
        if (vd) return vd;
      } catch {}
    }
  } catch (t) {
    L.w('YT: visitor_id endpoint failed: ' + t);
  }

  try {
    const res = await streamGet('https://www.youtube.com/watch?v=dQw4w9WgXcQ', {
      headers: { 'User-Agent': VISIONOS_UA, 'Accept-Language': 'en-US,en;q=0.9' },
      timeout: 30000,
    });
    const chunks = [];
    for await (const c of res) chunks.push(c);
    const html = Buffer.concat(chunks).toString('utf8');
    const m = /"visitorData"\s*:\s*"([^"]+)"/.exec(html);
    if (m) return m[1];
  } catch (t) {
    L.w('YT: watch scrape failed: ' + t);
  }
  return null;
}

async function fetchPlayer(id, clientName, clientVersion, clientNum, ua, extraJson, visitorData) {
  const client = {
    clientName,
    clientVersion,
    clientId: clientNum,
    userAgent: ua,
    hl: 'en',
    gl: 'US',
  };
  if (visitorData) client.visitorData = visitorData;
  try {
    const extra = JSON.parse(extraJson);
    for (const k of Object.keys(extra)) client[k] = extra[k];
  } catch {}
  const body = JSON.stringify({
    context: { client },
    videoId: id,
    contentCheckOk: true,
    racyCheckOk: true,
  });
  const resp = await postJson(PLAYER_URL, body, ua, clientNum, clientVersion, visitorData);
  if (!resp) return null;
  try {
    return JSON.parse(resp);
  } catch {
    return null;
  }
}

export async function tryClients(id, visitorData) {
  const configs = [
    ['VISIONOS', '1.02', '101', VISIONOS_UA,
      '{"deviceMake":"Apple","deviceModel":"RealityDevice14,1","osName":"visionOS","osVersion":"2.0.21O207"}'],
    ['TVHTML5_SIMPLY_EMBEDDED_PLAYER', '2.0', '85', WEB_UA, '{"clientScreen":"EMBED"}'],
    ['WEB_EMBEDDED_PLAYER', '1.20250101.00.00', '56', WEB_UA, '{}'],
  ];
  let last = null;
  for (const cfg of configs) {
    try {
      L.i('YT: trying ' + cfg[0]);
      const player = await fetchPlayer(id, cfg[0], cfg[1], cfg[2], cfg[3], cfg[4], visitorData);
      if (!player) {
        L.w(`YT: ${cfg[0]} -> null`);
        continue;
      }
      const playability = player.playabilityStatus || null;
      const st = playability ? (playability.status || '?') : '?';
      const rsn = playability ? (playability.reason || '') : '';
      const streaming = player.streamingData || null;
      const hasStreaming = !!streaming && (!!streaming.formats || !!streaming.adaptiveFormats);
      L.i(`YT: ${cfg[0]} status=${st} hasStreaming=${hasStreaming}${rsn ? ' reason=' + rsn : ''}`);
      if (st === 'OK' && hasStreaming) return { player, error: null };
      if (!last) last = { player: null, error: null };
      last.error = 'status=' + st + (rsn ? ': ' + rsn : '');
    } catch (t) {
      L.e(`YT: ${cfg[0]} threw`, t);
    }
  }
  return last;
}

export function pickMuxed(formats) {
  if (!formats) return null;
  let best360 = null;
  let best720 = null;
  for (const f of formats) {
    if (!f) continue;
    const mime = f.mimeType || '';
    if (!mime.startsWith('video/mp4')) continue;
    if (mime.includes('codecs') && !mime.includes('mp4a')) continue;
    const url = f.url || '';
    if (!url) continue;
    const hh = f.height || 0;
    if (hh >= 240 && hh <= 360) {
      if (best360 == null) best360 = url;
    } else if (hh > 360 && hh <= 720) {
      if (best720 == null) best720 = url;
    }
  }
  return best360 != null ? best360 : best720;
}

export function pickAdaptive(formats) {
  if (!formats) return null;
  let vUrl = null;
  let vBest = -1;
  let aUrl = null;
  let aBest = -1;
  for (const f of formats) {
    if (!f) continue;
    const mime = f.mimeType || '';
    const url = f.url || '';
    if (!url) continue;
    if (mime.startsWith('video/mp4')) {
      const hh = f.height || 0;
      if (hh > 720) continue;
      if (hh > vBest) {
        vBest = hh;
        vUrl = url;
      }
    } else if (mime.startsWith('audio/mp4')) {
      const br = f.bitrate || 0;
      if (br > aBest) {
        aBest = br;
        aUrl = url;
      }
    }
  }
  if (!vUrl || !aUrl) return null;
  return [vUrl, aUrl];
}

// ------------------------------------------------------------ download

export async function downloadParallel(url, outPath, progress, label) {
  let clen = -1;
  let rangeOk = false;
  try {
    const probe = await streamGet(url, {
      headers: { 'User-Agent': UA_ANDROID, Range: 'bytes=0-1023' },
      timeout: 20000,
    });
    const pcode = probe.statusCode || 0;
    if (pcode === 206) {
      const cr = probe.headers['content-range'];
      if (cr) {
        const slash = cr.lastIndexOf('/');
        if (slash > 0) {
          const n = parseInt(cr.slice(slash + 1), 10);
          if (!Number.isNaN(n)) clen = n;
        }
      }
      rangeOk = true;
    } else if (pcode === 200) {
      clen = parseInt(probe.headers['content-length'] || '-1', 10);
    }
    try {
      probe.destroy();
    } catch {}
  } catch (t) {
    L.w('ClipMaker.dl: probe failed: ' + t);
  }

  if (!rangeOk || clen < 2 * 1024 * 1024) {
    L.i(`ClipMaker.dl: single (range=${rangeOk} clen=${clen})`);
    await downloadSingle(url, outPath, progress, label);
    return;
  }

  const chunk = Math.max(1024 * 1024, Math.floor(clen / PARALLEL_CONNS));
  let nChunks = Math.ceil(clen / chunk);
  if (nChunks < 2) {
    await downloadSingle(url, outPath, progress, label);
    return;
  }
  L.i(`ClipMaker.dl: parallel ${nChunks} x ${Math.floor(chunk / 1024 / 1024)} MB`);

  try {
    const fd = fs.openSync(outPath, 'w');
    fs.ftruncateSync(fd, clen);
    fs.closeSync(fd);
  } catch (e) {
    L.w('ClipMaker.dl: preallocate fail: ' + e);
    await downloadSingle(url, outPath, progress, label);
    return;
  }

  let done = 0;
  let lastReport = 0;
  let failed = false;
  const report = (force) => {
    const now = Date.now();
    if (progress && (force || now - lastReport > 400)) {
      lastReport = now;
      const pct = Math.min(100, Math.floor((done * 100) / clen));
      progress(`${label} ${pct}%  (${Math.floor(done / 1048576)}/${Math.floor(clen / 1048576)} MB)`);
    }
  };

  const worker = async (idx) => {
    const start = idx * chunk;
    const end = idx === nChunks - 1 ? clen - 1 : Math.min(clen - 1, (idx + 1) * chunk - 1);
    const res = await streamGet(url, {
      headers: {
        'User-Agent': UA_ANDROID,
        Range: `bytes=${start}-${end}`,
        'Accept-Encoding': 'identity',
      },
      timeout: 180000,
    });
    const code = res.statusCode || 0;
    if (code !== 206 && code !== 200) {
      let errText = '';
      try {
        const chunks = [];
        for await (const c of res) chunks.push(c);
        errText = Buffer.concat(chunks).toString('utf8');
      } catch {}
      throw new Error(`Chunk HTTP ${code} ${errText.length > 100 ? errText.slice(0, 100) : errText}`);
    }
    if (code === 200 && start > 0) {
      try {
        res.destroy();
      } catch {}
      throw new Error('Chunk HTTP 200 (range ignored)');
    }
    const fh = await fsp.open(outPath, 'r+');
    try {
      let pos = code === 200 ? 0 : start;
      for await (const buf of res) {
        const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
        await fh.write(b, 0, b.length, pos);
        pos += b.length;
        done += b.length;
        report(false);
      }
    } finally {
      await fh.close();
    }
  };

  const results = await Promise.allSettled(
    Array.from({ length: nChunks }, (_, i) => worker(i)),
  );
  const firstErr = results.find((r) => r.status === 'rejected');
  if (firstErr) {
    L.e('ClipMaker.dl: chunk fail -> single retry', firstErr.reason);
    failed = true;
  }
  report(true);
  let size = -1;
  try {
    size = fs.statSync(outPath).size;
  } catch {}
  if (failed || size !== clen) {
    if (!failed) L.w('ClipMaker.dl: size mismatch -> single retry');
    try {
      fs.rmSync(outPath, { force: true });
    } catch {}
    await downloadSingle(url, outPath, progress, label);
  }
}

async function downloadSingle(url, outPath, progress, label) {
  const res = await streamGet(url, {
    headers: { 'User-Agent': UA_ANDROID, 'Accept-Encoding': 'identity' },
    timeout: 180000,
  });
  const code = res.statusCode || 0;
  if (code >= 400) {
    let errText = '';
    try {
      const chunks = [];
      for await (const c of res) chunks.push(c);
      errText = Buffer.concat(chunks).toString('utf8');
    } catch {}
    throw new Error(`HTTP ${code} ${errText.length > 100 ? errText.slice(0, 100) : errText}`);
  }
  const total = parseInt(res.headers['content-length'] || '-1', 10);
  const fh = await fsp.open(outPath, 'w');
  let done = 0;
  let lastPct = -1;
  try {
    for await (const buf of res) {
      const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
      await fh.write(b, 0, b.length);
      done += b.length;
      if (total > 0 && progress) {
        const pct = Math.floor((done * 100) / total);
        if (pct >= lastPct + 5) {
          lastPct = pct;
          progress(`${label} ${pct}%  (${Math.floor(done / 1048576)}/${Math.floor(total / 1048576)} MB)`);
        }
      }
    }
  } finally {
    await fh.close();
  }
}

export { Readable };
