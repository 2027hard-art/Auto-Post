import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { L } from './logger.js';
import { downloadParallel, UA_ANDROID } from './yt-download.js';

/**
 * Media engine (clip maker + copyright-safe transform).
 * Port of Android ClipMaker.java + CopyrightSafe.java using bundled ffmpeg/ffprobe.
 */

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Platform packages are resolved with literal specifiers so Vercel's file
// tracer includes the binary for the build platform. Env vars override all.
const FFMPEG_PKGS = {
  'linux-x64': () => require.resolve('@ffmpeg-installer/linux-x64/package.json'),
  'linux-arm64': () => require.resolve('@ffmpeg-installer/linux-arm64/package.json'),
  'darwin-x64': () => require.resolve('@ffmpeg-installer/darwin-x64/package.json'),
  'darwin-arm64': () => require.resolve('@ffmpeg-installer/darwin-arm64/package.json'),
  'win32-x64': () => require.resolve('@ffmpeg-installer/win32-x64/package.json'),
};
const FFPROBE_PKGS = {
  'linux-x64': () => require.resolve('@ffprobe-installer/linux-x64/package.json'),
  'linux-arm64': () => require.resolve('@ffprobe-installer/linux-arm64/package.json'),
  'darwin-x64': () => require.resolve('@ffprobe-installer/darwin-x64/package.json'),
  'darwin-arm64': () => require.resolve('@ffprobe-installer/darwin-arm64/package.json'),
  'win32-x64': () => require.resolve('@ffprobe-installer/win32-x64/package.json'),
};

// If a deployed bundle lost the executable bit (or sits on a read-only fs),
// copy the binary once to writable /tmp and chmod +x it.
function ensureExec(p) {
  if (!p || process.platform === 'win32') return p;
  try {
    if (!fs.statSync(p).isFile()) return p;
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

function resolveMediaBin(envName, pkgMap, pkgPrefix, binBase, legacyName) {
  const env = process.env[envName];
  if (env && fs.existsSync(env)) return ensureExec(env);
  const key = `${process.platform}-${process.arch}`;
  const binFile = process.platform === 'win32' ? binBase + '.exe' : binBase;

  // Direct path in deployed node_modules (includeFiles puts the binary here).
  const direct = path.join(ROOT, 'node_modules', `${pkgPrefix}/${key}`, binFile);
  if (fs.existsSync(direct)) return ensureExec(direct);

  const loader = pkgMap[key];
  if (loader) {
    try {
      const pj = loader();
      const cand = path.join(path.dirname(pj), binFile);
      if (fs.existsSync(cand)) return ensureExec(cand);
    } catch {}
  }
  if (legacyName) {
    try {
      const mod = require(legacyName);
      const p = typeof mod === 'string' ? mod : (mod && mod.path);
      if (p && fs.existsSync(p)) return ensureExec(p);
    } catch {}
  }
  return binBase; // PATH fallback
}

let FFMPEG = resolveMediaBin('FFMPEG_PATH', FFMPEG_PKGS, '@ffmpeg-installer', 'ffmpeg', 'ffmpeg-static');
let FFPROBE = resolveMediaBin('FFPROBE_PATH', FFPROBE_PKGS, '@ffprobe-installer', 'ffprobe', 'ffprobe-static');

export function ffmpegAvailable() {
  if (FFMPEG === 'ffmpeg') return true;
  try {
    return fs.statSync(FFMPEG).isFile();
  } catch {
    return false;
  }
}

export function ffmpegPath() {
  return FFMPEG;
}

export function ffprobePath() {
  return FFPROBE;
}

const BUCKET_MS = 500;
export const MAX_SEC = 60;

function fileSize(p) {
  try {
    return fs.statSync(p).size;
  } catch {
    return 0;
  }
}

export function clearDirFiles(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {}
  let entries = [];
  try {
    entries = fs.readdirSync(dir);
  } catch {}
  for (const name of entries) {
    const p = path.join(dir, name);
    try {
      if (fs.statSync(p).isFile()) fs.rmSync(p, { force: true });
    } catch {}
  }
}

// ------------------------------------------------------------ process helpers

function spawnCollect(bin, args, { stdin = null, timeout = 30 * 60 * 1000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ code: -1, out: Buffer.alloc(0), err: String(e) });
      return;
    }
    const outChunks = [];
    const errChunks = [];
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({
        code,
        out: Buffer.concat(outChunks),
        err: Buffer.concat(errChunks).toString('utf8'),
      });
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
      finish(-2);
    }, timeout);
    child.stdout.on('data', (c) => outChunks.push(c));
    child.stderr.on('data', (c) => errChunks.push(c));
    child.on('error', (e) => {
      errChunks.push(Buffer.from(String(e)));
      finish(-1);
    });
    child.on('close', (code) => finish(code == null ? -1 : code));
    try {
      child.stdin.on('error', () => {});
      if (stdin) child.stdin.end(stdin);
      else child.stdin.end();
    } catch {}
  });
}

function spawnStream(bin, args, onData, { timeout = 30 * 60 * 1000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ code: -1, err: String(e) });
      return;
    }
    const errChunks = [];
    let streamErr = null;
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, err: Buffer.concat(errChunks).toString('utf8'), streamErr });
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
      finish(-2);
    }, timeout);
    child.stdout.on('data', (c) => {
      if (streamErr) return;
      try {
        onData(c);
      } catch (e) {
        streamErr = e;
      }
    });
    child.stderr.on('data', (c) => errChunks.push(c));
    child.on('error', (e) => {
      errChunks.push(Buffer.from(String(e)));
      finish(-1);
    });
    child.on('close', (code) => finish(code == null ? -1 : code));
  });
}

