/** Shared text helpers — exact port of Caption/Util sanitize logic. */

const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const DOMAIN_RE = /\b[a-z0-9][a-z0-9-]{0,60}\.(?:com|net|org|info|io|co|in|me|tv|xyz|top|site|online|app|link|club|live|pro|vip|fun|store|shop|cc|ru|to|ws|biz|name|us|uk|de|pk|bd|np|lk|ae|sa|ly|gg|so|su|cf|ml|ga|tk)\b(?:\/\S*)?/gi;

export function sanitize(text) {
  if (text == null) return '';
  let t = String(text).replace(URL_RE, ' ');
  t = t.replace(DOMAIN_RE, ' ');
  t = t.replace(/[\[\]{}()<>|@]+/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  return t;
}

export function stripExt(n) {
  if (n == null) return '';
  const dot = String(n).lastIndexOf('.');
  if (dot > 0) return String(n).substring(0, dot);
  return String(n);
}

export function cleanName(fileName) {
  let n = stripExt(fileName == null ? '' : fileName);
  n = n.replace(/_/g, ' ').replace(/-/g, ' ');
  n = sanitize(n);
  if (!n) n = 'Video';
  return n;
}

export function isVideoName(name, mime) {
  if (mime && mime.startsWith('video/')) return true;
  if (name == null) return false;
  const l = String(name).toLowerCase();
  return l.endsWith('.mp4') || l.endsWith('.mov') || l.endsWith('.mkv')
    || l.endsWith('.webm') || l.endsWith('.3gp') || l.endsWith('.avi')
    || l.endsWith('.m4v');
}
