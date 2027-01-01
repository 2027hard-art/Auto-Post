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
