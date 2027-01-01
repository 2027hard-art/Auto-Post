import fs from 'node:fs';
import { fetchText, postForm as httpPostForm, streamedRequest } from './http.js';
import { L } from './logger.js';

/**
 * Minimal Facebook Graph API client (no SDK).
 *
 * Video post:  POST /{page-id}/videos           (multipart, "source")
 * Reel:        POST /{page-id}/video_reels      (start -> rupload -> finish)
 */

export const VER = 'v27.0';
export const BASE = 'https://graph.facebook.com/' + VER;

function newRes() {
  return { ok: false, id: '', name: '', error: '', raw: '', uploadUrl: '' };
}

export function enc(s) {
  return encodeURIComponent(s == null ? '' : String(s));
}

function safe(url) {
  if (!url) return '';
  const q = String(url).indexOf('?');
  const u = q < 0 ? String(url) : String(url).slice(0, q);
  return u.split(BASE).join('');
}

function parse(body, idKey = 'id') {
  const r = newRes();
  r.raw = body == null ? '' : String(body);
  try {
    const o = JSON.parse(r.raw);
    if (o && o.error) {
      const e = o.error;
      r.error = `${e.message || 'unknown'} [code ${e.code || 0}${e.error_subcode !== undefined ? '/' + e.error_subcode : ''}]`;
      return r;
    }
    r.id = o[idKey] || '';
    r.name = o.name || '';
    r.uploadUrl = o.upload_url || '';
    r.ok = true;
  } catch (e) {
    r.error = 'Bad response: ' + (r.raw.length > 300 ? r.raw.slice(0, 300) : r.raw);
  }
  return r;
}

export async function get(url) {
  let r = newRes();
  try {
    L.d('GET ' + safe(url));
    const resp = await fetchText(url, { method: 'GET', timeout: 90000 });
    if (resp.error) {
      L.e('GET fail ' + safe(url) + ': ' + resp.error);
      r.error = String(resp.error);
      return r;
    }
    const code = resp.status;
    r = parse(resp.text, 'id');
    if (code >= 400 && (!r.error || !r.error.length)) r.error = 'HTTP ' + code;
    L.d('GET ' + code + ' ' + safe(url) + (r.ok ? '' : ' -> ' + r.error));
  } catch (e) {
    L.e('GET fail ' + safe(url) + ': ' + e);
    r.error = String(e);
  }
  return r;
}

export async function postForm(url, body, idKey = 'success') {
  let r = newRes();
  try {
    L.d('POST ' + safe(url));
    const resp = await httpPostForm(url, body, { timeout: 120000 });
    if (resp.error) {
      L.e('POST fail ' + safe(url) + ': ' + resp.error);
      r.error = String(resp.error);
      return r;
    }
    const code = resp.status;
    r = parse(resp.text, idKey);
    if (code >= 400 && (!r.error || !r.error.length)) r.error = 'HTTP ' + code;
    L.d('POST ' + code + ' ' + safe(url) + (r.ok ? '' : ' -> ' + r.error));
  } catch (e) {
    L.e('POST fail ' + safe(url) + ': ' + e);
    r.error = String(e);
  }
  return r;
}

// --------------------------------------------------------------- auth

export async function pageInfo(pageId, token) {
  return get(`${BASE}/${pageId}?fields=id,name&access_token=${enc(token)}`);
}

export async function myPages(userToken) {
  return get(`${BASE}/me/accounts?fields=id,name,access_token&limit=100&access_token=${enc(userToken)}`);
}

export async function exchange(appId, appSecret, shortToken) {
  return get(`${BASE}/oauth/access_token?grant_type=fb_exchange_token`
    + `&client_id=${enc(appId)}`
    + `&client_secret=${enc(appSecret)}`
    + `&fb_exchange_token=${enc(shortToken)}`);
}

// ------------------------------------------------------------ uploads

