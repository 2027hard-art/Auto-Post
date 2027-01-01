import fs from 'node:fs';
import path from 'node:path';
import { sanitize, stripExt } from './text.js';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function pad2(n) {
  return String(n).padStart(2, '0');
}

/** Android Util.fmtTime — "dd MMM, hh:mm a" (Locale.US). */
export function fmtTime(at) {
  if (!at || at <= 0) return '—';
  const d = new Date(at);
  const h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]}, ${pad2(h12)}:${pad2(d.getMinutes())} ${ampm}`;
}

/** Store.addLog prefix — "dd MMM HH:mm" (Locale.US, 24h). */
export function activityTime(at = Date.now()) {
  const d = new Date(at);
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** "dd MMM HH:mm:ss" for alarm log lines. */
export function alarmTime(at) {
  const d = new Date(at);
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** "yyyyMMdd_HHmmss" for saved clip names. */
export function fileStamp(at = Date.now()) {
  const d = new Date(at);
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

export function safeName(name) {
  let n = stripExt(name == null ? 'video' : name);
  n = sanitize(n);
  n = n.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_').trim();
  if (!n) n = 'video';
  if (n.length > 60) n = n.slice(0, 60);
  return n + '.mp4';
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function rmrf(p) {
  try {
    fs.rmSync(p, { recursive: true, force: true });
  } catch {}
}

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

export function safeFileBase(name) {
  return path.basename(name);
}
