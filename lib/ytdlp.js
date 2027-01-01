import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Local yt-dlp helper. Primary YouTube extractor: yt-dlp handles the current
 * YouTube player changes (SABR / PoToken / n-sig) and gives direct media URLs
 * which are then downloaded by our own parallel downloader.
 * The old innertube flow in yt-download.js stays as a fallback.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function ensureExec(p) {
  if (!p || process.platform === 'win32') return p;
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return p;
  } catch {}
  try {
    const dir = path.join(os.tmpdir(), 'reelpost-bin');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, path.basename(p));
    const size = fs.statSync(p).size;
    let same = false;
    try {
      same = fs.statSync(dest).size === size;
    } catch {}
    if (!same) fs.copyFileSync(p, dest);
    fs.chmodSync(dest, 0o755);
    return dest;
  } catch {
    return p;
  }
}

let cachedBin = '';
function binPath() {
  if (cachedBin) return cachedBin;
  let p = '';
  const env = process.env.YTDLP_PATH;
  if (env && fs.existsSync(env)) p = env;
  else {
    const name = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
    p = path.join(ROOT, 'bin', name);
  }
  cachedBin = ensureExec(p);
  return cachedBin;
}

export function ytdlpAvailable() {
  try {
    return fs.statSync(binPath()).isFile();
  } catch {
    return false;
  }
}

// One video + one audio adaptive stream (<=720p, matching the APK's pickAdaptive),
// or a single muxed file when adaptive streams are not offered.
const FORMAT = 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720][ext=mp4]/b';

/**
 * Returns { ok:true, urls:[videoUrl, audioUrl] } (or [muxedUrl]) or
 * { ok:false, error }.
 */
export function extractUrls(link, timeoutMs = 60000) {
  return new Promise((resolve) => {
    if (!ytdlpAvailable()) {
      resolve({ ok: false, error: 'yt-dlp missing' });
      return;
    }
    const args = [
      '--no-warnings',
      '--no-playlist',
      '--no-progress',
      '--socket-timeout', '20',
      '--retries', '3',
      '-f', FORMAT,
      '-g',
      link,
    ];
    let child;
    try {
      child = spawn(binPath(), args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ ok: false, error: String(e) });
      return;
    }
    let out = '';
    let err = '';
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
      finish({ ok: false, error: 'yt-dlp timeout' });
    }, timeoutMs);
    child.stdout.on('data', (c) => {
      out += c.toString('utf8');
    });
    child.stderr.on('data', (c) => {
      err += c.toString('utf8');
    });
    child.on('error', (e) => finish({ ok: false, error: String(e) }));
    child.on('close', (code) => {
      const urls = out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => /^https?:\/\//i.test(s));
      if (code === 0 && urls.length > 0) {
        finish({ ok: true, urls });
        return;
      }
      const lines = err.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const msg = (lines.length ? lines[lines.length - 1] : '').replace(/^ERROR:\s*/i, '');
      finish({ ok: false, error: msg || ('yt-dlp exit ' + code) });
    });
  });
}
/**
 * Download a full video to outPath (mp4) using yt-dlp. Used by URL video
 * sources (YouTube channel videos) before uploading to FB/YT. yt-dlp merges
 * adaptive streams and remuxes to mp4 through ffmpeg.
 */