export async function uploadVideo(pageId, token, filePath, title, description) {
  const r = newRes();
  let sizeKb = 0;
  try {
    sizeKb = Math.floor(requireSize(filePath) / 1024);
  } catch {}
  L.i(`Video upload: ${filePath}  ${sizeKb} KB`);
  try {
    const boundary = '----ReelPost' + Math.floor(Math.random() * 0xffffffff).toString(16);
    const fields = [['access_token', token]];
    if (title != null && String(title).trim()) fields.push(['title', String(title).trim()]);
    fields.push(['description', description == null ? '' : String(description)]);
    fields.push(['published', 'true']);

    const chunks = [];
    for (const [k, v] of fields) {
      chunks.push(Buffer.from(`--${boundary}\r\n`, 'utf8'));
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${k}"\r\n\r\n`, 'utf8'));
      chunks.push(Buffer.from(String(v), 'utf8'));
      chunks.push(Buffer.from('\r\n', 'utf8'));
    }
    chunks.push(Buffer.from(`--${boundary}\r\n`, 'utf8'));
    // Neutral filename: the original may contain a flagged domain
    // (e.g. "fdown.net.mp4") which Facebook rejects.
    chunks.push(Buffer.from('Content-Disposition: form-data; name="source"; filename="video.mp4"\r\n', 'utf8'));
    chunks.push(Buffer.from('Content-Type: video/mp4\r\n\r\n', 'utf8'));
    const head = Buffer.concat(chunks);
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');

    const resp = await streamedRequest(`${BASE}/${pageId}/videos`, {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary },
      parts: [{ buffer: head }, { file: filePath }, { buffer: tail }],
      timeout: 16 * 60 * 1000,
    });
    if (resp.error) {
      L.e('Video upload fail', resp.error);
      r.error = String(resp.error);
      return r;
    }
    const code = resp.status;
    const parsed = parse(resp.text, 'id');
    Object.assign(r, parsed);
    if (code >= 400 && (!r.error || !r.error.length)) r.error = 'HTTP ' + code;
    L.i('Video upload response: HTTP ' + code + (r.ok ? ' ok id=' + r.id : ' err=' + r.error));
  } catch (e) {
    L.e('Video upload fail', e);
    r.error = String(e);
  }
  return r;
}

function fsStatSize(p) {
  return fs.statSync(p).size;
}

export async function uploadReel(pageId, token, filePath, description) {
  // 1. start
  const start = await postForm(
    `${BASE}/${pageId}/video_reels`,
    `upload_phase=start&file_size=${fsStatSize(filePath)}&access_token=${enc(token)}`,
    'video_id',
  );
  if (!start.ok) return start;
  if (!start.id || !start.uploadUrl) {
    const e = newRes();
    e.error = 'Reel start fail: ' + start.raw;
    return e;
  }

  // 2. binary upload
  const upErr = await uploadBinary(start.uploadUrl, token, filePath);
  if (upErr != null) {
    const e = newRes();
    e.error = 'Reel upload fail: ' + upErr;
    return e;
  }

  // 3. finish / publish
  const fin = await postForm(
    `${BASE}/${pageId}/video_reels`,
    'upload_phase=finish'
      + '&video_id=' + enc(start.id)
      + '&video_state=PUBLISHED'
      + '&description=' + enc(description == null ? '' : description)
      + '&access_token=' + enc(token),
  );
  if (!fin.ok) return fin;
  fin.id = start.id;
  fin.ok = true;
  return fin;
}

async function uploadBinary(url, token, filePath) {
  let size = 0;
  try {
    size = fsStatSize(filePath);
  } catch (e) {
    return String(e);
  }
  const resp = await streamedRequest(url, {
    method: 'POST',
    headers: {
      Authorization: 'OAuth ' + token,
      offset: '0',
      file_size: String(size),
      'Content-Type': 'application/octet-stream',
    },
    parts: [{ file: filePath }],
    timeout: 31 * 60 * 1000,
  });
  if (resp.error) return String(resp.error);
  if (resp.status >= 200 && resp.status < 300) return null;
  return `HTTP ${resp.status} ${resp.text.length > 200 ? resp.text.slice(0, 200) : resp.text}`;
}

export { parse as parseGraphResponse, newRes as newGraphRes };