async function probe(file) {
  const r = await spawnCollect(
    FFPROBE,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
    { timeout: 60000 },
  );
  if (r.code !== 0) return null;
  try {
    return JSON.parse(r.out.toString('utf8'));
  } catch {
    return null;
  }
}

function rotationOfVideoStream(s) {
  let rot = 0;
  if (s.tags && s.tags.rotate) rot = parseInt(s.tags.rotate, 10) || 0;
  if (Array.isArray(s.side_data_list)) {
    for (const sd of s.side_data_list) {
      if (sd && sd.rotation !== undefined) rot = parseInt(sd.rotation, 10) || 0;
    }
  }
  return rot;
}

export async function durationMs(file) {
  const j = await probe(file);
  if (!j || !j.format) return 0;
  const d = parseFloat(j.format.duration);
  if (!isFinite(d) || d <= 0) return 0;
  return Math.round(d * 1000);
}

export async function sizeOf(file) {
  const j = await probe(file);
  if (!j) return [0, 0];
  let w = 0;
  let h = 0;
  for (const s of j.streams || []) {
    if (s.codec_type === 'video') {
      w = parseInt(s.width, 10) || 0;
      h = parseInt(s.height, 10) || 0;
      const rot = rotationOfVideoStream(s);
      if (Math.abs(rot) % 180 === 90) {
        const t = w;
        w = h;
        h = t;
      }
      break;
    }
  }
  return [w, h];
}

// ------------------------------------------------------------ loudness

