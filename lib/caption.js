import { cleanName, sanitize, stripExt } from './text.js';
import { MONTHS } from './util.js';

/** Caption helpers: hashtag block (3-4 top viral only), auto title, safe join. */

const MAX_TAGS = 4;

const TOP_VIRAL = [
  '#viral', '#trending', '#shorts', '#reels', '#fyp', '#foryou',
  '#explore', '#reelitfeelit', '#viralvideo', '#ytshorts',
];

export function title(s, fileName) {
  const base = cleanName(fileName);
  const tpl = (!s || !s.titleTpl || !String(s.titleTpl).trim()) ? '{title}' : s.titleTpl;
  const now = new Date();
  const date = `${String(now.getDate()).padStart(2, '0')} ${MONTHS[now.getMonth()]}`;
  return tpl.replace(/\{title\}/g, base).replace(/\{date\}/g, date).trim();
}

/** Pool from Store's tagPool, deduped case-insensitively, each starting with #. */
export function pool(s) {
  const out = [];
  if (!s || s.tagPool == null) return out;
  const seen = new Set();
  const parts = String(s.tagPool).split(/[,\s]+/);
  for (const raw of parts) {
    const p = raw.trim();
    if (!p) continue;
    const tag = p.startsWith('#') ? p : '#' + p;
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out;
}

/**
 * Only 3-4 top viral hashtags — priority list first, then fill from pool.
 * Ignores Store.allTags / Store.tagsPer.
 */
export function tags(s, idx) {
  const p = pool(s);
  if (p.length === 0) return '#viral';

  const chosen = [];
  const picked = new Set();

  for (const pri of TOP_VIRAL) {
    if (chosen.length >= MAX_TAGS) break;
    const priKey = pri.toLowerCase();
    for (const tag of p) {
      if (tag.toLowerCase() === priKey) {
        if (!picked.has(priKey)) {
          picked.add(priKey);
          chosen.push(tag);
        }
        break;
      }
    }
  }

  for (const tag of p) {
    if (chosen.length >= MAX_TAGS) break;
    const key = tag.toLowerCase();
    if (!picked.has(key)) {
      picked.add(key);
      chosen.push(tag);
    }
  }

  if (chosen.length === 0) chosen.push('#viral');
  return chosen.join(' ');
}

function cutTags(tagsStr, budget) {
  if (budget <= 0) return '';
  if (tagsStr.length <= budget) return tagsStr;
  let cut = tagsStr.lastIndexOf(' ', budget);
  if (cut <= 0) cut = budget;
  return tagsStr.slice(0, cut).trim();
}

/** Caption = only the small hashtag block (no title). Legacy mode. */
export function build(s, fileName, idx) {
  let t = tags(s, idx);
  if (!t || !t.trim()) t = '#viral';
  const max = s == null ? 0 : s.maxCaption;
  if (max > 0 && t.length > max) {
    t = cutTags(t, max);
    if (!t) t = '#viral';
  }
  return t;
}

/** Auto title from clip analysis (audio+motion based, filename aware). */
export function autoTitle(an, fileName) {
  if (!an) return cleanName(fileName);
  const base = cleanName(fileName);
  const generic = ['video', 'clip', 'short'].includes(base.toLowerCase()) || base.length < 3;

  const eRatio = an.meanEnergy > 1e-6 ? an.peakEnergy / an.meanEnergy : 1.0;
  const mRatio = an.meanMotion > 1e-6 ? an.peakMotion / an.meanMotion : 1.0;

  let mood;
  if (!an.hasAudio) {
    mood = mRatio >= 1.8 ? 'fast action' : 'visual moment';
  } else if (eRatio >= 2.2) {
    mood = 'high energy';
  } else if (eRatio >= 1.5) {
    mood = 'lively';
  } else {
    mood = 'smooth';
  }
  if (an.hasAudio && mRatio >= 2.0 && !mood.includes('action')) {
    mood = mood + ', fast action';
  }

  const pos = an.durMs > 0 ? an.peakMs / an.durMs : 0.5;
  let hook;
  if (pos < 0.25) hook = 'Hook in first seconds';
  else if (pos < 0.65) hook = 'Best moment in the middle';
  else hook = 'Watch till the end';

  const secs = Math.max(1, Math.floor(an.durMs / 1000));
  const kind = an.vertical ? 'Reel' : 'clip';

  if (generic) {
    return `${hook} — ${mood} ${kind} (${secs}s)`;
  }
  return `${base} — ${hook}, ${mood} (${secs}s)`;
}

/** Title on top, then 3-4 tags below. Respects maxCaption. */
export function joinTitleTags(s, titleStr, tagsStr) {
  const t = titleStr == null ? '' : String(titleStr).trim();
  const g = tagsStr == null ? '' : String(tagsStr).trim();
  let body;
  if (!t) body = g;
  else if (!g) body = t;
  else body = t + '\n\n' + g;

  const max = s == null ? 0 : s.maxCaption;
  if (max > 0 && body.length > max) {
    if (t) {
      const budget = max - t.length - 2;
      if (budget > 10) {
        const cut = cutTags(g, budget);
        body = cut ? (t + '\n\n' + cut) : t;
      } else {
        body = t.slice(0, Math.min(t.length, max));
      }
    } else {
      body = cutTags(g, max);
      if (!body) body = '#viral';
    }
  }
  return body;
}

export { cleanName, sanitize, stripExt };
