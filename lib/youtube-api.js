import fs from 'node:fs';
import { fetchText, postForm, streamedRequest } from './http.js';
import { L } from './logger.js';

/** YouTube Data API v3 client — OAuth refresh-token + resumable upload. */

function newRes() {
  return { ok: false, videoId: '', channelName: '', channelId: '', error: '', raw: '' };
}

function enc(s) {
  try {
    return encodeURIComponent(s == null ? '' : String(s));
  } catch {
    return '';
  }
}

export async function getAccessToken(clientId, clientSecret, refreshToken) {
  const body = 'grant_type=refresh_token'
    + '&client_id=' + enc(clientId)
    + '&client_secret=' + enc(clientSecret)
    + '&refresh_token=' + enc(refreshToken);
  const resp = await postForm('https://oauth2.googleapis.com/token', body, { timeout: 60000 });
  if (resp.error) {
    L.e('YT token error', resp.error);
    return null;
  }
  const code = resp.status;
  L.d('YT token -> HTTP ' + code + ' len=' + resp.text.length);
  if (code !== 200) {
    L.e('YT token fail: ' + (resp.text.length > 200 ? resp.text.slice(0, 200) : resp.text));
    return null;
  }
  try {
    const at = JSON.parse(resp.text).access_token || '';
    return at || null;
  } catch {
    return null;
  }
}

export async function verify(clientId, clientSecret, refreshToken) {
  const r = newRes();
  const at = await getAccessToken(clientId, clientSecret, refreshToken);
  if (!at) {
    r.error = 'Access token nahi mila (credentials ya refresh token galat)';
    return r;
  }
  try {
    const resp = await fetchText('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + at },
      timeout: 60000,
    });
    if (resp.error) {
      r.error = String(resp.error);
      L.e('YT verify error', resp.error);
      return r;
    }
    const code = resp.status;
    L.d('YT verify -> HTTP ' + code);
    if (code !== 200) {
      r.error = `HTTP ${code}: ${resp.text.length > 200 ? resp.text.slice(0, 200) : resp.text}`;
      return r;
    }
    const items = JSON.parse(resp.text).items;
    if (!items || items.length === 0) {
      r.error = 'Channel nahi mila — account me YouTube channel banao pehle';
      return r;
    }
    const first = items[0];
    r.channelId = first.id || '';
    r.channelName = first.snippet ? (first.snippet.title || r.channelId) : r.channelId;
    r.ok = true;
    r.raw = resp.text;
  } catch (e) {
    r.error = String(e);
    L.e('YT verify error', e);
  }
  return r;
}

export async function upload(clientId, clientSecret, refreshToken, filePath, title, description, privacy) {
  const r = newRes();
  const at = await getAccessToken(clientId, clientSecret, refreshToken);
  if (!at) {
    r.error = 'Access token nahi mila';
    return r;
  }
  try {
    const size = fs.statSync(filePath).size;
    const body = JSON.stringify({
      snippet: { title, description, categoryId: '22' },
      status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
    });

    const initUrl = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';
    const init = await fetchText(initUrl, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + at,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(size),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body,
      timeout: 120000,
    });
    if (init.error) {
      r.error = 'Init ' + String(init.error);
      L.e('YT upload error', init.error);
      return r;
    }
    if (init.status !== 200) {
      const resp = init.text;
      r.error = `Init HTTP ${init.status}: ${resp.length > 200 ? resp.slice(0, 200) : resp}`;
      return r;
    }
    const uploadUrl = init.headers.get('location');
    if (!uploadUrl) {
      r.error = 'Upload URL nahi mila';
      return r;
    }
    L.i('YT upload URL ready, bytes=' + size);

    const put = await streamedRequest(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'video/mp4' },
      parts: [{ file: filePath }],
      timeout: 31 * 60 * 1000,
    });
    if (put.error) {
      r.error = String(put.error);
      L.e('YT upload error', put.error);
      return r;
    }
    const code2 = put.status;
    const resp2 = put.text;
    L.i('YT upload PUT -> HTTP ' + code2);
    if (code2 !== 200) {
      r.error = `Upload HTTP ${code2}: ${resp2.length > 200 ? resp2.slice(0, 200) : resp2}`;
      return r;
    }
    r.videoId = JSON.parse(resp2).id || '';
    r.ok = !!r.videoId;
    r.raw = resp2;
    if (!r.ok) r.error = 'No video id';
  } catch (e) {
    r.error = String(e);
    L.e('YT upload error', e);
  }
  return r;
}