async function loudnessWithInput(inputArgs, durMs) {
  const nb = Math.floor(durMs / BUCKET_MS) + 2;
  const sum = new Float64Array(nb);
  const cnt = new Float64Array(nb);
  let carry = null;
  let sampleIndex = 0;
  const onData = (chunk) => {
    let buf = chunk;
    if (carry && carry.length) {
      buf = Buffer.concat([carry, chunk]);
      carry = null;
    }
    const usable = buf.length - (buf.length % 2);
    if (usable < buf.length) carry = Buffer.from(buf.subarray(usable));
    // 8000 Hz mono -> 4000 samples per 500ms bucket
    const samplesPerBucket = 4000;
    for (let i = 0; i < usable; i += 2) {
      const v = buf.readInt16LE(i);
      let b = Math.floor(sampleIndex / samplesPerBucket);
      if (b >= nb) b = nb - 1;
      sum[b] += v * v;
      cnt[b] += 1;
      sampleIndex++;
    }
  };
  await spawnStream(
    FFMPEG,
    ['-v', 'error', ...inputArgs, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'],
    onData,
    { timeout: 15 * 60 * 1000 },
  );
  const e = new Array(nb).fill(0);
  for (let i = 0; i < nb; i++) e[i] = cnt[i] > 0 ? Math.sqrt(sum[i] / cnt[i]) : 0;
  return e;
}

async function loudness(file, durMs) {
  return loudnessWithInput(['-i', file], durMs);
}

async function loudnessRemote(url, durMs) {
  return loudnessWithInput(['-user_agent', UA_ANDROID, '-i', url], durMs);
}

async function durationMsRemote(url) {
  const r = await spawnCollect(
    FFPROBE,
    ['-v', 'error', '-user_agent', UA_ANDROID, '-print_format', 'json',
      '-show_format', '-show_streams', url],
    { timeout: 60000 },
  );
  if (r.code !== 0) {
    L.w('ClipMaker: remote duration probe fail: ' + r.err.slice(0, 200));
    return 0;
  }
  try {
    const j = JSON.parse(r.out.toString('utf8'));
    const d = parseFloat(j && j.format && j.format.duration);
    if (!isFinite(d) || d <= 0) return 0;
    return Math.round(d * 1000);
  } catch {
    return 0;
  }
}

// ------------------------------------------------------------ motion

async function motion(file, durMs, sampleMs = 10000) {
  const nb = Math.floor(durMs / BUCKET_MS) + 2;
  const m = new Array(nb).fill(0);
  if (sampleMs < 500) sampleMs = 500;
  if (sampleMs > 10000) sampleMs = 10000;
  const spread = Math.max(1, Math.floor(sampleMs / BUCKET_MS));
  const fps = 1000 / sampleMs;
  const vf = `fps=${Number(fps.toFixed(6))},scale=16:16:flags=bilinear,format=gray`;
  let frameBuf = Buffer.alloc(0);
  let prev = null;
  let frameIndex = 0;
  let samples = 0;
  const onData = (chunk) => {
    frameBuf = frameBuf.length ? Buffer.concat([frameBuf, chunk]) : chunk;
    while (frameBuf.length >= 256) {
      const cur = frameBuf.subarray(0, 256);
      frameBuf = frameBuf.length > 256 ? frameBuf.subarray(256) : Buffer.alloc(0);
      if (prev) {
        let dsum = 0;
        for (let i = 0; i < 256; i++) dsum += Math.abs(prev[i] - cur[i]);
        const diff = dsum / 256;
        const t = frameIndex * sampleMs;
        const b = Math.floor(t / BUCKET_MS);
        const bStart = Math.max(0, b - spread);
        for (let j = bStart; j <= b && j < nb; j++) if (diff > m[j]) m[j] = diff;
        samples++;
      }
      prev = Buffer.from(cur);
      frameIndex++;
    }
  };
  await spawnStream(
    FFMPEG,
    ['-v', 'error', '-i', file, '-an', '-vf', vf, '-f', 'rawvideo', '-'],
    onData,
    { timeout: 20 * 60 * 1000 },
  );
  L.i(`motion: ${samples} samples over ${Math.floor(durMs / 1000)}s`);
  return m;
}

// ------------------------------------------------------------ pick (exact length + count)

function growPick(sm, peak, maxBuckets, minBuckets, used, nb) {
  let l = peak;
  let r = peak;
  const thr = Math.max(0.15, sm[peak] * 0.45);
  while (r - l + 1 < maxBuckets) {
    const canR = r + 1 < nb - 1 && !used[r + 1];
    const canL = l - 1 > 0 && !used[l - 1];
    if (!canR && !canL) break;
    const vr = canR ? sm[r + 1] : -1;
    const vl = canL ? sm[l - 1] : -1;
    if (vr >= thr && vr >= vl) r++;
    else if (vl >= thr) l--;
    else break;
  }
  while (r - l + 1 < minBuckets) {
    const canR = r + 1 < nb - 1 && !used[r + 1];
    const canL = l - 1 > 0 && !used[l - 1];
    if (!canR && !canL) break;
    if (canR && (!canL || sm[r + 1] >= sm[l - 1])) r++;
    else if (canL) l--;
    else break;
  }
  return [l, r];
}

function fillGaps(out, want, maxSec, durMs) {
  while (out.length < want) {
    const sorted = out.slice().sort((x, y) => x[0] - y[0]);
    let gapStart = 0;
    let bestGap = -1;
    let bestStart = 0;
    for (let i = 0; i <= sorted.length; i++) {
      const a = i < sorted.length ? sorted[i][0] : durMs;
      const gap = a - gapStart;
      if (gap > bestGap) {
        bestGap = gap;
        bestStart = gapStart;
      }
      if (i < sorted.length) gapStart = sorted[i][1];
    }
    if (bestGap < 4000) break;
    const len = Math.min(
      Math.min(maxSec * 1000, Math.max(5000, Math.floor(durMs / (want + 2)))),
      bestGap - 500,
    );
    if (len < 3000) break;
    const st = bestStart + Math.floor((bestGap - len) / 2);
    out.push([st, Math.min(durMs, st + len)]);
  }
}

// Exact port of Android ClipMaker.pick (loudness + motion driven, variable
// length up to maxSec, largest-gap fill so it works for every count).
export function pick(energy, motionArr, want, maxSec, durMs) {
  const nb = energy.length;
  const out = [];
  if (!want || want <= 0) want = 1;
  if (!maxSec || maxSec <= 0 || maxSec > MAX_SEC) maxSec = MAX_SEC;

  if (durMs <= maxSec * 1000) {
    out.push([0, durMs]);
    L.i(`ClipMaker: video chhota - 1 clip poora (${Math.floor(durMs / 1000)}s)`);
    return out;
  }

  let peakAudio = 0;
  for (let i = 0; i < nb; i++) if (energy[i] > peakAudio) peakAudio = energy[i];
  if (peakAudio <= 0.01) {
    fillGaps(out, want, maxSec, durMs);
    out.sort((x, y) => x[0] - y[0]);
    return out;
  }

  const combined = new Array(nb).fill(0);
  if (motionArr != null) {
    let peakMotion = 0;
    for (let i = 0; i < nb; i++) if (motionArr[i] > peakMotion) peakMotion = motionArr[i];
    if (peakMotion > 0.01) {
      for (let i = 0; i < nb; i++) {
        const a = energy[i] / peakAudio;
        const m = motionArr[i] / peakMotion;
        combined[i] = a * (0.3 + 0.7 * m);
      }
    } else {
      for (let i = 0; i < nb; i++) combined[i] = energy[i] / peakAudio;
    }
  } else {
    for (let i = 0; i < nb; i++) combined[i] = energy[i] / peakAudio;
  }

  const sm = new Array(nb).fill(0);
  for (let i = 0; i < nb; i++) {
    const a = i > 0 ? combined[i - 1] : combined[i];
    const b = i + 1 < nb ? combined[i + 1] : combined[i];
    sm[i] = (a + 2 * combined[i] + b) / 4.0;
  }

  // edge exclusion (head 6%, tail 8%; min 4s, max 3 min = 360 buckets)
  const head = Math.max(8, Math.min(360, Math.floor(nb * 0.06)));
  const tail = Math.max(8, Math.min(360, Math.floor(nb * 0.08)));

  // middle bias
  const mid = nb / 2.0;
  if (mid > 0) {
    for (let i = 0; i < nb; i++) {
      const d = Math.abs(i - mid) / mid;
      sm[i] *= 1.0 - 0.35 * d * d;
    }
  }

  const maxBuckets = Math.max(16, (maxSec * 1000) / BUCKET_MS);
  const minBuckets = 16;
  const gapMs = Math.min(60000, Math.max(5000, Math.floor((durMs * 15) / 100)));
  const pad = Math.max(20, Math.floor(gapMs / BUCKET_MS));
  const used = new Array(nb).fill(false);

  for (let k = 0; k < want; k++) {
    let best = -1;
    let bestScore = -1;
    for (let i = head; i < nb - tail; i++) {
      if (used[i] || sm[i] <= bestScore) continue;
      bestScore = sm[i];
      best = i;
    }
    if (best < 0) break;
    if (bestScore < 0.05) {
      L.w('ClipMaker: low peak score ' + bestScore.toFixed(2));
      break;
    }
    const g = growPick(sm, best, maxBuckets, minBuckets, used, nb);
    const st = g[0] * BUCKET_MS;
    let en = Math.min(durMs, (g[1] + 1) * BUCKET_MS);
    if (en - st > maxSec * 1000) en = st + maxSec * 1000;
    if (en - st < 4000) {
      used[best] = true;
      continue;
    }
    L.i(`ClipMaker: pick ${Math.floor(st / 1000)}s-${Math.floor(en / 1000)}s (${Math.floor((en - st) / 1000)}s, score=${bestScore.toFixed(2)}${motionArr != null ? ' a+m' : ' audio'})`);
    out.push([st, en]);

    const from = Math.max(0, g[0] - pad);
    const to = Math.min(nb - 1, g[1] + pad);
    for (let i = from; i <= to; i++) used[i] = true;
  }

  if (out.length < want) fillGaps(out, want, maxSec, durMs);
  out.sort((x, y) => x[0] - y[0]);
  return out;
}

// ------------------------------------------------------------ cutting

async function cutClip(input, startMs, maxMs, outFile) {
  try {
    const args = [
      '-y', '-v', 'error',
      '-ss', (Math.max(0, startMs) / 1000).toFixed(3),
      '-i', input,
      '-t', (maxMs / 1000).toFixed(3),
      '-map', '0:v:0', '-map', '0:a:0?',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart',
      outFile,
    ];
    const r = await spawnCollect(FFMPEG, args, { timeout: 15 * 60 * 1000 });
    if (r.code !== 0) L.w('ClipMaker cut ffmpeg: ' + r.err.slice(0, 300));
  } catch (e) {
    L.w('ClipMaker cut fail: ' + e);
  }
  return fileSize(outFile) > 1024;
}

async function cutTwoSources(videoInput, audioInput, startMs, maxMs, outFile) {
  try {
    const ss = (Math.max(0, startMs) / 1000).toFixed(3);
    const args = [
      '-y', '-v', 'error',
      '-ss', ss, '-i', videoInput,
      '-ss', ss, '-i', audioInput,
      '-t', (maxMs / 1000).toFixed(3),
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart',
      outFile,
    ];
    const r = await spawnCollect(FFMPEG, args, { timeout: 15 * 60 * 1000 });
    if (r.code !== 0) L.w('ClipMaker twoPass cut ffmpeg: ' + r.err.slice(0, 300));
  } catch (e) {
    L.w('ClipMaker twoPass cut fail: ' + e);
  }
  return fileSize(outFile) > 1024;
}

async function cutTwoSourcesRemote(videoUrl, audioUrl, startMs, maxMs, outFile) {
  try {
    const ss = (Math.max(0, startMs) / 1000).toFixed(3);
    const args = [
      '-y', '-v', 'error',
      '-ss', ss, '-user_agent', UA_ANDROID, '-i', videoUrl,
      '-ss', ss, '-user_agent', UA_ANDROID, '-i', audioUrl,
      '-t', (maxMs / 1000).toFixed(3),
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart',
      outFile,
    ];
    const r = await spawnCollect(FFMPEG, args, { timeout: 15 * 60 * 1000 });
    if (r.code !== 0) L.w('ClipMaker stream cut ffmpeg: ' + r.err.slice(0, 300));
  } catch (e) {
    L.w('ClipMaker stream cut fail: ' + e);
  }
  return fileSize(outFile) > 1024;
}

async function buildClip(wh, f, rg, index) {
  let w = wh ? wh[0] : 0;
  let h = wh ? wh[1] : 0;
  if (!w || !h) {
    const outWH = await sizeOf(f);
    w = outWH[0];
    h = outWH[1];
  }
  const clip = {
    index,
    startMs: rg[0],
    endMs: rg[1],
    file: f,
    saved: false,
    queued: false,
    vertical: h > w,
    width: w,
    height: h,
  };
  const clipDur = await durationMs(f);
  if (clipDur > 0) clip.endMs = clip.startMs + clipDur;
  return clip;
}

/** Local file -> exact-length clips (loudness + motion driven). */
export async function make(input, outDir, want, targetSec, progress, { clear = true } = {}) {
  if (!targetSec || targetSec <= 0 || targetSec > MAX_SEC) targetSec = MAX_SEC;
  if (!want || want <= 0) want = 1;
  if (clear) clearDirFiles(outDir);
  fs.mkdirSync(outDir, { recursive: true });

  const durMs = await durationMs(input);
  if (durMs <= 1000) throw new Error('Video ka duration nahi mila');
  L.i(`ClipMaker: video ${Math.floor(durMs / 1000)}s, want=${want}, target=${targetSec}s`);

  if (progress) progress('Audio scan ho raha hai…');
  const energy = await loudness(input, durMs);

  let motionArr = null;
  try {
    if (progress) progress('Video motion scan ho raha hai…');
    motionArr = await motion(input, durMs, 10000);
  } catch (t) {
    L.w('motion scan failed: ' + t);
  }

  const ranges = pick(energy, motionArr, want, targetSec, durMs);
  if (ranges.length === 0) throw new Error('Koi moment nahi mila');

  const srcWH = await sizeOf(input);
  const out = [];
  for (let i = 0; i < ranges.length; i++) {
    const rg = ranges[i];
    if (progress) progress(`Short ${i + 1} kaat rahe hain…`);
    const f = path.join(outDir, `Short${i + 1}_${Date.now()}.mp4`);
    const ok = await cutClip(input, rg[0], targetSec * 1000, f);
    if (!ok) {
      L.w(`ClipMaker: Short ${i + 1} cut fail`);
      try {
        fs.rmSync(f, { force: true });
      } catch {}
      continue;
    }
    const clip = await buildClip(srcWH, f, rg, out.length + 1);
    L.i(`ClipMaker: Short ${clip.index} ${Math.floor(fileSize(f) / 1024)} KB`);
    out.push(clip);
  }
  if (out.length === 0) throw new Error('Clip banane me fail');
  if (progress) progress(`Ho gaya — ${out.length} Short taiyar`);
  return out;
}

/** Download muxed URL (parallel) then cut. */
export async function makeFromUrlParallel(muxedUrl, outDir, want, maxSec, progress) {
  if (!maxSec || maxSec <= 0 || maxSec > MAX_SEC) maxSec = MAX_SEC;
  clearDirFiles(outDir);
  fs.mkdirSync(outDir, { recursive: true });
  const tmp = path.join(outDir, `_tmp_dl_${Date.now()}`);
  fs.mkdirSync(tmp, { recursive: true });
  const full = path.join(tmp, 'full.mp4');
  try {
    if (progress) progress('Video download ho rahi hai…');
    await downloadParallel(muxedUrl, full, progress, 'Video');
    if (!fs.existsSync(full) || fileSize(full) < 1024) throw new Error('Download fail');
    L.i(`ClipMaker: full ${Math.floor(fileSize(full) / 1024 / 1024)} MB downloaded`);
    return await make(full, outDir, want, maxSec, progress, { clear: false });
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {}
  }
}

/**
 * APK two-pass flow: analyze audio stream, pick moment, cut video+audio
 * straight from the remote URLs (HTTP range seeks — like Android
 * MediaExtractor on the remote Uri). Falls back to full download if the
 * remote URLs do not support range seeking.
 */
export async function makeTwoPass(audioUrl, videoUrl, outDir, want, maxSec, progress) {
  if (!maxSec || maxSec <= 0 || maxSec > MAX_SEC) maxSec = MAX_SEC;
  if (!want || want <= 0) want = 1;
  clearDirFiles(outDir);
  fs.mkdirSync(outDir, { recursive: true });
  L.i(`ClipMaker: ffmpeg=${FFMPEG} ffprobe=${FFPROBE}`);

  try {
    if (progress) progress('Audio info…');
    const durMs = await durationMsRemote(audioUrl);
    if (durMs <= 1000) throw new Error('Duration nahi mila');
    L.i(`ClipMaker.twoPass: stream mode dur=${Math.floor(durMs / 1000)}s want=${want} max=${maxSec}s`);

    if (progress) progress('Audio scan ho raha hai…');
    const energy = await loudnessRemote(audioUrl, durMs);
    const ranges = pick(energy, null, want, maxSec, durMs);
    if (ranges.length === 0) throw new Error('Koi moment nahi mila');

    const out = [];
    for (let i = 0; i < ranges.length; i++) {
      const rg = ranges[i];
      if (progress) progress(`Short ${i + 1} kaat rahe hain…`);
      const f = path.join(outDir, `Short${i + 1}_${Date.now()}.mp4`);
      const ok = await cutTwoSourcesRemote(videoUrl, audioUrl, rg[0], maxSec * 1000, f);
      if (!ok) {
        L.w(`ClipMaker.twoPass: Short ${i + 1} stream cut fail`);
        try {
          fs.rmSync(f, { force: true });
        } catch {}
        continue;
      }
      out.push(await buildClip([0, 0], f, rg, out.length + 1));
    }
    if (out.length === 0) throw new Error('Stream cut fail');
    if (progress) progress(`Ho gaya — ${out.length} Short taiyar`);
    return out;
  } catch (t) {
    L.w('ClipMaker.twoPass: stream fail — full download fallback: ' + (t && t.message ? t.message : t));
    clearDirFiles(outDir);
    fs.mkdirSync(outDir, { recursive: true });
    return await makeTwoPassFiles(audioUrl, videoUrl, outDir, want, maxSec, progress);
  }
}

/** Full-download two-pass fallback (old path, used only if streaming fails). */
async function makeTwoPassFiles(audioUrl, videoUrl, outDir, want, maxSec, progress) {
  const tmp = path.join(outDir, `_tmp_aud_${Date.now()}`);
  fs.mkdirSync(tmp, { recursive: true });
  const audioFile = path.join(tmp, 'audio.m4a');
  const videoFile = path.join(tmp, 'video.mp4');
  try {
    if (progress) progress('Audio download ho raha hai…');
    await downloadParallel(audioUrl, audioFile, progress, 'Audio');
    L.i(`ClipMaker.twoPass: audio ${Math.floor(fileSize(audioFile) / 1024)} KB`);

    if (progress) progress('Audio scan ho raha hai…');
    const durMs = await durationMs(audioFile);
    if (durMs <= 1000) throw new Error('Duration nahi mila');
    const energy = await loudness(audioFile, durMs);
    const ranges = pick(energy, null, want, maxSec, durMs);
    if (ranges.length === 0) throw new Error('Koi moment nahi mila');

    if (progress) progress('Video download ho rahi hai…');
    await downloadParallel(videoUrl, videoFile, progress, 'Video');
    const srcWH = await sizeOf(videoFile);

    const out = [];
    for (let i = 0; i < ranges.length; i++) {
      const rg = ranges[i];
      if (progress) progress(`Short ${i + 1} kaat rahe hain…`);
      const f = path.join(outDir, `Short${i + 1}_${Date.now()}.mp4`);
      const ok = await cutTwoSources(videoFile, audioFile, rg[0], maxSec * 1000, f);
      if (!ok) {
        L.w(`ClipMaker.twoPass: Short ${i + 1} cut fail`);
        try {
          fs.rmSync(f, { force: true });
        } catch {}
        continue;
      }
      out.push(await buildClip(srcWH, f, rg, out.length + 1));
    }
    if (out.length === 0) throw new Error('Clip banane me fail');
    if (progress) progress(`Ho gaya — ${out.length} Short taiyar`);
    return out;
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {}
  }
}

// ------------------------------------------------------------ analyze (for auto title)

export async function analyze(file, progress) {
  const durMs = await durationMs(file);
  if (durMs <= 0) throw new Error('duration nahi mila');
  const wh = await sizeOf(file);
  const a = {
    durMs,
    width: wh[0],
    height: wh[1],
    vertical: wh[1] > wh[0],
    hasAudio: false,
    peakEnergy: 0,
    meanEnergy: 0,
    peakMotion: 0,
    meanMotion: 0,
    peakMs: 0,
  };

  let en = [];
  try {
    en = await loudness(file, durMs);
  } catch (t) {
    L.w('analyze loudness: ' + t);
  }
  let mo = [];
  try {
    const smp = Math.max(500, Math.min(2000, Math.floor(durMs / 40)));
    mo = await motion(file, durMs, smp);
  } catch (t) {
    L.w('analyze motion: ' + t);
  }

  const nb = Math.max(en.length, mo.length);
  if (nb === 0) throw new Error('analysis fail');

  let maxE = 0;
  let sumE = 0;
  let cntE = 0;
  let maxM = 0;
  let sumM = 0;
  let cntM = 0;
  for (let i = 0; i < nb; i++) {
    const e = i < en.length ? en[i] : 0;
    const m = i < mo.length ? mo[i] : 0;
    if (e > maxE) maxE = e;
    if (e > 0.001) {
      sumE += e;
      cntE++;
    }
    if (m > maxM) maxM = m;
    if (m > 0.001) {
      sumM += m;
      cntM++;
    }
  }
  a.hasAudio = maxE > 0.01;
  a.peakEnergy = maxE;
  a.meanEnergy = cntE > 0 ? sumE / cntE : maxE;
  a.peakMotion = maxM;
  a.meanMotion = cntM > 0 ? sumM / cntM : maxM;

  const hasM = maxM > 0.01;
  let best = -1;
  let bi = 0;
  for (let i = 0; i < nb; i++) {
    const e = i < en.length ? en[i] : 0;
    const m = i < mo.length ? mo[i] : 0;
    const av = a.hasAudio ? e / (maxE + 1e-9) : 0;
    const mv = hasM ? m / (maxM + 1e-9) : 0;
    const sc = a.hasAudio ? av * (0.3 + 0.7 * mv) : 0.3 + 0.7 * mv;
    if (sc > best) {
      best = sc;
      bi = i;
    }
  }
  a.peakMs = Math.min(a.durMs, bi * BUCKET_MS);

  const eRatio = a.meanEnergy > 1e-6 ? a.peakEnergy / a.meanEnergy : 1.0;
  const mRatio = a.meanMotion > 1e-6 ? a.peakMotion / a.meanMotion : 1.0;
  L.i(`analyze: dur=${Math.floor(a.durMs / 1000)}s peak@${Math.floor(a.peakMs / 1000)}s eRatio=${eRatio.toFixed(2)} mRatio=${mRatio.toFixed(2)}`);
  return a;
}

// ============================================================ CopyrightSafe

const PITCH_RATIO = 1.065;
const NOISE_AMP = 0.012;
const AM_FREQ = 45;
const AM_DEPTH = 0.12;
const CROP = 0.90;
const BRIGHT = 1.04;
const CONTRAST = 1.04;
const SATURATION = 1.06;
const XSHIFT = 0.02;

/**
 * Copyright-safety transform for a clip.
 * Audio: pitch +6.5%, AM 45Hz x 12%, -38 dB noise floor, generated ambient bed, music-padded tail.
 * Video: 10% zoom-crop, brightness +4%, contrast +4%, saturation +6%, 2% horizontal shift.
 */
export async function transform(inFile, outFile) {
  const dir = path.dirname(outFile);
  const aOut = path.join(dir, '_cs_a.m4a');
  const vOut = path.join(dir, '_cs_v.mp4');
  try {
    const info = await probe(inFile);
    if (!info) {
      L.w('CopyrightSafe: probe fail');
      return false;
    }
    const a = await processAudio(inFile, info, aOut);
    const v = await processVideo(inFile, info, vOut);
    if (!a || !v) {
      L.w(`CopyrightSafe: audio=${a} video=${v}`);
      try {
        fs.rmSync(aOut, { force: true });
        fs.rmSync(vOut, { force: true });
      } catch {}
      return false;
    }
    const ok = await mux(vOut, aOut, outFile);
    try {
      fs.rmSync(aOut, { force: true });
      fs.rmSync(vOut, { force: true });
    } catch {}
    L.i('CopyrightSafe: ' + (ok ? 'OK' : 'FAIL'));
    return ok;
  } catch (t) {
    L.e('CopyrightSafe.transform failed', t);
    try {
      fs.rmSync(aOut, { force: true });
      fs.rmSync(vOut, { force: true });
    } catch {}
    return false;
  }
}

// ---- audio processing

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resample(src, ratio, channels) {
  const inFrames = Math.floor(src.length / channels);
  if (inFrames < 1) return new Int16Array(0);
  let outFrames = Math.floor(inFrames / ratio);
  if (outFrames < 1) outFrames = 1;
  const dst = new Int16Array(outFrames * channels);
  for (let f = 0; f < outFrames; f++) {
    const pos = f * ratio;
    let idx = Math.floor(pos);
    const frac = pos - idx;
    if (idx >= inFrames) idx = inFrames - 1;
    const idx2 = Math.min(idx + 1, inFrames - 1);
    for (let c = 0; c < channels; c++) {
      const a = src[idx * channels + c];
      const b = src[idx2 * channels + c];
      dst[f * channels + c] = Math.trunc(a + (b - a) * frac);
    }
  }
  return dst;
}

function amplitudeMod(pcm, sampleRate, channels, startFrame) {
  const frames = Math.floor(pcm.length / channels);
  const twoPiF = 2 * Math.PI * AM_FREQ;
  for (let f = 0; f < frames; f++) {
    const sample = startFrame + f;
    const t = sample / sampleRate;
    const am = 1.0 + AM_DEPTH * Math.sin(twoPiF * t);
    const base = f * channels;
    for (let c = 0; c < channels && base + c < pcm.length; c++) {
      let v = Math.trunc(pcm[base + c] * am);
      if (v > 32767) v = 32767;
      if (v < -32768) v = -32768;
      pcm[base + c] = v;
    }
  }
}

function addNoise(pcm, rnd) {
  const max = Math.trunc(32767 * NOISE_AMP);
  for (let i = 0; i < pcm.length; i++) {
    let v = pcm[i] + Math.floor(rnd() * (2 * max)) - max;
    if (v > 32767) v = 32767;
    if (v < -32768) v = -32768;
    pcm[i] = v;
  }
}

const MUSIC_FREQS = [130.81, 196.0, 261.63, 329.63, 392.0];
const MUSIC_AMPS = [0.55, 0.4, 0.35, 0.25, 0.2];
const MUSIC_MASTER = 0.13;

function mixMusic(pcm, sampleRate, channels, startFrame) {
  const frameCount = Math.floor(pcm.length / channels);
  for (let f = 0; f < frameCount; f++) {
    const sample = startFrame + f;
    const t = sample / sampleRate;
    const lfo = 0.7 + 0.3 * Math.sin(2 * Math.PI * 0.1 * t);
    const vib = 1.0 + 0.003 * Math.sin(2 * Math.PI * 5.0 * t);
    let acc = 0;
    for (let k = 0; k < MUSIC_FREQS.length; k++) {
      acc += MUSIC_AMPS[k] * Math.sin(2 * Math.PI * MUSIC_FREQS[k] * vib * t);
    }
    const music = acc * MUSIC_MASTER * lfo;
    const musicS = Math.trunc(music * 32767);
    const baseIdx = f * channels;
    for (let c = 0; c < channels && baseIdx + c < pcm.length; c++) {
      let v = pcm[baseIdx + c] + musicS;
      if (v > 32767) v = 32767;
      if (v < -32768) v = -32768;
      pcm[baseIdx + c] = v;
    }
  }
}

async function processAudio(inFile, info, outFile) {
  try {
    const as = (info.streams || []).find((s) => s.codec_type === 'audio');
    if (!as) return false;
    const sr = parseInt(as.sample_rate, 10) || 48000;
    const ch = parseInt(as.channels, 10) || 2;

    const dec = await spawnCollect(
      FFMPEG,
      ['-v', 'error', '-i', inFile, '-vn', '-ac', String(ch), '-ar', String(sr), '-f', 's16le', '-'],
      { timeout: 10 * 60 * 1000 },
    );
    if (dec.code !== 0 || dec.out.length < 2) return false;

    const totalSamples = Math.floor(dec.out.length / 2);
    const src = new Int16Array(totalSamples);
    for (let i = 0; i < totalSamples; i++) src[i] = dec.out.readInt16LE(i * 2);

    const origFrames = Math.floor(totalSamples / ch);
    let totalFrames = 0;
    const rnd = makeRng(42);
    const outParts = [];
    const CHUNK_FRAMES = 4096;

    let pos = 0;
    while (pos < origFrames) {
      const nFrames = Math.min(CHUNK_FRAMES, origFrames - pos);
      const pcm = src.subarray(pos * ch, (pos + nFrames) * ch);
      pos += nFrames;

      const shifted = resample(pcm, PITCH_RATIO, ch);
      const shiftedFrames = Math.floor(shifted.length / ch);

      amplitudeMod(shifted, sr, ch, totalFrames);
      addNoise(shifted, rnd);
      mixMusic(shifted, sr, ch, totalFrames);

      totalFrames += shiftedFrames;
      outParts.push(shifted);
    }

    let remaining = origFrames - totalFrames;
    while (remaining > 0) {
      const padFrames = Math.min(remaining, 4096);
      const silence = new Int16Array(padFrames * ch);
      mixMusic(silence, sr, ch, totalFrames);
      totalFrames += padFrames;
      remaining -= padFrames;
      outParts.push(silence);
    }

    let outSamples = 0;
    for (const p of outParts) outSamples += p.length;
    const outBuf = Buffer.allocUnsafe(outSamples * 2);
    let off = 0;
    for (const p of outParts) {
      for (let i = 0; i < p.length; i++) {
        outBuf.writeInt16LE(p[i], off);
        off += 2;
      }
    }

    const enc = await spawnCollect(
      FFMPEG,
      ['-y', '-v', 'error', '-f', 's16le', '-ar', String(sr), '-ac', String(ch),
        '-i', 'pipe:0', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', outFile],
      { stdin: outBuf, timeout: 10 * 60 * 1000 },
    );
    if (enc.code !== 0) {
      L.e('CopyrightSafe audio failed: ' + enc.err.slice(0, 300));
      return false;
    }
    return fileSize(outFile) > 0;
  } catch (t) {
    L.e('CopyrightSafe audio failed', t);
    return false;
  }
}

// ---- video processing

async function processVideo(inFile, info, outFile) {
  try {
    const vs = (info.streams || []).find((s) => s.codec_type === 'video');
    if (!vs) return false;
    let w = parseInt(vs.width, 10) || 0;
    let h = parseInt(vs.height, 10) || 0;
    const rot = rotationOfVideoStream(vs);
    if (Math.abs(rot) % 180 === 90) {
      const t = w;
      w = h;
      h = t;
    }
    const vW = Math.floor(w * CROP) & ~1;
    const vH = Math.floor(h * CROP) & ~1;
    if (vW < 16 || vH < 16) return false;

    const filters = [];
    filters.push(`crop=${vW}:${vH}:(iw-${vW})/2:(ih-${vH})/2`);

    const cropW = Math.floor(vW * (1 - XSHIFT)) & ~1;
    const border = vW - cropW;
    if (border > 0) {
      filters.push(`crop=${cropW}:${vH}:${border}:0`);
      filters.push(`pad=${vW}:${vH}:0:0:black`);
      filters.push(`fillborders=right=${border}:mode=smear`);
    }

    const brExpr = `clip(((val/255-0.5)*${CONTRAST}+0.5)*${BRIGHT},0,1)*255`;
    filters.push(`lutrgb=r='${brExpr}':g='${brExpr}':b='${brExpr}'`);

    const k = SATURATION;
    const d = 1 - k;
    const rr = k + d * 0.299;
    const rg = d * 0.587;
    const rb = d * 0.114;
    const gr = d * 0.299;
    const gg = k + d * 0.587;
    const gb = d * 0.114;
    const br = d * 0.299;
    const bg = d * 0.587;
    const bb = k + d * 0.114;
    const f6 = (x) => Number(x.toFixed(6));
    filters.push(
      `colorchannelmixer=rr=${f6(rr)}:rg=${f6(rg)}:rb=${f6(rb)}`
      + `:gr=${f6(gr)}:gg=${f6(gg)}:gb=${f6(gb)}`
      + `:br=${f6(br)}:bg=${f6(bg)}:bb=${f6(bb)}`,
    );

    const args = [
      '-y', '-v', 'error', '-i', inFile, '-an',
      '-vf', filters.join(','),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart', outFile,
    ];
    const r = await spawnCollect(FFMPEG, args, { timeout: 20 * 60 * 1000 });
    if (r.code !== 0) {
      L.e('CopyrightSafe video failed: ' + r.err.slice(0, 400));
      return false;
    }
    return fileSize(outFile) > 0;
  } catch (t) {
    L.e('CopyrightSafe video failed', t);
    return false;
  }
}

async function mux(videoFile, audioFile, outFile) {
  try {
    const r = await spawnCollect(
      FFMPEG,
      ['-y', '-v', 'error', '-i', videoFile, '-i', audioFile,
        '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-movflags', '+faststart', outFile],
      { timeout: 10 * 60 * 1000 },
    );
    if (r.code !== 0) {
      L.e('CopyrightSafe mux failed: ' + r.err.slice(0, 300));
      return false;
    }
    return fileSize(outFile) > 0;
  } catch (t) {
    L.e('CopyrightSafe mux failed', t);
    return false;
  }
}

// ------------------------------------------------------------ helpers

export function fmtRange(startMs, endMs) {
  const m1 = Math.floor(startMs / 60000);
  const s1 = Math.floor((startMs / 1000) % 60);
  const m2 = Math.floor(endMs / 60000);
  const s2 = Math.floor((endMs / 1000) % 60);
  return `${m1}:${String(s1).padStart(2, '0')} – ${m2}:${String(s2).padStart(2, '0')}`;
}