export function downloadToFile(url, outPath, { ffmpegDir = '', timeoutMs = 240000, format = '' } = {}) {
  return new Promise((resolve) => {
    if (!ytdlpAvailable()) {
      resolve({ ok: false, error: 'yt-dlp missing' });
      return;
    }
    const args = [
      '--no-warnings',
      '--no-playlist',
      '--no-progress',
      '--no-color',
      '--socket-timeout', '20',
      '--retries', '3',
      '--fragment-retries', '3',
      '-f', format || 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]/b',
      '--merge-output-format', 'mp4',
      '--remux-video', 'mp4',
      '-o', outPath,
    ];
    if (ffmpegDir) args.push('--ffmpeg-location', ffmpegDir);
    args.push(url);

    const cleanup = () => {
      try {
        const dir = path.dirname(outPath);
        const base = path.basename(outPath);
        for (const name of fs.readdirSync(dir)) {
          if (name === base || name.startsWith(base + '.') || name.startsWith(base + '-')) {
            try {
              fs.rmSync(path.join(dir, name), { force: true });
            } catch {}
          }
        }
      } catch {}
    };

    let child;
    try {
      child = spawn(binPath(), args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (e) {
      resolve({ ok: false, error: String(e) });
      return;
    }
    let err = '';
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (!r.ok) cleanup();
      resolve(r);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
      finish({ ok: false, error: 'yt-dlp download timeout' });
    }, timeoutMs);
    child.stderr.on('data', (c) => {
      err += c.toString('utf8');
      if (err.length > 8000) err = err.slice(-8000);
    });
    child.on('error', (e) => finish({ ok: false, error: String(e) }));
    child.on('close', (code) => {
      if (code === 0) {
        try {
          const st = fs.statSync(outPath);
          if (st.isFile() && st.size > 0) {
            finish({ ok: true, path: outPath, size: st.size });
            return;
          }
        } catch {}
        finish({ ok: false, error: 'yt-dlp ne file nahi banayi' });
        return;
      }
      const lines = err.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const msg = (lines.length ? lines[lines.length - 1] : '').replace(/^ERROR:\s*/i, '');
      finish({ ok: false, error: msg || ('yt-dlp exit ' + code) });
    });
  });
}

/** List entries of a YouTube channel tab (flat playlist, newest first as YT returns). */
export function listPlaylist(url, { maxItems = 5000, timeoutMs = 120000 } = {}) {
  return new Promise((resolve) => {
    if (!ytdlpAvailable()) {
      resolve({ ok: false, error: 'yt-dlp missing', entries: [] });
      return;
    }
    const args = [
      '--flat-playlist',
      '--no-warnings',
      '--ignore-errors',
      '--skip-download',
      '--no-color',
      '--socket-timeout', '20',
      '--retries', '3',
      '--playlist-end', String(Math.max(1, Number(maxItems) || 5000)),
      '--print', '%(playlist_title)s\t%(id)s\t%(title)s',
      url,
    ];
    let child;
    try {
      child = spawn(binPath(), args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ ok: false, error: String(e), entries: [] });
      return;
    }
    let out = '';
    let err = '';
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
      finish({ ok: false, error: 'yt-dlp list timeout', entries: [] });
    }, timeoutMs);
    child.stdout.on('data', (c) => {
      out += c.toString('utf8');
      if (out.length > 8 * 1024 * 1024) out = out.slice(-4 * 1024 * 1024);
    });
    child.stderr.on('data', (c) => {
      err += c.toString('utf8');
      if (err.length > 6000) err = err.slice(-6000);
    });
    child.on('error', (e) => finish({ ok: false, error: String(e), entries: [] }));
    child.on('close', (code) => {
      let playlistTitle = '';
      const entries = [];
      const seen = new Set();
      for (const rawLine of out.split(/\r?\n/)) {
        if (!rawLine) continue;
        const i1 = rawLine.indexOf('\t');
        if (i1 < 0) continue;
        const i2 = rawLine.indexOf('\t', i1 + 1);
        if (i2 < 0) continue;
        const pt = rawLine.slice(0, i1).trim();
        const id = rawLine.slice(i1 + 1, i2).trim();
        const title = rawLine.slice(i2 + 1).trim();
        if (!playlistTitle && pt && pt !== 'NA') playlistTitle = pt;
        if (!/^[A-Za-z0-9_-]{6,}$/.test(id)) continue;
        if (seen.has(id)) continue;
        seen.add(id);
        entries.push({ id, title: title === 'NA' ? '' : title });
      }
      if (code === 0 && entries.length > 0) {
        finish({ ok: true, title: playlistTitle, entries, error: null });
        return;
      }
      if (entries.length > 0) {
        // Partial list (some entries failed) — still usable.
        finish({ ok: true, title: playlistTitle, entries, error: null, partial: true });
        return;
      }
      const lines = err.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const msg = (lines.length ? lines[lines.length - 1] : '').replace(/^ERROR:\s*/i, '');
      finish({ ok: false, title: playlistTitle, entries: [], error: msg || ('yt-dlp exit ' + code) });
    });
  });
}
