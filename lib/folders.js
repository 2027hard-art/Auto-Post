import fs from 'node:fs';
import path from 'node:path';
import { isVideoName } from './text.js';

/** Local-disk replacement for Android's SAF folder picker + Util.scan(). */

function cmpName(a, b) {
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  if (x < y) return -1;
  if (x > y) return 1;
  return 0;
}

/** List drives (Windows root) or directories inside a folder. */
export function listDir(input) {
  const raw = input == null ? '' : String(input).trim();
  if (process.platform === 'win32' && !raw) {
    const dirs = [];
    for (let c = 67; c <= 90; c++) {
      const p = String.fromCharCode(c) + ':\\';
      try {
        if (fs.existsSync(p)) dirs.push({ name: p, path: p });
      } catch {}
    }
    return { ok: true, path: '', parent: null, dirs, videos: [], root: true };
  }
  let p;
  try {
    p = raw ? path.resolve(raw) : (process.platform === 'win32' ? '' : '/');
  } catch {
    return { ok: false, error: 'Path galat hai' };
  }
  if (!p) return listDir('');

  let st;
  try {
    st = fs.statSync(p);
  } catch {
    return { ok: false, error: 'Folder nahi mila' };
  }
  if (!st.isDirectory()) return { ok: false, error: 'Ye folder nahi hai' };

  let ents;
  try {
    ents = fs.readdirSync(p, { withFileTypes: true });
  } catch (e) {
    return { ok: false, error: 'Folder read nahi hua: ' + (e && e.message ? e.message : e) };
  }

  const dirs = [];
  const videos = [];
  for (const e of ents) {
    const full = path.join(p, e.name);
    let isDir = e.isDirectory();
    let isFile = e.isFile();
    if (e.isSymbolicLink()) {
      try {
        const s2 = fs.statSync(full);
        isDir = s2.isDirectory();
        isFile = s2.isFile();
      } catch {
        continue;
      }
    }
    if (isDir) dirs.push({ name: e.name, path: full });
    else if (isFile && isVideoName(e.name)) videos.push(e.name);
  }
  dirs.sort(cmpName);
  videos.sort((a, b) => cmpName({ name: a }, { name: b }));

  let parent = null;
  let root = false;
  if (process.platform === 'win32') {
    const parsed = path.parse(p);
    if (p.toLowerCase() === parsed.root.toLowerCase()) {
      parent = '';
      root = true;
    } else {
      parent = path.dirname(p);
    }
  } else if (p === path.parse(p).root) {
    parent = null;
    root = true;
  } else {
    parent = path.dirname(p);
  }

  return { ok: true, path: p, parent, dirs, videos, root };
}

/**
 * Recursive scan like Util.scan(): root + 3 nested levels, video extensions only,
 * sorted case-insensitively by display name.
 */
export function scanFolder(rootRaw) {
  let root;
  try {
    root = path.resolve(String(rootRaw));
  } catch {
    return { ok: false, error: 'Path galat hai', videos: [] };
  }
  let st;
  try {
    st = fs.statSync(root);
  } catch {
    return { ok: false, error: 'Folder nahi mila', videos: [] };
  }
  if (!st.isDirectory()) return { ok: false, error: 'Ye folder nahi hai', videos: [] };

  const out = [];
  walk(root, 0, out);
  for (const v of out) v.docId = path.relative(root, v.uri).split(path.sep).join('/');
  out.sort(cmpName);
  return { ok: true, root, videos: out };
}

function walk(dir, depth, out) {
  if (depth > 3) return;
  let ents;
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) {
    const full = path.join(dir, e.name);
    let isDir = e.isDirectory();
    let isFile = e.isFile();
    if (e.isSymbolicLink()) {
      try {
        const s2 = fs.statSync(full);
        isDir = s2.isDirectory();
        isFile = s2.isFile();
      } catch {
        continue;
      }
    }
    if (isDir) {
      if (depth < 3) walk(full, depth + 1, out);
    } else if (isFile && isVideoName(e.name)) {
      out.push({ uri: full, name: e.name });
    }
  }
}
