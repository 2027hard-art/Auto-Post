// ReelPost Pro — single-file server (local + Vercel)

// entry.mjs
import http2 from "node:http";
import path9 from "node:path";
import { fileURLToPath as fileURLToPath4 } from "node:url";

// src/lib/app.js
import fs12 from "node:fs";
import path8 from "node:path";
import os4 from "node:os";
import crypto2 from "node:crypto";
import { fileURLToPath as fileURLToPath3 } from "node:url";
import { waitUntil } from "@vercel/functions";

// src/lib/logger.js
import fs from "node:fs";
import path from "node:path";
var MAX_LINES = 400;
var MAX_MSG = 4e3;
var RING = [];
var logFile = "";
var ready = false;
var cloudWriter = null;
var cloudDirty = false;
var flushTimer = null;
var flushChain = Promise.resolve();
function pad(n, w = 2) {
  return String(n).padStart(w, "0");
}
function timeStamp(d = /* @__PURE__ */ new Date()) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}
function initLogger(file, banner) {
  logFile = file;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  } catch {
  }
  ready = true;
  if (banner) write("I", banner);
}
function initCloudLogger(writer, banner) {
  logFile = "Blob: reelpost/app.log";
  cloudWriter = writer;
  ready = false;
  if (banner) write("I", banner);
}
function seedLogs(text) {
  if (!text) return;
  const lines = String(text).split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return;
  RING.length = 0;
  for (const line of lines.slice(-MAX_LINES)) RING.push(line);
}
function scheduleFlush() {
  if (!cloudWriter || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushLogs();
  }, 900);
  if (flushTimer.unref) flushTimer.unref();
}
function write(level, msg, err) {
  let text = msg == null ? "" : String(msg);
  if (err) {
    const name = err.name || "Error";
    const message = err.message || String(err);
    text += `  (${name}: ${message})`;
  }
  if (text.length > MAX_MSG) text = text.slice(0, MAX_MSG) + "\u2026";
  try {
    const tag = level === "E" ? "error" : level === "W" ? "warn" : level === "D" ? "debug" : "info";
    console.log(`[ReelPostPro][${tag}] ${text}`);
  } catch {
  }
  let line;
  try {
    line = `${timeStamp()}  ${text}`;
  } catch {
    line = text;
  }
  RING.push(line);
  while (RING.length > MAX_LINES) RING.shift();
  if (ready) {
    try {
      fs.appendFile(logFile, line + "\n", () => {
      });
    } catch {
    }
  } else if (cloudWriter) {
    cloudDirty = true;
    scheduleFlush();
  }
}
function flushLogs() {
  if (!cloudWriter) return Promise.resolve();
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!cloudDirty) return flushChain;
  cloudDirty = false;
  const text = RING.length ? RING.join("\n") + "\n" : "";
  flushChain = flushChain.catch(() => {
  }).then(() => cloudWriter(text)).catch((e) => {
    try {
      console.log("[ReelPostPro][warn] log flush fail: " + (e && e.message ? e.message : e));
    } catch {
    }
  });
  return flushChain;
}
var L = {
  TAG: "ReelPostPro",
  d: (m) => write("D", m),
  i: (m) => write("I", m),
  w: (m) => write("W", m),
  e: (m, err) => write("E", m, err),
  recent() {
    let out = "";
    for (const line of RING) out += line + "\n";
    return out;
  },
  size() {
    return RING.length;
  },
  clear() {
    RING.length = 0;
    if (cloudWriter) {
      cloudDirty = true;
      scheduleFlush();
    }
  },
  filePath() {
    return logFile;
  },
  flush: flushLogs
};

// src/lib/store.js
import fs2 from "node:fs";
import path2 from "node:path";

// src/lib/text.js
function isVideoName(name, mime) {
  if (mime && mime.startsWith("video/")) return true;
  if (name == null) return false;
  const l = String(name).toLowerCase();
  return l.endsWith(".mp4") || l.endsWith(".mov") || l.endsWith(".mkv") || l.endsWith(".webm") || l.endsWith(".3gp") || l.endsWith(".avi") || l.endsWith(".m4v");
}

// src/lib/util.js
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function pad2(n) {
  return String(n).padStart(2, "0");
}
function fmtTime(at) {
  if (!at || at <= 0) return "\u2014";
  const d = new Date(at);
  const h = d.getHours();
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]}, ${pad2(h12)}:${pad2(d.getMinutes())} ${ampm}`;
}
function activityTime(at = Date.now()) {
  const d = new Date(at);
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function alarmTime(at) {
  const d = new Date(at);
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}
function fileStamp(at = Date.now()) {
  const d = new Date(at);
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

// src/lib/assets_embed.js
var HASHTAGS_TEXT = "#viral\n#trending\n#reels\n#reel\n#instagram\n#instagood\n#facebook\n#fb\n#video\n#videos\n#shorts\n#short\n#fyp\n#fypage\n#fypvideo\n#fyptrending\n#foryou\n#foryoupage\n#explore\n#explorepage\n#discover\n#discovery\n#viralvideo\n#viraltiktok\n#trendingnow\n#trendingvideo\n#viralreels\n#reelsviral\n#reelsinstagram\n#reelsoftheday\n#bestreels\n#newreels\n#hotreels\n#youtube\n#ytshorts\n#shortsviral\n#love\n#likes\n#like4like\n#follow\n#follow4follow\n#followme\n#followers\n#followforfollow\n#mutual\n#likes4likes\n#lfl\n#f4f\n#ppo\n#tagsforlikes\n#photooftheday\n#picoftheday\n#beautiful\n#amazing\n#awesome\n#cool\n#nice\n#funny\n#comedy\n#humor\n#entertainment\n#entertain\n#dance\n#dancing\n#music\n#song\n#sound\n#trendingsound\n#remix\n#edit\n#edits\n#videoedit\n#creative\n#creativity\n#art\n#artist\n#photography\n#photos\n#picture\n#pictures\n#portrait\n#selfie\n#smile\n#happy\n#happiness\n#vibes\n#goodvibes\n#positive\n#motivation\n#inspired\n#inspiration\n#life\n#lifestyle\n#daily\n#dailyvlog\n#vlog\n#vlogger\n#travel\n#trip\n#adventure\n#nature\n#sunset\n#sunrise\n#beach\n#ocean\n#sky\n#flowers\n#food\n#foodie\n#cooking\n#recipe\n#fashion\n#style\n#outfit\n#beauty\n#makeup\n#fitness\n#workout\n#gym\n#sports\n#football\n#cricket\n#basketball\n#gaming\n#gamer\n#game\n#tech\n#technology\n#phone\n#android\n#diy\n#craft\n#home\n#decor\n#pets\n#pet\n#dog\n#cat\n#cute\n#baby\n#kids\n#family\n#friends\n#friendship\n#party\n#celebration\n#festival\n#wedding\n#birthday\n#christmas\n#newyear\n#eid\n#diwali\n#holi\n#india\n#indian\n#desi\n#bollywood\n#hindi\n#punjabi\n#tamil\n#telugu\n#bengali\n#marathi\n#gujarati\n#pakistan\n#bangladesh\n#nepal\n#world\n#worldwide\n#global\n#together\n#community\n#creator\n#creators\n#content\n#contentcreator\n#influencer\n#blogger\n#viralpost\n#post\n#posts\n#status\n#story\n#stories\n#live\n#new\n#latest\n#update\n#news\n#information\n#knowledge\n#learn\n#tutorial\n#howto\n#tips\n#tricks\n#hack\n#lifehack\n#fact\n#facts\n#didyouknow\n#quiz\n#question\n#answer\n#reply\n#comment\n#comments\n#share\n#shareit\n#repost\n#throwback\n#memory\n#memories\n#motivationmonday\n#throwbackthursday\n#funnyvideo\n#comedyvideo\n#dancevideo\n#musicvideo\n#newvideo\n#dailyvideo\n#viralstatus\n#viral1\n#viral2\n#viral3\n#viral4\n#viral5\n#viral6\n#viral7\n#viral8\n#viral9\n#viral10\n#trending1\n#trending2\n#trending3\n#trending4\n#trending5\n#trending6\n#trending7\n#trending8\n#trending9\n#trending10\n#reels1\n#reels2\n#reels3\n#reels4\n#reels5\n#reels6\n#reels7\n#reels8\n#reels9\n#reels10\n#shorts1\n#shorts2\n#shorts3\n#shorts4\n#shorts5\n#shorts6\n#shorts7\n#shorts8\n#shorts9\n#shorts10\n#fyp1\n#fyp2\n#fyp3\n#fyp4\n#fyp5\n#fyp6\n#fyp7\n#fyp8\n#fyp9\n#fyp10\n#foryou1\n#foryou2\n#foryou3\n#foryou4\n#foryou5\n#foryou6\n#foryou7\n#foryou8\n#foryou9\n#foryou10\n#explore1\n#explore2\n#explore3\n#explore4\n#explore5\n#explore6\n#explore7\n#explore8\n#explore9\n#explore10\n#viralvideo1\n#viralvideo2\n#viralvideo3\n#viralvideo4\n#viralvideo5\n#viralvideo6\n#viralvideo7\n#viralvideo8\n#viralvideo9\n#viralvideo10\n#reelsviral1\n#reelsviral2\n#reelsviral3\n#reelsviral4\n#reelsviral5\n#reelsviral6\n#reelsviral7\n#reelsviral8\n#reelsviral9\n#reelsviral10\n#trendingreels1\n#trendingreels2\n#trendingreels3\n#trendingreels4\n#trendingreels5\n#trendingreels6\n#trendingreels7\n#trendingreels8\n#trendingreels9\n#trendingreels10\n#instareels1\n#instareels2\n#instareels3\n#instareels4\n#instareels5\n#instareels6\n#instareels7\n#instareels8\n#instareels9\n#instareels10\n#newreels1\n#newreels2\n#newreels3\n#newreels4\n#newreels5\n#newreels6\n#newreels7\n#newreels8\n#newreels9\n#newreels10\n#bestreels1\n#bestreels2\n#bestreels3\n#bestreels4\n#bestreels5\n#bestreels6\n#bestreels7\n#bestreels8\n#bestreels9\n#bestreels10\n#viralpost1\n#viralpost2\n#viralpost3\n#viralpost4\n#viralpost5\n#viralpost6\n#viralpost7\n#viralpost8\n#viralpost9\n#viralpost10\n#comedy1\n#comedy2\n#comedy3\n#comedy4\n#comedy5\n#comedy6\n#comedy7\n#comedy8\n#comedy9\n#comedy10\n#dance1\n#dance2\n#dance3\n#dance4\n#dance5\n#dance6\n#dance7\n#dance8\n#dance9\n#dance10\n#music1\n#music2\n#music3\n#music4\n#music5\n#music6\n#music7\n#music8\n#music9\n#music10\n#love1\n#love2\n#love3\n#love4\n#love5\n#love6\n#love7\n#love8\n#love9\n#love10\n#follow1\n#follow2\n#follow3\n#follow4\n#follow5\n#follow6\n#follow7\n#follow8\n#follow9\n#follow10\n#likes1\n#likes2\n#likes3\n#likes4\n#likes5\n#likes6\n#likes7\n#likes8\n#likes9\n#likes10\n#creator1\n#creator2\n#creator3\n#creator4\n#creator5\n#creator6\n#creator7\n#creator8\n#creator9\n#creator10\n#content1\n#content2\n#content3\n#content4\n#content5\n#content6\n#content7\n#content8\n#content9\n#content10\n#daily1\n#daily2\n#daily3\n#daily4\n#daily5\n#daily6\n#daily7\n#daily8\n#daily9\n#daily10\n#fun1\n#fun2\n#fun3\n#fun4\n#fun5\n#fun6\n#fun7\n#fun8\n#fun9\n#fun10\n#hot1\n#hot2\n#hot3\n#hot4\n#hot5\n#hot6\n#hot7\n#hot8\n#hot9\n#hot10\n#top1\n#top2\n#top3\n#top4\n#top5\n#top6\n#top7\n#top8\n#top9\n#top10\n#viral2026\n#viral2025\n#viralnow\n#viraldaily\n#viralclub\n#viralpage\n#viralking\n#viralqueen\n#viralchallenge\n#trending2026\n#trending2025\n#trendingdaily\n#trendingclub\n#trendingpage\n#trendingking\n#trendingqueen\n#trendingchallenge\n#reels2026\n#reels2025\n#reelsnow\n#reelsdaily\n#reelsclub\n#reelspage\n#reelsking\n#reelsqueen\n#reelschallenge\n#reelsvideo\n#shorts2026\n#shorts2025\n#shortsnow\n#shortsdaily\n#shortsclub\n#shortspage\n#shortsking\n#shortsqueen\n#shortschallenge\n#shortsvideo\n#fyp2026\n#fyp2025\n#fypnow\n#fypdaily\n#fypclub\n#fyppage\n#fypking\n#fypqueen\n#fypchallenge\n#foryou2026\n#foryou2025\n#foryounow\n#foryoudaily\n#foryouclub\n#foryouking\n#foryouqueen\n#foryouchallenge\n#foryouvideo\n#explore2026\n#explore2025\n#explorenow\n#exploredaily\n#exploreclub\n#exploreking\n#explorequeen\n#explorechallenge\n#explorevideo\n#love2026\n#love2025\n#lovenow\n#lovedaily\n#loveclub\n#lovepage\n#loveking\n#lovequeen\n#lovechallenge\n#lovevideo\n#fun2026\n#fun2025\n#funnow\n#fundaily\n#funclub\n#funpage\n#funking\n#funqueen\n#funchallenge\n#funvideo\n#daily2026\n#daily2025\n#dailynow\n#dailydaily\n#dailyclub\n#dailypage\n#dailyking\n#dailyqueen\n#dailychallenge\n#new2026\n#new2025\n#newnow\n#newdaily\n#newclub\n#newpage\n#newking\n#newqueen\n#newchallenge\n#top2026\n#top2025\n#topnow\n#topdaily\n#topclub\n#toppage\n#topking\n#topqueen\n#topchallenge\n#topvideo\n#best2026\n#best2025\n#bestnow\n#bestdaily\n#bestclub\n#bestpage\n#bestking\n#bestqueen\n#bestchallenge\n#bestvideo\n#hot2026\n#hot2025\n#hotnow\n#hotdaily\n#hotclub\n#hotpage\n#hotking\n#hotqueen\n#hotchallenge\n#hotvideo\n";

// src/lib/store.js
var DEFAULTS = {
  // Facebook Page auth
  pageId: "",
  pageName: "",
  token: "",
  reelMode: true,
  // Folder + queue (FB)
  folderUri: "",
  folderName: "",
  cursor: 0,
  intervalMin: 300,
  nextAt: 0,
  active: false,
  // Caption
  titleTpl: "{title}",
  tagPool: "",
  allTags: true,
  tagsPer: 5,
  footer: "",
  maxCaption: 2100,
  // Runtime FB
  retries: 0,
  lastPostedName: "",
  lastPostedAt: 0,
  // YouTube auto-post
  ytClientId: "",
  ytClientSecret: "",
  ytRefreshToken: "",
  ytChannelName: "",
  ytChannelId: "",
  ytPrivacy: "public",
  ytShortsMode: true,
  ytActive: false,
  ytNextAt: 0,
  ytCursor: 0,
  ytRetries: 0,
  ytPostedCount: 0,
  ytFolderUri: "",
  ytFolderName: "",
  // Last used URL video source (saved permanently until changed)
  fbUrlSource: "",
  ytUrlSource: "",
  // Queue order: 'oldest' = start se pehla video, 'newest' = last video pehle
  fbOrder: "oldest",
  ytOrder: "oldest",
  // Optional FB cookie (browser localStorage se bhi aata hai) — FB scan/download ke liye
  fbCookie: ""
};
var PERSIST_FIELDS = [
  "pageId",
  "pageName",
  "token",
  "reelMode",
  "folderUri",
  "folderName",
  "cursor",
  "intervalMin",
  "nextAt",
  "active",
  "titleTpl",
  "tagPool",
  "allTags",
  "tagsPer",
  "footer",
  "maxCaption",
  "retries",
  "lastPostedName",
  "lastPostedAt",
  "ytClientId",
  "ytClientSecret",
  "ytRefreshToken",
  "ytChannelName",
  "ytChannelId",
  "ytPrivacy",
  "ytShortsMode",
  "ytActive",
  "ytNextAt",
  "ytCursor",
  "ytRetries",
  "ytPostedCount",
  "ytFolderUri",
  "ytFolderName",
  "fbUrlSource",
  "ytUrlSource",
  "fbOrder",
  "ytOrder",
  "fbCookie"
];
function videoFromState(x) {
  const v = {
    uri: x && x.u ? String(x.u) : "",
    docId: x && x.d ? String(x.d) : "",
    name: x && x.n ? String(x.n) : "",
    postedAt: Number(x && x.p) || 0,
    asVideo: !!(x && x.av)
  };
  if (x && x.uk && x.ui) {
    v.urlKind = String(x.uk);
    v.urlId = String(x.ui);
  }
  if (x && Number(x.pa) > 0) v.publishedAt = Number(x.pa);
  return v;
}
function videoToState(v) {
  const o = {
    u: v.uri,
    d: v.docId,
    n: v.name,
    p: v.postedAt,
    av: !!v.asVideo
  };
  if (v.urlKind && v.urlId) {
    o.uk = v.urlKind;
    o.ui = v.urlId;
  }
  if (Number(v.publishedAt) > 0) o.pa = Number(v.publishedAt);
  return o;
}
function loadBundledTags(assetsDir) {
  let sb = "";
  try {
    const raw = fs2.readFileSync(path2.join(assetsDir, "hashtags.txt"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      if (sb) sb += " ";
      sb += t;
    }
  } catch {
  }
  if (!sb) {
    for (const line of String(HASHTAGS_TEXT || "").split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      if (sb) sb += " ";
      sb += t;
    }
  }
  return sb;
}
function videoKey(v) {
  if (!v) return "";
  if (v.urlKind && v.urlId) return "url:" + String(v.urlKind) + ":" + String(v.urlId);
  if (v.docId) return "doc:" + String(v.docId);
  if (v.uri) return "uri:" + String(v.uri);
  if (v.name) return "name:" + String(v.name);
  return "";
}
var Store = class {
  constructor({ dataDir, assetsDir, storage: storage2 }) {
    this.dataDir = dataDir;
    this.assetsDir = assetsDir;
    this.storage = storage2;
    this.cloud = !!(storage2 && storage2.cloud);
    for (const [k, v] of Object.entries(DEFAULTS)) this[k] = v;
    this.videos = [];
    this.ytVideos = [];
    this.fbPosted = [];
    this.ytPosted = [];
    this.log = [];
    this._dirty = false;
    this._saving = null;
    this._saveTimer = null;
    this.lastSyncAt = 0;
  }
  async init() {
    try {
      const o = await this.storage.readState();
      if (o) this.applyStateObject(o);
      this.lastSyncAt = Date.now();
    } catch (e) {
      try {
        L.e("Store.load fail", e);
      } catch {
      }
    }
    if (!this.tagPool || !String(this.tagPool).trim()) {
      const bundled = bundledTags(this.assetsDir);
      this.tagPool = bundled || "viral, trending, reels, fyp, foryou";
    }
  }
  applyStateObject(o) {
    if (!o || typeof o !== "object") return;
    for (const [k, v] of Object.entries(DEFAULTS)) this[k] = v;
    this.videos = Array.isArray(o.videos) ? o.videos.map(videoFromState) : [];
    this.ytVideos = Array.isArray(o.ytVideos) ? o.ytVideos.map(videoFromState) : [];
    this.fbPosted = Array.isArray(o.fbPosted) ? o.fbPosted.map(String).filter(Boolean).slice(-5e3) : [];
    this.ytPosted = Array.isArray(o.ytPosted) ? o.ytPosted.map(String).filter(Boolean).slice(-5e3) : [];
    this.log = Array.isArray(o.log) ? o.log.map(String) : [];
    for (const f of PERSIST_FIELDS) {
      if (o[f] !== void 0 && o[f] !== null) {
        if (typeof DEFAULTS[f] === "boolean") this[f] = !!o[f];
        else if (typeof DEFAULTS[f] === "number") this[f] = Number(o[f]) || 0;
        else this[f] = String(o[f]);
      }
    }
    if (!this.tagPool || !String(this.tagPool).trim()) {
      const bundled = bundledTags(this.assetsDir);
      this.tagPool = bundled || "viral, trending, reels, fyp, foryou";
    }
    if (this.fbOrder !== "newest") this.fbOrder = "oldest";
    if (this.ytOrder !== "newest") this.ytOrder = "oldest";
    for (const v of this.videos) if (v.postedAt > 0) this.markPostedKey("fb", videoKey(v), false);
    for (const v of this.ytVideos) if (v.postedAt > 0) this.markPostedKey("yt", videoKey(v), false);
    this.applyPostedMarks("fb");
    this.applyPostedMarks("yt");
  }
  // ---- posted key helpers (never re-upload the same video)
  postedList(mode) {
    return mode === "yt" ? this.ytPosted : this.fbPosted;
  }
  markPostedKey(mode, key, save = true) {
    if (!key) return;
    const arr = this.postedList(mode);
    if (!arr.includes(key)) {
      arr.push(key);
      if (arr.length > 5e3) arr.splice(0, arr.length - 5e3);
    }
    if (save) this.save();
  }
  isPostedKey(mode, key) {
    if (!key) return false;
    return this.postedList(mode).includes(key);
  }
  /** Queue ke jin videos ke keys posted list me hain unhe posted mark karo. */
  applyPostedMarks(mode) {
    const arr = mode === "yt" ? this.ytVideos : this.videos;
    for (const v of arr) {
      const k = videoKey(v);
      if (k && this.isPostedKey(mode, k) && !(v.postedAt > 0)) v.postedAt = Date.now();
    }
  }
  orderFor(mode) {
    return (mode === "yt" ? this.ytOrder : this.fbOrder) === "newest" ? "newest" : "oldest";
  }
  /** Agla upload karne wala video ka index — order (oldest/newest) + posted keys ke hisaab se. */
  nextIndexFor(mode) {
    const arr = mode === "yt" ? this.ytVideos : this.videos;
    const newest = this.orderFor(mode) === "newest";
    for (let n = 0; n < arr.length; n++) {
      const i = newest ? arr.length - 1 - n : n;
      const v = arr[i];
      if (!v || v.postedAt > 0) continue;
      const k = videoKey(v);
      if (k && this.isPostedKey(mode, k)) {
        v.postedAt = Date.now();
        continue;
      }
      return i;
    }
    return -1;
  }
  // ---- FB helpers
  current() {
    const idx = this.nextIndexFor("fb");
    if (idx < 0) return null;
    this.cursor = idx;
    return this.videos[idx];
  }
  postedCount() {
    let n = 0;
    for (const v of this.videos) if (v.postedAt > 0 && this.isPostedKey("fb", videoKey(v))) n++;
    return n;
  }
  configured() {
    return !!(this.pageId && String(this.pageId).trim() && this.token && String(this.token).trim());
  }
  confirmPosted(idx, videoId2, video) {
    const v = video && typeof video === "object" ? video : idx >= 0 && idx < this.videos.length ? this.videos[idx] : null;
    if (!v) return;
    this.markPostedKey("fb", videoKey(v), false);
    if (idx >= 0 && idx < this.videos.length) {
      v.postedAt = Date.now();
      if (this.cursor <= idx) this.cursor = idx + 1;
    }
    this.lastPostedName = v.name;
    this.lastPostedAt = Date.now();
    this.retries = 0;
    this.addLog(`POSTED: ${v.name}  -> id ${videoId2}`);
    this.save();
  }
  /** Reset sirf failed/pending videos ko dobara try karta hai — posted videos kabhi repeat nahi hote. */
  resetQueue() {
    for (const v of this.videos) {
      const k = videoKey(v);
      if (k && this.isPostedKey("fb", k)) v.postedAt = v.postedAt || Date.now();
      else v.postedAt = 0;
    }
    this.cursor = 0;
    this.retries = 0;
    this.addLog("Queue reset (posted videos skip rahenge)");
    this.save();
  }
  // ---- YT helpers
  ytCurrent() {
    const idx = this.nextIndexFor("yt");
    if (idx < 0) return null;
    this.ytCursor = idx;
    return this.ytVideos[idx];
  }
  ytPostedCountNow() {
    let n = 0;
    for (const v of this.ytVideos) if (v.postedAt > 0 && this.isPostedKey("yt", videoKey(v))) n++;
    return n;
  }
  ytConfigured() {
    return !!(this.ytClientId && String(this.ytClientId).trim() && this.ytClientSecret && String(this.ytClientSecret).trim() && this.ytRefreshToken && String(this.ytRefreshToken).trim());
  }
  ytConfirmPosted(idx, videoId2, video) {
    const v = video && typeof video === "object" ? video : idx >= 0 && idx < this.ytVideos.length ? this.ytVideos[idx] : null;
    if (!v) return;
    this.markPostedKey("yt", videoKey(v), false);
    if (idx >= 0 && idx < this.ytVideos.length) {
      v.postedAt = Date.now();
      if (this.ytCursor <= idx) this.ytCursor = idx + 1;
    }
    this.ytRetries = 0;
    this.ytPostedCount++;
    this.addLog(`YT POSTED: ${v.name} -> id ${videoId2}`);
    this.save();
  }
  ytResetQueue() {
    for (const v of this.ytVideos) {
      const k = videoKey(v);
      if (k && this.isPostedKey("yt", k)) v.postedAt = v.postedAt || Date.now();
      else v.postedAt = 0;
    }
    this.ytCursor = 0;
    this.ytRetries = 0;
    this.addLog("YT queue reset (posted videos skip rahenge)");
    this.save();
  }
  addLog(msg) {
    const t = activityTime();
    this.log.unshift(`${t}  ${msg}`);
    while (this.log.length > 300) this.log.pop();
    try {
      L.i("[activity] " + msg);
    } catch {
    }
  }
  // ---- persistence
  serialize() {
    const o = {
      videos: this.videos.map(videoToState),
      ytVideos: this.ytVideos.map(videoToState),
      fbPosted: this.fbPosted,
      ytPosted: this.ytPosted,
      log: this.log
    };
    for (const f of PERSIST_FIELDS) o[f] = this[f];
    return o;
  }
  /** Queue a save. Local mode writes sync; cloud mode writes async (awaited by flush()). */
  save() {
    this._dirty = true;
    if (!this.cloud) {
      while (this._dirty) {
        this._dirty = false;
        try {
          const r = this.storage.writeState(this.serialize());
          if (r && typeof r.catch === "function") r.catch(() => {
          });
        } catch (e) {
          try {
            L.e("Store.save fail", e);
          } catch {
          }
        }
      }
      return;
    }
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      if (this._dirty && !this._saving) this._saving = this._drain();
    }, 120);
    if (this._saveTimer.unref) this._saveTimer.unref();
  }
  async _drain() {
    try {
      while (this._dirty) {
        this._dirty = false;
        const snapshot = this.serialize();
        try {
          await this.storage.writeState(snapshot);
          this.lastSyncAt = Date.now();
        } catch (e) {
          try {
            L.e("Store.save fail", e);
          } catch {
          }
        }
      }
    } finally {
      this._saving = null;
    }
  }
  /** Wait until all queued saves are written to storage. */
  async flush() {
    if (!this.cloud) return;
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
      if (this._dirty && !this._saving) this._saving = this._drain();
    }
    while (this._saving) {
      try {
        await this._saving;
      } catch {
      }
    }
    if (this._dirty && !this._saving) this._saving = this._drain();
    while (this._saving) {
      try {
        await this._saving;
      } catch {
      }
    }
  }
  /** Cloud: re-read state from storage. `fresh:true` bypasses CDN cache (use before mutations). */
  async reload({ fresh = true } = {}) {
    if (!this.cloud) return;
    await this.flush();
    try {
      const o = await this.storage.readState({ useCache: !fresh });
      if (o) this.applyStateObject(o);
      this.lastSyncAt = Date.now();
    } catch (e) {
      try {
        L.w("Store.reload fail: " + (e && e.message ? e.message : e));
      } catch {
      }
    }
  }
  async ensureFresh(maxAgeMs, { fresh = true } = {}) {
    if (!this.cloud) return;
    if (Date.now() - this.lastSyncAt <= maxAgeMs) return;
    await this.reload({ fresh });
  }
};
function bundledTags(assetsDir) {
  try {
    return loadBundledTags(assetsDir);
  } catch {
    return "";
  }
}
function loadStateForClient(s2, captionPool, helpers) {
  const fbLog = s2.log.slice(0, 30).join("\n");
  let ytLog = "";
  let shown = 0;
  for (let i = 0; i < s2.log.length && shown < 20; i++) {
    const line = s2.log[i];
    if (line.toLowerCase().includes("yt")) {
      ytLog += (ytLog ? "\n" : "") + line;
      shown++;
    }
  }
  return {
    configured: s2.configured(),
    ytConfigured: s2.ytConfigured(),
    pageId: s2.pageId,
    pageName: s2.pageName,
    active: !!s2.active,
    nextAt: s2.nextAt,
    nextAtText: helpers.fmtTime(s2.nextAt),
    videosCount: s2.videos.length,
    postedCount: s2.postedCount(),
    cursor: s2.cursor,
    reelMode: !!s2.reelMode,
    intervalMin: s2.intervalMin,
    maxCaption: s2.maxCaption,
    tagCount: captionPool(s2).length,
    folderName: s2.folderName || "",
    fbLogText: fbLog || "Abhi tak kuch nahi.",
    log: s2.log.slice(0, 60),
    ytActive: !!s2.ytActive,
    ytNextAt: s2.ytNextAt,
    ytNextAtText: helpers.fmtTime(s2.ytNextAt),
    ytVideosCount: s2.ytVideos.length,
    ytPostedCount: s2.ytPostedCountNow(),
    ytCursor: s2.ytCursor,
    ytPrivacy: s2.ytPrivacy || "public",
    ytShortsMode: !!s2.ytShortsMode,
    ytChannelName: s2.ytChannelName || "",
    ytChannelId: s2.ytChannelId || "",
    ytFolderName: s2.ytFolderName || "",
    ytLogText: ytLog || "Abhi tak koi YT activity nahi.",
    fbUrlSource: s2.fbUrlSource || "",
    ytUrlSource: s2.ytUrlSource || "",
    fbOrder: s2.orderFor("fb"),
    ytOrder: s2.orderFor("yt"),
    fbPending: s2.videos.filter((v) => !(v.postedAt > 0) && !s2.isPostedKey("fb", videoKey(v))).length,
    ytPending: s2.ytVideos.filter((v) => !(v.postedAt > 0) && !s2.isPostedKey("yt", videoKey(v))).length
  };
}

// src/lib/storage.js
import fs3 from "node:fs";
import fsp from "node:fs/promises";
import path3 from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { put, get, del, issueSignedToken, presignUrl } from "@vercel/blob";
var STATE_KEY = "reelpost/state.json";
var LOG_KEY = "reelpost/app.log";
var CLIPJOB_KEY = "reelpost/clipjob.json";
var CLIP_PREFIX = "reelpost/clips/";
function isCloudMode() {
  const s2 = String(process.env.REELPOST_STORAGE || "").trim().toLowerCase();
  if (s2 === "blob" || s2 === "cloud") return true;
  if (s2 === "local" || s2 === "fs") return false;
  return !!process.env.VERCEL;
}
var LocalStorage = class {
  constructor(dataDir) {
    this.cloud = false;
    this.dataDir = dataDir;
    this.stateFile = path3.join(dataDir, "state.json");
  }
  async readState() {
    try {
      const raw = fs3.readFileSync(this.stateFile, "utf8");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
  async writeState(o) {
    fs3.mkdirSync(this.dataDir, { recursive: true });
    const tmp = this.stateFile + ".tmp";
    fs3.writeFileSync(tmp, JSON.stringify(o), "utf8");
    fs3.renameSync(tmp, this.stateFile);
  }
  async readText(key) {
    try {
      return fs3.readFileSync(path3.join(this.dataDir, path3.basename(key)), "utf8");
    } catch {
      return "";
    }
  }
  async writeText(key, text) {
    const file = path3.join(this.dataDir, path3.basename(key));
    fs3.mkdirSync(path3.dirname(file), { recursive: true });
    fs3.writeFileSync(file, text == null ? "" : String(text), "utf8");
  }
  async downloadToFile(srcPath, dest) {
    await fsp.copyFile(srcPath, dest);
  }
  async uploadFile() {
    throw new Error("uploadFile sirf cloud mode me hai");
  }
  async signedGetUrl() {
    throw new Error("signed URL sirf cloud mode me hai");
  }
  async acquireLock() {
    return { id: "local", local: true };
  }
  async releaseLock() {
  }
  describe() {
    return this.stateFile;
  }
  mode() {
    return "local";
  }
};
var TEXTDB_PREFIX = process.env.REELPOST_TEXTDB_PREFIX || "rpa7f3c9e2b1d4f6a8c0e";
var TEXTDB_JSON_KEYS = /* @__PURE__ */ new Set([STATE_KEY, LOG_KEY, CLIPJOB_KEY]);
var TEXTDB_UPDATE_URL = "https://textdb.online/update";
var BlobStorage = class {
  constructor() {
    this.cloud = true;
    this._signCache = /* @__PURE__ */ new Map();
    this._mem = /* @__PURE__ */ new Map();
    this._blobCreds = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
    this._fallback = !this._blobCreds;
    this._warned = false;
  }
  _tdbKey(key) {
    const hash = crypto.createHash("sha1").update(String(key)).digest("hex").slice(0, 16);
    return TEXTDB_PREFIX + hash;
  }
  async _tdbRead(key) {
    try {
      const url = "https://textdb.online/" + this._tdbKey(key);
      const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15e3) });
      if (!r.ok) throw new Error("TextDB HTTP " + r.status);
      const raw = await r.text();
      if (!raw) return "";
      if (raw.startsWith("RPZ1:")) {
        return zlib.gunzipSync(Buffer.from(raw.slice(5), "base64")).toString("utf8");
      }
      return raw;
    } catch (e) {
      const cached = this._mem.get(key);
      if (cached !== void 0) return cached;
      throw e;
    }
  }
  async _tdbLockRead(key) {
    try {
      const url = "https://textdb.online/" + this._tdbKey(key);
      const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(1e4) });
      if (!r.ok) return "";
      const raw = await r.text();
      if (!raw) return "";
      if (raw.startsWith("RPZ1:")) {
        return zlib.gunzipSync(Buffer.from(raw.slice(5), "base64")).toString("utf8");
      }
      return raw;
    } catch {
      return "";
    }
  }
  async _tdbAcquireLock(name, ttlMs) {
    const key = `reelpost/locks/${name}.json`;
    const id = crypto.randomUUID();
    const body = JSON.stringify({ id, at: Date.now() });
    try {
      const cur = await this._tdbLockRead(key);
      if (cur) {
        let o = null;
        try {
          o = JSON.parse(cur);
        } catch {
        }
        if (o && Date.now() - (Number(o.at) || 0) <= ttlMs) return null;
      }
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 280)));
      await this._tdbWrite(key, body);
      await new Promise((r) => setTimeout(r, 420));
      const check = await this._tdbLockRead(key);
      let c = null;
      try {
        c = JSON.parse(check);
      } catch {
      }
      if (c && c.id === id) return { id, key, tdb: true };
    } catch {
    }
    return null;
  }
  async _tdbWrite(key, text) {
    const raw = String(text == null ? "" : text);
    this._mem.set(key, raw);
    const packed = "RPZ1:" + zlib.gzipSync(Buffer.from(raw, "utf8")).toString("base64");
    if (packed.length > 195e3) throw new Error("State bahut bada ho gaya (TextDB limit)");
    const body = new URLSearchParams({ key: this._tdbKey(key), value: packed });
    const r = await fetch(TEXTDB_UPDATE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(2e4)
    });
    if (!r.ok) throw new Error("TextDB HTTP " + r.status);
    const j = await r.json().catch(() => null);
    if (!j || Number(j.status) !== 1) throw new Error("TextDB save fail: " + JSON.stringify(j).slice(0, 160));
  }
  _becomesFallback(e) {
    if (!this._warned) {
      this._warned = true;
      try {
        console.warn("[storage] Vercel Blob unavailable, JSON state fallback active:", e && e.message ? e.message : e);
      } catch {
      }
    }
    this._fallback = true;
  }
  async readState(opts = {}) {
    return await this.readJson(STATE_KEY, opts) || null;
  }
  async writeState(o) {
    await this.writeText(STATE_KEY, JSON.stringify(o), "application/json");
  }
  async readJson(key, opts = {}) {
    const text = await this.readText(key, opts);
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  async readText(key, { useCache = true } = {}) {
    const canFallback = TEXTDB_JSON_KEYS.has(key);
    if (canFallback && this._fallback) return await this._tdbRead(key);
    try {
      const res = await get(key, { access: "private", useCache });
      if (!res || !res.stream) return "";
      try {
        return await new Response(res.stream).text();
      } catch {
        return "";
      }
    } catch (e) {
      if (!canFallback) throw e;
      this._becomesFallback(e);
      return await this._tdbRead(key);
    }
  }
  async writeText(key, text, contentType = "text/plain; charset=utf-8") {
    const body = text === "" || text == null ? "\n" : String(text);
    const canFallback = TEXTDB_JSON_KEYS.has(key);
    if (canFallback && this._fallback) {
      await this._tdbWrite(key, body);
      return;
    }
    try {
      await put(key, body, {
        access: "private",
        allowOverwrite: true,
        addRandomSuffix: false,
        cacheControlMaxAge: 60,
        contentType
      });
    } catch (e) {
      if (!canFallback) throw e;
      this._becomesFallback(e);
      await this._tdbWrite(key, body);
    }
  }
  async downloadToFile(key, dest) {
    const res = await get(key, { access: "private", useCache: true });
    if (!res || !res.stream) throw new Error("Blob nahi mila: " + key);
    await pipeline(Readable.fromWeb(res.stream), fs3.createWriteStream(dest));
  }
  async uploadFile(localPath, key, contentType = "video/mp4") {
    const body = fs3.createReadStream(localPath);
    await put(key, body, {
      access: "private",
      allowOverwrite: true,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      contentType
    });
  }
  async deleteBlob(key) {
    try {
      await del(key);
    } catch {
    }
  }
  /** Short-lived signed GET url for a private blob (cached token per pathname). */
  async signedGetUrl(key, { expiresInMs = 3600 * 1e3, download = false } = {}) {
    const now = Date.now();
    let entry = this._signCache.get(key);
    if (!entry || entry.tokenValidUntil < now + 60 * 1e3) {
      const token = await issueSignedToken({
        pathname: key,
        operations: ["get"],
        validUntil: now + 6 * 3600 * 1e3
      });
      entry = { token, tokenValidUntil: now + 6 * 3600 * 1e3 };
      if (this._signCache.size > 60) this._signCache.clear();
      this._signCache.set(key, entry);
    }
    const { presignedUrl } = await presignUrl(entry.token, {
      operation: "get",
      pathname: key,
      access: "private",
      validUntil: now + expiresInMs,
      useCache: false
    });
    if (!download) return presignedUrl;
    return presignedUrl + (presignedUrl.includes("?") ? "&" : "?") + "download=1";
  }
  /** Best-effort lock blob so doosra worker same video upload na kare. */
  async acquireLock(name, ttlMs = 6 * 60 * 1e3) {
    if (this._fallback) return await this._tdbAcquireLock(name, ttlMs);
    const key = `reelpost/locks/${name}.json`;
    const id = crypto.randomUUID();
    const body = JSON.stringify({ id, at: Date.now() });
    const write2 = (allowOverwrite) => put(key, body, {
      access: "private",
      allowOverwrite,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      contentType: "application/json"
    });
    try {
      await write2(false);
      return { id, key };
    } catch (e) {
      let existing = null;
      try {
        existing = await this.readJson(key, { useCache: false });
      } catch {
        throw e;
      }
      if (!existing) throw e;
      const at = Number(existing.at) || 0;
      if (Date.now() - at <= ttlMs) return null;
      try {
        await write2(true);
        const check = await this.readJson(key, { useCache: false });
        if (check && check.id === id) return { id, key };
      } catch {
      }
      return null;
    }
  }
  async releaseLock(lock) {
    if (!lock || !lock.key || lock.local) return;
    if (lock.tdb) {
      try {
        const cur = await this._tdbLockRead(lock.key);
        let c = null;
        try {
          c = JSON.parse(cur);
        } catch {
        }
        if (c && c.id === lock.id) await this._tdbWrite(lock.key, "");
      } catch {
      }
      return;
    }
    try {
      const cur = await this.readJson(lock.key, { useCache: false });
      if (cur && cur.id === lock.id) await del(lock.key);
    } catch {
    }
  }
  describe() {
    return this._fallback ? "textdb-fallback:reelpost/state.json" : "vercel-blob:reelpost/state.json";
  }
  mode() {
    return this._fallback ? "fallback" : "blob";
  }
};
function createStorage({ dataDir, cloud: cloud2 }) {
  return cloud2 ? new BlobStorage() : new LocalStorage(dataDir);
}

// src/lib/caption.js
var MAX_TAGS = 4;
var TOP_VIRAL = [
  "#viral",
  "#trending",
  "#shorts",
  "#reels",
  "#fyp",
  "#foryou",
  "#explore",
  "#reelitfeelit",
  "#viralvideo",
  "#ytshorts"
];
function titleFromSource(s2, sourceTitle2) {
  const base = String(sourceTitle2 == null ? "" : sourceTitle2).replace(/\s+/g, " ").trim();
  const rawTpl = !s2 || !s2.titleTpl || !String(s2.titleTpl).trim() ? "" : String(s2.titleTpl).trim();
  if (!rawTpl || rawTpl === "{title}") return base || "Video";
  const now = /* @__PURE__ */ new Date();
  const date = `${String(now.getDate()).padStart(2, "0")} ${MONTHS[now.getMonth()]}`;
  const out = rawTpl.replace(/\{title\}/g, base).replace(/\{date\}/g, date).trim();
  return out || base || "Video";
}
function pool(s2) {
  const out = [];
  if (!s2 || s2.tagPool == null) return out;
  const seen = /* @__PURE__ */ new Set();
  const parts = String(s2.tagPool).split(/[,\s]+/);
  for (const raw of parts) {
    const p = raw.trim();
    if (!p) continue;
    const tag = p.startsWith("#") ? p : "#" + p;
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out;
}
function tags(s2, idx) {
  const p = pool(s2);
  if (p.length === 0) return "#viral";
  const chosen = [];
  const picked = /* @__PURE__ */ new Set();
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
  if (chosen.length === 0) chosen.push("#viral");
  return chosen.join(" ");
}
function cutTags(tagsStr, budget) {
  if (budget <= 0) return "";
  if (tagsStr.length <= budget) return tagsStr;
  let cut = tagsStr.lastIndexOf(" ", budget);
  if (cut <= 0) cut = budget;
  return tagsStr.slice(0, cut).trim();
}
function build(s2, fileName, idx) {
  let t = tags(s2, idx);
  if (!t || !t.trim()) t = "#viral";
  const max = s2 == null ? 0 : s2.maxCaption;
  if (max > 0 && t.length > max) {
    t = cutTags(t, max);
    if (!t) t = "#viral";
  }
  return t;
}
function joinTitleTags(s2, titleStr, tagsStr) {
  const t = titleStr == null ? "" : String(titleStr).trim();
  const g = tagsStr == null ? "" : String(tagsStr).trim();
  let body;
  if (!t) body = g;
  else if (!g) body = t;
  else body = t + "\n\n" + g;
  const max = s2 == null ? 0 : s2.maxCaption;
  if (max > 0 && body.length > max) {
    if (t) {
      const budget = max - t.length - 2;
      if (budget > 10) {
        const cut = cutTags(g, budget);
        body = cut ? t + "\n\n" + cut : t;
      } else {
        body = t.slice(0, Math.min(t.length, max));
      }
    } else {
      body = cutTags(g, max);
      if (!body) body = "#viral";
    }
  }
  return body;
}

// src/lib/scheduler.js
import fs11 from "node:fs";
import path7 from "node:path";
import os3 from "node:os";

// src/lib/graph.js
import fs5 from "node:fs";

// src/lib/http.js
import fs4 from "node:fs";
import http from "node:http";
import https from "node:https";
import { URL as URL2 } from "node:url";
async function fetchText(url, { method = "GET", headers = {}, body = null, timeout = 12e4, redirect = "follow" } = {}) {
  try {
    const res = await fetch(url, {
      method,
      headers,
      body,
      redirect,
      signal: AbortSignal.timeout(timeout)
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, error: null };
  } catch (e) {
    return { status: 0, headers: new Headers(), text: "", error: e };
  }
}
async function postForm(url, body, { headers = {}, timeout = 12e4 } = {}) {
  return fetchText(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
    body,
    timeout
  });
}
function streamedRequest(url, { method = "POST", headers = {}, parts = [], timeout = 30 * 60 * 1e3 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (r) => {
      if (settled) return;
      settled = true;
      resolve(r);
    };
    let u;
    try {
      u = new URL2(url);
    } catch (e) {
      done({ status: 0, headers: {}, text: "", error: e });
      return;
    }
    let size = 0;
    try {
      for (const p of parts) {
        if (p.buffer !== void 0) size += Buffer.isBuffer(p.buffer) ? p.buffer.length : Buffer.byteLength(String(p.buffer));
        else if (p.file) size += fs4.statSync(p.file).size;
      }
    } catch (e) {
      done({ status: 0, headers: {}, text: "", error: e });
      return;
    }
    const h = { ...headers, "Content-Length": String(size) };
    const mod = u.protocol === "http:" ? http : https;
    let req;
    try {
      req = mod.request(u, { method, headers: h }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          done({
            status: res.statusCode || 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString("utf8"),
            error: null
          });
        });
        res.on("error", (e) => {
          done({ status: res.statusCode || 0, headers: res.headers, text: "", error: e });
        });
      });
    } catch (e) {
      done({ status: 0, headers: {}, text: "", error: e });
      return;
    }
    req.setTimeout(timeout, () => {
      try {
        req.destroy(new Error("Request timeout"));
      } catch {
      }
    });
    req.on("error", (e) => done({ status: 0, headers: {}, text: "", error: e }));
    (async () => {
      try {
        for (const p of parts) {
          if (p.buffer !== void 0) {
            const ok = req.write(p.buffer);
            if (!ok) await new Promise((r) => req.once("drain", r));
          } else if (p.file) {
            const rs = fs4.createReadStream(p.file, { highWaterMark: 256 * 1024 });
            for await (const chunk of rs) {
              const ok = req.write(chunk);
              if (!ok) await new Promise((r) => req.once("drain", r));
            }
          }
        }
        req.end();
      } catch (e) {
        try {
          req.destroy(e);
        } catch {
        }
        done({ status: 0, headers: {}, text: "", error: e });
      }
    })();
  });
}
function streamGet(url, { headers = {}, timeout = 12e4, redirects = 5, method = "GET" } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL2(url);
    } catch (e) {
      reject(e);
      return;
    }
    const mod = u.protocol === "http:" ? http : https;
    const req = mod.request(u, { method, headers }, (res) => {
      const code = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirects > 0) {
        try {
          res.resume();
        } catch {
        }
        const next = new URL2(res.headers.location, u).toString();
        streamGet(next, { headers, timeout, redirects: redirects - 1, method: code === 303 ? "GET" : method }).then(resolve, reject);
        return;
      }
      resolve(res);
    });
    req.setTimeout(timeout, () => {
      try {
        req.destroy(new Error("Request timeout"));
      } catch {
      }
    });
    req.on("error", reject);
    req.end();
  });
}

// src/lib/graph.js
var VER = "v27.0";
var BASE = "https://graph.facebook.com/" + VER;
function newRes() {
  return { ok: false, id: "", name: "", error: "", raw: "", uploadUrl: "" };
}
function enc(s2) {
  return encodeURIComponent(s2 == null ? "" : String(s2));
}
function safe(url) {
  if (!url) return "";
  const q = String(url).indexOf("?");
  const u = q < 0 ? String(url) : String(url).slice(0, q);
  return u.split(BASE).join("");
}
function parse(body, idKey = "id") {
  const r = newRes();
  r.raw = body == null ? "" : String(body);
  try {
    const o = JSON.parse(r.raw);
    if (o && o.error) {
      const e = o.error;
      r.error = `${e.message || "unknown"} [code ${e.code || 0}${e.error_subcode !== void 0 ? "/" + e.error_subcode : ""}]`;
      return r;
    }
    r.id = o[idKey] || "";
    r.name = o.name || "";
    r.uploadUrl = o.upload_url || "";
    r.ok = true;
  } catch (e) {
    r.error = "Bad response: " + (r.raw.length > 300 ? r.raw.slice(0, 300) : r.raw);
  }
  return r;
}
async function get2(url) {
  let r = newRes();
  try {
    L.d("GET " + safe(url));
    const resp = await fetchText(url, { method: "GET", timeout: 9e4 });
    if (resp.error) {
      L.e("GET fail " + safe(url) + ": " + resp.error);
      r.error = String(resp.error);
      return r;
    }
    const code = resp.status;
    r = parse(resp.text, "id");
    if (code >= 400 && (!r.error || !r.error.length)) r.error = "HTTP " + code;
    L.d("GET " + code + " " + safe(url) + (r.ok ? "" : " -> " + r.error));
  } catch (e) {
    L.e("GET fail " + safe(url) + ": " + e);
    r.error = String(e);
  }
  return r;
}
async function postForm2(url, body, idKey = "success") {
  let r = newRes();
  try {
    L.d("POST " + safe(url));
    const resp = await postForm(url, body, { timeout: 12e4 });
    if (resp.error) {
      L.e("POST fail " + safe(url) + ": " + resp.error);
      r.error = String(resp.error);
      return r;
    }
    const code = resp.status;
    r = parse(resp.text, idKey);
    if (code >= 400 && (!r.error || !r.error.length)) r.error = "HTTP " + code;
    L.d("POST " + code + " " + safe(url) + (r.ok ? "" : " -> " + r.error));
  } catch (e) {
    L.e("POST fail " + safe(url) + ": " + e);
    r.error = String(e);
  }
  return r;
}
async function myPages(userToken) {
  return get2(`${BASE}/me/accounts?fields=id,name,access_token&limit=100&access_token=${enc(userToken)}`);
}
async function exchange(appId, appSecret, shortToken) {
  return get2(`${BASE}/oauth/access_token?grant_type=fb_exchange_token&client_id=${enc(appId)}&client_secret=${enc(appSecret)}&fb_exchange_token=${enc(shortToken)}`);
}
async function uploadVideo(pageId, token, filePath, title, description) {
  const r = newRes();
  let sizeKb = 0;
  try {
    sizeKb = Math.floor(requireSize(filePath) / 1024);
  } catch {
  }
  L.i(`Video upload: ${filePath}  ${sizeKb} KB`);
  try {
    const boundary = "----ReelPost" + Math.floor(Math.random() * 4294967295).toString(16);
    const fields = [["access_token", token]];
    if (title != null && String(title).trim()) fields.push(["title", String(title).trim()]);
    fields.push(["description", description == null ? "" : String(description)]);
    fields.push(["published", "true"]);
    const chunks = [];
    for (const [k, v] of fields) {
      chunks.push(Buffer.from(`--${boundary}\r
`, "utf8"));
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${k}"\r
\r
`, "utf8"));
      chunks.push(Buffer.from(String(v), "utf8"));
      chunks.push(Buffer.from("\r\n", "utf8"));
    }
    chunks.push(Buffer.from(`--${boundary}\r
`, "utf8"));
    chunks.push(Buffer.from('Content-Disposition: form-data; name="source"; filename="video.mp4"\r\n', "utf8"));
    chunks.push(Buffer.from("Content-Type: video/mp4\r\n\r\n", "utf8"));
    const head = Buffer.concat(chunks);
    const tail = Buffer.from(`\r
--${boundary}--\r
`, "utf8");
    const resp = await streamedRequest(`${BASE}/${pageId}/videos`, {
      method: "POST",
      headers: { "Content-Type": "multipart/form-data; boundary=" + boundary },
      parts: [{ buffer: head }, { file: filePath }, { buffer: tail }],
      timeout: 16 * 60 * 1e3
    });
    if (resp.error) {
      L.e("Video upload fail", resp.error);
      r.error = String(resp.error);
      return r;
    }
    const code = resp.status;
    const parsed = parse(resp.text, "id");
    Object.assign(r, parsed);
    if (code >= 400 && (!r.error || !r.error.length)) r.error = "HTTP " + code;
    L.i("Video upload response: HTTP " + code + (r.ok ? " ok id=" + r.id : " err=" + r.error));
  } catch (e) {
    L.e("Video upload fail", e);
    r.error = String(e);
  }
  return r;
}
function fsStatSize(p) {
  return fs5.statSync(p).size;
}
async function uploadReel(pageId, token, filePath, description) {
  const start = await postForm2(
    `${BASE}/${pageId}/video_reels`,
    `upload_phase=start&file_size=${fsStatSize(filePath)}&access_token=${enc(token)}`,
    "video_id"
  );
  if (!start.ok) return start;
  if (!start.id || !start.uploadUrl) {
    const e = newRes();
    e.error = "Reel start fail: " + start.raw;
    return e;
  }
  const upErr = await uploadBinary(start.uploadUrl, token, filePath);
  if (upErr != null) {
    const e = newRes();
    e.error = "Reel upload fail: " + upErr;
    return e;
  }
  const fin = await postForm2(
    `${BASE}/${pageId}/video_reels`,
    "upload_phase=finish&video_id=" + enc(start.id) + "&video_state=PUBLISHED&description=" + enc(description == null ? "" : description) + "&access_token=" + enc(token)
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
    method: "POST",
    headers: {
      Authorization: "OAuth " + token,
      offset: "0",
      file_size: String(size),
      "Content-Type": "application/octet-stream"
    },
    parts: [{ file: filePath }],
    timeout: 31 * 60 * 1e3
  });
  if (resp.error) return String(resp.error);
  if (resp.status >= 200 && resp.status < 300) return null;
  return `HTTP ${resp.status} ${resp.text.length > 200 ? resp.text.slice(0, 200) : resp.text}`;
}

// src/lib/youtube-api.js
import fs6 from "node:fs";
function newRes2() {
  return { ok: false, videoId: "", channelName: "", channelId: "", error: "", raw: "" };
}
function enc2(s2) {
  try {
    return encodeURIComponent(s2 == null ? "" : String(s2));
  } catch {
    return "";
  }
}
async function getAccessToken(clientId, clientSecret, refreshToken) {
  const body = "grant_type=refresh_token&client_id=" + enc2(clientId) + "&client_secret=" + enc2(clientSecret) + "&refresh_token=" + enc2(refreshToken);
  const resp = await postForm("https://oauth2.googleapis.com/token", body, { timeout: 6e4 });
  if (resp.error) {
    L.e("YT token error", resp.error);
    return null;
  }
  const code = resp.status;
  L.d("YT token -> HTTP " + code + " len=" + resp.text.length);
  if (code !== 200) {
    L.e("YT token fail: " + (resp.text.length > 200 ? resp.text.slice(0, 200) : resp.text));
    return null;
  }
  try {
    const at = JSON.parse(resp.text).access_token || "";
    return at || null;
  } catch {
    return null;
  }
}
async function verify(clientId, clientSecret, refreshToken) {
  const r = newRes2();
  const at = await getAccessToken(clientId, clientSecret, refreshToken);
  if (!at) {
    r.error = "Access token nahi mila (credentials ya refresh token galat)";
    return r;
  }
  try {
    const resp = await fetchText("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
      method: "GET",
      headers: { Authorization: "Bearer " + at },
      timeout: 6e4
    });
    if (resp.error) {
      r.error = String(resp.error);
      L.e("YT verify error", resp.error);
      return r;
    }
    const code = resp.status;
    L.d("YT verify -> HTTP " + code);
    if (code !== 200) {
      r.error = `HTTP ${code}: ${resp.text.length > 200 ? resp.text.slice(0, 200) : resp.text}`;
      return r;
    }
    const items = JSON.parse(resp.text).items;
    if (!items || items.length === 0) {
      r.error = "Channel nahi mila \u2014 account me YouTube channel banao pehle";
      return r;
    }
    const first = items[0];
    r.channelId = first.id || "";
    r.channelName = first.snippet ? first.snippet.title || r.channelId : r.channelId;
    r.ok = true;
    r.raw = resp.text;
  } catch (e) {
    r.error = String(e);
    L.e("YT verify error", e);
  }
  return r;
}
async function upload(clientId, clientSecret, refreshToken, filePath, title, description, privacy) {
  const r = newRes2();
  const at = await getAccessToken(clientId, clientSecret, refreshToken);
  if (!at) {
    r.error = "Access token nahi mila";
    return r;
  }
  try {
    const size = fs6.statSync(filePath).size;
    const body = JSON.stringify({
      snippet: { title, description, categoryId: "22" },
      status: { privacyStatus: privacy, selfDeclaredMadeForKids: false }
    });
    const initUrl = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status";
    const init = await fetchText(initUrl, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + at,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(size),
        "X-Upload-Content-Type": "video/mp4"
      },
      body,
      timeout: 12e4
    });
    if (init.error) {
      r.error = "Init " + String(init.error);
      L.e("YT upload error", init.error);
      return r;
    }
    if (init.status !== 200) {
      const resp = init.text;
      r.error = `Init HTTP ${init.status}: ${resp.length > 200 ? resp.slice(0, 200) : resp}`;
      return r;
    }
    const uploadUrl = init.headers.get("location");
    if (!uploadUrl) {
      r.error = "Upload URL nahi mila";
      return r;
    }
    L.i("YT upload URL ready, bytes=" + size);
    const put2 = await streamedRequest(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "video/mp4" },
      parts: [{ file: filePath }],
      timeout: 31 * 60 * 1e3
    });
    if (put2.error) {
      r.error = String(put2.error);
      L.e("YT upload error", put2.error);
      return r;
    }
    const code2 = put2.status;
    const resp2 = put2.text;
    L.i("YT upload PUT -> HTTP " + code2);
    if (code2 !== 200) {
      r.error = `Upload HTTP ${code2}: ${resp2.length > 200 ? resp2.slice(0, 200) : resp2}`;
      return r;
    }
    r.videoId = JSON.parse(resp2).id || "";
    r.ok = !!r.videoId;
    r.raw = resp2;
    if (!r.ok) r.error = "No video id";
  } catch (e) {
    r.error = String(e);
    L.e("YT upload error", e);
  }
  return r;
}

// src/lib/media.js
import fs8 from "node:fs";
import os from "node:os";
import path4 from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// src/lib/yt-download.js
import fs7 from "node:fs";
import fsp2 from "node:fs/promises";
var YT_RE = /(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/;
var PLAYER_URL = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";
var VISITOR_URL = "https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false";
var VISIONOS_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
var WEB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var UA_ANDROID = "com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip";
var PARALLEL_CONNS = 12;
function videoId(raw) {
  if (raw == null) return null;
  const m = YT_RE.exec(String(raw).trim());
  if (m) return m[1];
  const s2 = String(raw).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s2)) return s2;
  return null;
}
async function postJson(url, body, ua, clientNum, clientVer, visitorData) {
  const headers = {
    "Content-Type": "application/json; charset=UTF-8",
    "User-Agent": ua,
    "X-YouTube-Client-Name": clientNum,
    "X-YouTube-Client-Version": clientVer,
    "X-Goog-Api-Format-Version": "2",
    "Accept-Language": "en-US,en;q=0.9"
  };
  if (visitorData) headers["X-Goog-Visitor-Id"] = visitorData;
  const resp = await fetchText(url, { method: "POST", headers, body, timeout: 6e4 });
  if (resp.error) throw resp.error;
  L.d(`YT: POST -> HTTP ${resp.status} len=${resp.text.length}`);
  return resp.text;
}
function visionOsClient(visitorData) {
  const client = {
    clientName: "VISIONOS",
    clientVersion: "1.02",
    clientId: "101",
    deviceMake: "Apple",
    deviceModel: "RealityDevice14,1",
    osName: "visionOS",
    osVersion: "2.0.21O207",
    userAgent: VISIONOS_UA,
    hl: "en",
    gl: "US"
  };
  if (visitorData) client.visitorData = visitorData;
  return client;
}
async function fetchVisitorData() {
  try {
    const body = JSON.stringify({ context: { client: visionOsClient(null) } });
    const resp = await postJson(VISITOR_URL, body, VISIONOS_UA, "101", "1.02", null);
    if (resp) {
      try {
        const j = JSON.parse(resp);
        const vd = j.visitorData || j.responseContext && j.responseContext.visitorData || "";
        if (vd) return vd;
      } catch {
      }
    }
  } catch (t) {
    L.w("YT: visitor_id endpoint failed: " + t);
  }
  try {
    const res = await streamGet("https://www.youtube.com/watch?v=dQw4w9WgXcQ", {
      headers: { "User-Agent": VISIONOS_UA, "Accept-Language": "en-US,en;q=0.9" },
      timeout: 3e4
    });
    const chunks = [];
    for await (const c of res) chunks.push(c);
    const html = Buffer.concat(chunks).toString("utf8");
    const m = /"visitorData"\s*:\s*"([^"]+)"/.exec(html);
    if (m) return m[1];
  } catch (t) {
    L.w("YT: watch scrape failed: " + t);
  }
  return null;
}
async function fetchPlayer(id, clientName, clientVersion, clientNum, ua, extraJson, visitorData) {
  const client = {
    clientName,
    clientVersion,
    clientId: clientNum,
    userAgent: ua,
    hl: "en",
    gl: "US"
  };
  if (visitorData) client.visitorData = visitorData;
  try {
    const extra = JSON.parse(extraJson);
    for (const k of Object.keys(extra)) client[k] = extra[k];
  } catch {
  }
  const body = JSON.stringify({
    context: { client },
    videoId: id,
    contentCheckOk: true,
    racyCheckOk: true
  });
  const resp = await postJson(PLAYER_URL, body, ua, clientNum, clientVersion, visitorData);
  if (!resp) return null;
  try {
    return JSON.parse(resp);
  } catch {
    return null;
  }
}
async function tryClients(id, visitorData) {
  const configs = [
    [
      "VISIONOS",
      "1.02",
      "101",
      VISIONOS_UA,
      '{"deviceMake":"Apple","deviceModel":"RealityDevice14,1","osName":"visionOS","osVersion":"2.0.21O207"}'
    ],
    ["TVHTML5_SIMPLY_EMBEDDED_PLAYER", "2.0", "85", WEB_UA, '{"clientScreen":"EMBED"}'],
    ["WEB_EMBEDDED_PLAYER", "1.20250101.00.00", "56", WEB_UA, "{}"]
  ];
  let last = null;
  for (const cfg of configs) {
    try {
      L.i("YT: trying " + cfg[0]);
      const player = await fetchPlayer(id, cfg[0], cfg[1], cfg[2], cfg[3], cfg[4], visitorData);
      if (!player) {
        L.w(`YT: ${cfg[0]} -> null`);
        continue;
      }
      const playability = player.playabilityStatus || null;
      const st = playability ? playability.status || "?" : "?";
      const rsn = playability ? playability.reason || "" : "";
      const streaming = player.streamingData || null;
      const hasStreaming = !!streaming && (!!streaming.formats || !!streaming.adaptiveFormats);
      L.i(`YT: ${cfg[0]} status=${st} hasStreaming=${hasStreaming}${rsn ? " reason=" + rsn : ""}`);
      if (st === "OK" && hasStreaming) return { player, error: null };
      if (!last) last = { player: null, error: null };
      last.error = "status=" + st + (rsn ? ": " + rsn : "");
    } catch (t) {
      L.e(`YT: ${cfg[0]} threw`, t);
    }
  }
  return last;
}
function pickMuxed(formats) {
  if (!formats) return null;
  let best360 = null;
  let best720 = null;
  for (const f of formats) {
    if (!f) continue;
    const mime = f.mimeType || "";
    if (!mime.startsWith("video/mp4")) continue;
    if (mime.includes("codecs") && !mime.includes("mp4a")) continue;
    const url = f.url || "";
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
function pickAdaptive(formats) {
  if (!formats) return null;
  let vUrl = null;
  let vBest = -1;
  let aUrl = null;
  let aBest = -1;
  for (const f of formats) {
    if (!f) continue;
    const mime = f.mimeType || "";
    const url = f.url || "";
    if (!url) continue;
    if (mime.startsWith("video/mp4")) {
      const hh = f.height || 0;
      if (hh > 720) continue;
      if (hh > vBest) {
        vBest = hh;
        vUrl = url;
      }
    } else if (mime.startsWith("audio/mp4")) {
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
async function downloadParallel(url, outPath, progress, label) {
  let clen = -1;
  let rangeOk = false;
  try {
    const probe2 = await streamGet(url, {
      headers: { "User-Agent": UA_ANDROID, Range: "bytes=0-1023" },
      timeout: 2e4
    });
    const pcode = probe2.statusCode || 0;
    if (pcode === 206) {
      const cr = probe2.headers["content-range"];
      if (cr) {
        const slash = cr.lastIndexOf("/");
        if (slash > 0) {
          const n = parseInt(cr.slice(slash + 1), 10);
          if (!Number.isNaN(n)) clen = n;
        }
      }
      rangeOk = true;
    } else if (pcode === 200) {
      clen = parseInt(probe2.headers["content-length"] || "-1", 10);
    }
    try {
      probe2.destroy();
    } catch {
    }
  } catch (t) {
    L.w("ClipMaker.dl: probe failed: " + t);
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
    const fd = fs7.openSync(outPath, "w");
    fs7.ftruncateSync(fd, clen);
    fs7.closeSync(fd);
  } catch (e) {
    L.w("ClipMaker.dl: preallocate fail: " + e);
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
      const pct = Math.min(100, Math.floor(done * 100 / clen));
      progress(`${label} ${pct}%  (${Math.floor(done / 1048576)}/${Math.floor(clen / 1048576)} MB)`);
    }
  };
  const worker = async (idx) => {
    const start = idx * chunk;
    const end = idx === nChunks - 1 ? clen - 1 : Math.min(clen - 1, (idx + 1) * chunk - 1);
    const res = await streamGet(url, {
      headers: {
        "User-Agent": UA_ANDROID,
        Range: `bytes=${start}-${end}`,
        "Accept-Encoding": "identity"
      },
      timeout: 18e4
    });
    const code = res.statusCode || 0;
    if (code !== 206 && code !== 200) {
      let errText = "";
      try {
        const chunks = [];
        for await (const c of res) chunks.push(c);
        errText = Buffer.concat(chunks).toString("utf8");
      } catch {
      }
      throw new Error(`Chunk HTTP ${code} ${errText.length > 100 ? errText.slice(0, 100) : errText}`);
    }
    if (code === 200 && start > 0) {
      try {
        res.destroy();
      } catch {
      }
      throw new Error("Chunk HTTP 200 (range ignored)");
    }
    const fh = await fsp2.open(outPath, "r+");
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
    Array.from({ length: nChunks }, (_, i) => worker(i))
  );
  const firstErr = results.find((r) => r.status === "rejected");
  if (firstErr) {
    L.e("ClipMaker.dl: chunk fail -> single retry", firstErr.reason);
    failed = true;
  }
  report(true);
  let size = -1;
  try {
    size = fs7.statSync(outPath).size;
  } catch {
  }
  if (failed || size !== clen) {
    if (!failed) L.w("ClipMaker.dl: size mismatch -> single retry");
    try {
      fs7.rmSync(outPath, { force: true });
    } catch {
    }
    await downloadSingle(url, outPath, progress, label);
  }
}
async function downloadSingle(url, outPath, progress, label) {
  const res = await streamGet(url, {
    headers: { "User-Agent": UA_ANDROID, "Accept-Encoding": "identity" },
    timeout: 18e4
  });
  const code = res.statusCode || 0;
  if (code >= 400) {
    let errText = "";
    try {
      const chunks = [];
      for await (const c of res) chunks.push(c);
      errText = Buffer.concat(chunks).toString("utf8");
    } catch {
    }
    throw new Error(`HTTP ${code} ${errText.length > 100 ? errText.slice(0, 100) : errText}`);
  }
  const total = parseInt(res.headers["content-length"] || "-1", 10);
  const fh = await fsp2.open(outPath, "w");
  let done = 0;
  let lastPct = -1;
  try {
    for await (const buf of res) {
      const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
      await fh.write(b, 0, b.length);
      done += b.length;
      if (total > 0 && progress) {
        const pct = Math.floor(done * 100 / total);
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

// src/lib/media.js
var require2 = createRequire(import.meta.url);
var HERE_DIR = path4.dirname(fileURLToPath(import.meta.url));
var ROOT = path4.basename(HERE_DIR) === "lib" ? path4.resolve(HERE_DIR, "..") : HERE_DIR;
var FFMPEG_PKGS = {
  "linux-x64": () => require2.resolve("@ffmpeg-installer/linux-x64/package.json"),
  "linux-arm64": () => require2.resolve("@ffmpeg-installer/linux-arm64/package.json"),
  "darwin-x64": () => require2.resolve("@ffmpeg-installer/darwin-x64/package.json"),
  "darwin-arm64": () => require2.resolve("@ffmpeg-installer/darwin-arm64/package.json"),
  "win32-x64": () => require2.resolve("@ffmpeg-installer/win32-x64/package.json")
};
var FFPROBE_PKGS = {
  "linux-x64": () => require2.resolve("@ffprobe-installer/linux-x64/package.json"),
  "linux-arm64": () => require2.resolve("@ffprobe-installer/linux-arm64/package.json"),
  "darwin-x64": () => require2.resolve("@ffprobe-installer/darwin-x64/package.json"),
  "darwin-arm64": () => require2.resolve("@ffprobe-installer/darwin-arm64/package.json"),
  "win32-x64": () => require2.resolve("@ffprobe-installer/win32-x64/package.json")
};
function ensureExec(p) {
  if (!p || process.platform === "win32") return p;
  try {
    if (!fs8.statSync(p).isFile()) return p;
    fs8.accessSync(p, fs8.constants.X_OK);
    return p;
  } catch {
  }
  try {
    const dir = path4.join(os.tmpdir(), "reelpost-bin");
    fs8.mkdirSync(dir, { recursive: true });
    const dest = path4.join(dir, path4.basename(p));
    const size = fs8.statSync(p).size;
    let same = false;
    try {
      same = fs8.statSync(dest).size === size;
    } catch {
    }
    if (!same) fs8.copyFileSync(p, dest);
    fs8.chmodSync(dest, 493);
    return dest;
  } catch {
    return p;
  }
}
function resolveMediaBin(envName, pkgMap, pkgPrefix, binBase, legacyName) {
  const env = process.env[envName];
  if (env && fs8.existsSync(env)) return ensureExec(env);
  const key = `${process.platform}-${process.arch}`;
  const binFile = process.platform === "win32" ? binBase + ".exe" : binBase;
  const direct = path4.join(ROOT, "node_modules", `${pkgPrefix}/${key}`, binFile);
  if (fs8.existsSync(direct)) return ensureExec(direct);
  const loader = pkgMap[key];
  if (loader) {
    try {
      const pj = loader();
      const cand = path4.join(path4.dirname(pj), binFile);
      if (fs8.existsSync(cand)) return ensureExec(cand);
    } catch {
    }
  }
  if (legacyName) {
    try {
      const mod = require2(legacyName);
      const p = typeof mod === "string" ? mod : mod && mod.path;
      if (p && fs8.existsSync(p)) return ensureExec(p);
    } catch {
    }
  }
  return binBase;
}
var FFMPEG = resolveMediaBin("FFMPEG_PATH", FFMPEG_PKGS, "@ffmpeg-installer", "ffmpeg", "ffmpeg-static");
var FFPROBE = resolveMediaBin("FFPROBE_PATH", FFPROBE_PKGS, "@ffprobe-installer", "ffprobe", "ffprobe-static");
function ffmpegPath() {
  return FFMPEG;
}
function ffprobePath() {
  return FFPROBE;
}
var BUCKET_MS = 500;
var MAX_SEC = 60;
function fileSize(p) {
  try {
    return fs8.statSync(p).size;
  } catch {
    return 0;
  }
}
function clearDirFiles(dir) {
  try {
    fs8.mkdirSync(dir, { recursive: true });
  } catch {
  }
  let entries = [];
  try {
    entries = fs8.readdirSync(dir);
  } catch {
  }
  for (const name of entries) {
    const p = path4.join(dir, name);
    try {
      if (fs8.statSync(p).isFile()) fs8.rmSync(p, { force: true });
    } catch {
    }
  }
}
function spawnCollect(bin, args, { stdin = null, timeout = 30 * 60 * 1e3 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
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
        err: Buffer.concat(errChunks).toString("utf8")
      });
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      finish(-2);
    }, timeout);
    child.stdout.on("data", (c) => outChunks.push(c));
    child.stderr.on("data", (c) => errChunks.push(c));
    child.on("error", (e) => {
      errChunks.push(Buffer.from(String(e)));
      finish(-1);
    });
    child.on("close", (code) => finish(code == null ? -1 : code));
    try {
      child.stdin.on("error", () => {
      });
      if (stdin) child.stdin.end(stdin);
      else child.stdin.end();
    } catch {
    }
  });
}
function spawnStream(bin, args, onData, { timeout = 30 * 60 * 1e3 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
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
      resolve({ code, err: Buffer.concat(errChunks).toString("utf8"), streamErr });
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      finish(-2);
    }, timeout);
    child.stdout.on("data", (c) => {
      if (streamErr) return;
      try {
        onData(c);
      } catch (e) {
        streamErr = e;
      }
    });
    child.stderr.on("data", (c) => errChunks.push(c));
    child.on("error", (e) => {
      errChunks.push(Buffer.from(String(e)));
      finish(-1);
    });
    child.on("close", (code) => finish(code == null ? -1 : code));
  });
}
async function probe(file) {
  const r = await spawnCollect(
    FFPROBE,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
    { timeout: 6e4 }
  );
  if (r.code !== 0) return null;
  try {
    return JSON.parse(r.out.toString("utf8"));
  } catch {
    return null;
  }
}
function rotationOfVideoStream(s2) {
  let rot = 0;
  if (s2.tags && s2.tags.rotate) rot = parseInt(s2.tags.rotate, 10) || 0;
  if (Array.isArray(s2.side_data_list)) {
    for (const sd of s2.side_data_list) {
      if (sd && sd.rotation !== void 0) rot = parseInt(sd.rotation, 10) || 0;
    }
  }
  return rot;
}
async function durationMs(file) {
  const j = await probe(file);
  if (!j || !j.format) return 0;
  const d = parseFloat(j.format.duration);
  if (!isFinite(d) || d <= 0) return 0;
  return Math.round(d * 1e3);
}
async function sizeOf(file) {
  const j = await probe(file);
  if (!j) return [0, 0];
  let w = 0;
  let h = 0;
  for (const s2 of j.streams || []) {
    if (s2.codec_type === "video") {
      w = parseInt(s2.width, 10) || 0;
      h = parseInt(s2.height, 10) || 0;
      const rot = rotationOfVideoStream(s2);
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
    const usable = buf.length - buf.length % 2;
    if (usable < buf.length) carry = Buffer.from(buf.subarray(usable));
    const samplesPerBucket = 4e3;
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
    ["-v", "error", ...inputArgs, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
    onData,
    { timeout: 15 * 60 * 1e3 }
  );
  const e = new Array(nb).fill(0);
  for (let i = 0; i < nb; i++) e[i] = cnt[i] > 0 ? Math.sqrt(sum[i] / cnt[i]) : 0;
  return e;
}
async function loudness(file, durMs) {
  return loudnessWithInput(["-i", file], durMs);
}
async function loudnessRemote(url, durMs) {
  return loudnessWithInput(["-user_agent", UA_ANDROID, "-i", url], durMs);
}
async function durationMsRemote(url) {
  const r = await spawnCollect(
    FFPROBE,
    [
      "-v",
      "error",
      "-user_agent",
      UA_ANDROID,
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      url
    ],
    { timeout: 6e4 }
  );
  if (r.code !== 0) {
    L.w("ClipMaker: remote duration probe fail: " + r.err.slice(0, 200));
    return 0;
  }
  try {
    const j = JSON.parse(r.out.toString("utf8"));
    const d = parseFloat(j && j.format && j.format.duration);
    if (!isFinite(d) || d <= 0) return 0;
    return Math.round(d * 1e3);
  } catch {
    return 0;
  }
}
async function motion(file, durMs, sampleMs = 1e4) {
  const nb = Math.floor(durMs / BUCKET_MS) + 2;
  const m = new Array(nb).fill(0);
  if (sampleMs < 500) sampleMs = 500;
  if (sampleMs > 1e4) sampleMs = 1e4;
  const spread = Math.max(1, Math.floor(sampleMs / BUCKET_MS));
  const fps = 1e3 / sampleMs;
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
    ["-v", "error", "-i", file, "-an", "-vf", vf, "-f", "rawvideo", "-"],
    onData,
    { timeout: 20 * 60 * 1e3 }
  );
  L.i(`motion: ${samples} samples over ${Math.floor(durMs / 1e3)}s`);
  return m;
}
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
    if (bestGap < 4e3) break;
    const len = Math.min(
      Math.min(maxSec * 1e3, Math.max(5e3, Math.floor(durMs / (want + 2)))),
      bestGap - 500
    );
    if (len < 3e3) break;
    const st = bestStart + Math.floor((bestGap - len) / 2);
    out.push([st, Math.min(durMs, st + len)]);
  }
}
function pick(energy, motionArr, want, maxSec, durMs) {
  const nb = energy.length;
  const out = [];
  if (!want || want <= 0) want = 1;
  if (!maxSec || maxSec <= 0 || maxSec > MAX_SEC) maxSec = MAX_SEC;
  if (durMs <= maxSec * 1e3) {
    out.push([0, durMs]);
    L.i(`ClipMaker: video chhota - 1 clip poora (${Math.floor(durMs / 1e3)}s)`);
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
    sm[i] = (a + 2 * combined[i] + b) / 4;
  }
  const head = Math.max(8, Math.min(360, Math.floor(nb * 0.06)));
  const tail = Math.max(8, Math.min(360, Math.floor(nb * 0.08)));
  const mid = nb / 2;
  if (mid > 0) {
    for (let i = 0; i < nb; i++) {
      const d = Math.abs(i - mid) / mid;
      sm[i] *= 1 - 0.35 * d * d;
    }
  }
  const maxBuckets = Math.max(16, maxSec * 1e3 / BUCKET_MS);
  const minBuckets = 16;
  const gapMs = Math.min(6e4, Math.max(5e3, Math.floor(durMs * 15 / 100)));
  const pad3 = Math.max(20, Math.floor(gapMs / BUCKET_MS));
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
      L.w("ClipMaker: low peak score " + bestScore.toFixed(2));
      break;
    }
    const g = growPick(sm, best, maxBuckets, minBuckets, used, nb);
    const st = g[0] * BUCKET_MS;
    let en = Math.min(durMs, (g[1] + 1) * BUCKET_MS);
    if (en - st > maxSec * 1e3) en = st + maxSec * 1e3;
    if (en - st < 4e3) {
      used[best] = true;
      continue;
    }
    L.i(`ClipMaker: pick ${Math.floor(st / 1e3)}s-${Math.floor(en / 1e3)}s (${Math.floor((en - st) / 1e3)}s, score=${bestScore.toFixed(2)}${motionArr != null ? " a+m" : " audio"})`);
    out.push([st, en]);
    const from = Math.max(0, g[0] - pad3);
    const to = Math.min(nb - 1, g[1] + pad3);
    for (let i = from; i <= to; i++) used[i] = true;
  }
  if (out.length < want) fillGaps(out, want, maxSec, durMs);
  out.sort((x, y) => x[0] - y[0]);
  return out;
}
async function cutClip(input, startMs, maxMs, outFile) {
  try {
    const args = [
      "-y",
      "-v",
      "error",
      "-ss",
      (Math.max(0, startMs) / 1e3).toFixed(3),
      "-i",
      input,
      "-t",
      (maxMs / 1e3).toFixed(3),
      "-map",
      "0:v:0",
      "-map",
      "0:a:0?",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      outFile
    ];
    const r = await spawnCollect(FFMPEG, args, { timeout: 15 * 60 * 1e3 });
    if (r.code !== 0) L.w("ClipMaker cut ffmpeg: " + r.err.slice(0, 300));
  } catch (e) {
    L.w("ClipMaker cut fail: " + e);
  }
  return fileSize(outFile) > 1024;
}
async function cutTwoSources(videoInput, audioInput, startMs, maxMs, outFile) {
  try {
    const ss = (Math.max(0, startMs) / 1e3).toFixed(3);
    const args = [
      "-y",
      "-v",
      "error",
      "-ss",
      ss,
      "-i",
      videoInput,
      "-ss",
      ss,
      "-i",
      audioInput,
      "-t",
      (maxMs / 1e3).toFixed(3),
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      outFile
    ];
    const r = await spawnCollect(FFMPEG, args, { timeout: 15 * 60 * 1e3 });
    if (r.code !== 0) L.w("ClipMaker twoPass cut ffmpeg: " + r.err.slice(0, 300));
  } catch (e) {
    L.w("ClipMaker twoPass cut fail: " + e);
  }
  return fileSize(outFile) > 1024;
}
async function cutTwoSourcesRemote(videoUrl, audioUrl, startMs, maxMs, outFile) {
  try {
    const ss = (Math.max(0, startMs) / 1e3).toFixed(3);
    const args = [
      "-y",
      "-v",
      "error",
      "-ss",
      ss,
      "-user_agent",
      UA_ANDROID,
      "-i",
      videoUrl,
      "-ss",
      ss,
      "-user_agent",
      UA_ANDROID,
      "-i",
      audioUrl,
      "-t",
      (maxMs / 1e3).toFixed(3),
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      outFile
    ];
    const r = await spawnCollect(FFMPEG, args, { timeout: 15 * 60 * 1e3 });
    if (r.code !== 0) L.w("ClipMaker stream cut ffmpeg: " + r.err.slice(0, 300));
  } catch (e) {
    L.w("ClipMaker stream cut fail: " + e);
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
    height: h
  };
  const clipDur = await durationMs(f);
  if (clipDur > 0) clip.endMs = clip.startMs + clipDur;
  return clip;
}
async function make(input, outDir, want, targetSec, progress, { clear = true } = {}) {
  if (!targetSec || targetSec <= 0 || targetSec > MAX_SEC) targetSec = MAX_SEC;
  if (!want || want <= 0) want = 1;
  if (clear) clearDirFiles(outDir);
  fs8.mkdirSync(outDir, { recursive: true });
  const durMs = await durationMs(input);
  if (durMs <= 1e3) throw new Error("Video ka duration nahi mila");
  L.i(`ClipMaker: video ${Math.floor(durMs / 1e3)}s, want=${want}, target=${targetSec}s`);
  if (progress) progress("Audio scan ho raha hai\u2026");
  const energy = await loudness(input, durMs);
  let motionArr = null;
  try {
    if (progress) progress("Video motion scan ho raha hai\u2026");
    motionArr = await motion(input, durMs, 1e4);
  } catch (t) {
    L.w("motion scan failed: " + t);
  }
  const ranges = pick(energy, motionArr, want, targetSec, durMs);
  if (ranges.length === 0) throw new Error("Koi moment nahi mila");
  const srcWH = await sizeOf(input);
  const out = [];
  for (let i = 0; i < ranges.length; i++) {
    const rg = ranges[i];
    if (progress) progress(`Short ${i + 1} kaat rahe hain\u2026`);
    const f = path4.join(outDir, `Short${i + 1}_${Date.now()}.mp4`);
    const ok = await cutClip(input, rg[0], targetSec * 1e3, f);
    if (!ok) {
      L.w(`ClipMaker: Short ${i + 1} cut fail`);
      try {
        fs8.rmSync(f, { force: true });
      } catch {
      }
      continue;
    }
    const clip = await buildClip(srcWH, f, rg, out.length + 1);
    L.i(`ClipMaker: Short ${clip.index} ${Math.floor(fileSize(f) / 1024)} KB`);
    out.push(clip);
  }
  if (out.length === 0) throw new Error("Clip banane me fail");
  if (progress) progress(`Ho gaya \u2014 ${out.length} Short taiyar`);
  return out;
}
async function makeFromUrlParallel(muxedUrl, outDir, want, maxSec, progress) {
  if (!maxSec || maxSec <= 0 || maxSec > MAX_SEC) maxSec = MAX_SEC;
  clearDirFiles(outDir);
  fs8.mkdirSync(outDir, { recursive: true });
  const tmp = path4.join(outDir, `_tmp_dl_${Date.now()}`);
  fs8.mkdirSync(tmp, { recursive: true });
  const full = path4.join(tmp, "full.mp4");
  try {
    if (progress) progress("Video download ho rahi hai\u2026");
    await downloadParallel(muxedUrl, full, progress, "Video");
    if (!fs8.existsSync(full) || fileSize(full) < 1024) throw new Error("Download fail");
    L.i(`ClipMaker: full ${Math.floor(fileSize(full) / 1024 / 1024)} MB downloaded`);
    return await make(full, outDir, want, maxSec, progress, { clear: false });
  } finally {
    try {
      fs8.rmSync(tmp, { recursive: true, force: true });
    } catch {
    }
  }
}
async function makeTwoPass(audioUrl, videoUrl, outDir, want, maxSec, progress) {
  if (!maxSec || maxSec <= 0 || maxSec > MAX_SEC) maxSec = MAX_SEC;
  if (!want || want <= 0) want = 1;
  clearDirFiles(outDir);
  fs8.mkdirSync(outDir, { recursive: true });
  L.i(`ClipMaker: ffmpeg=${FFMPEG} ffprobe=${FFPROBE}`);
  try {
    if (progress) progress("Audio info\u2026");
    const durMs = await durationMsRemote(audioUrl);
    if (durMs <= 1e3) throw new Error("Duration nahi mila");
    L.i(`ClipMaker.twoPass: stream mode dur=${Math.floor(durMs / 1e3)}s want=${want} max=${maxSec}s`);
    if (progress) progress("Audio scan ho raha hai\u2026");
    const energy = await loudnessRemote(audioUrl, durMs);
    const ranges = pick(energy, null, want, maxSec, durMs);
    if (ranges.length === 0) throw new Error("Koi moment nahi mila");
    const out = [];
    for (let i = 0; i < ranges.length; i++) {
      const rg = ranges[i];
      if (progress) progress(`Short ${i + 1} kaat rahe hain\u2026`);
      const f = path4.join(outDir, `Short${i + 1}_${Date.now()}.mp4`);
      const ok = await cutTwoSourcesRemote(videoUrl, audioUrl, rg[0], maxSec * 1e3, f);
      if (!ok) {
        L.w(`ClipMaker.twoPass: Short ${i + 1} stream cut fail`);
        try {
          fs8.rmSync(f, { force: true });
        } catch {
        }
        continue;
      }
      out.push(await buildClip([0, 0], f, rg, out.length + 1));
    }
    if (out.length === 0) throw new Error("Stream cut fail");
    if (progress) progress(`Ho gaya \u2014 ${out.length} Short taiyar`);
    return out;
  } catch (t) {
    L.w("ClipMaker.twoPass: stream fail \u2014 full download fallback: " + (t && t.message ? t.message : t));
    clearDirFiles(outDir);
    fs8.mkdirSync(outDir, { recursive: true });
    return await makeTwoPassFiles(audioUrl, videoUrl, outDir, want, maxSec, progress);
  }
}
async function makeTwoPassFiles(audioUrl, videoUrl, outDir, want, maxSec, progress) {
  const tmp = path4.join(outDir, `_tmp_aud_${Date.now()}`);
  fs8.mkdirSync(tmp, { recursive: true });
  const audioFile = path4.join(tmp, "audio.m4a");
  const videoFile = path4.join(tmp, "video.mp4");
  try {
    if (progress) progress("Audio download ho raha hai\u2026");
    await downloadParallel(audioUrl, audioFile, progress, "Audio");
    L.i(`ClipMaker.twoPass: audio ${Math.floor(fileSize(audioFile) / 1024)} KB`);
    if (progress) progress("Audio scan ho raha hai\u2026");
    const durMs = await durationMs(audioFile);
    if (durMs <= 1e3) throw new Error("Duration nahi mila");
    const energy = await loudness(audioFile, durMs);
    const ranges = pick(energy, null, want, maxSec, durMs);
    if (ranges.length === 0) throw new Error("Koi moment nahi mila");
    if (progress) progress("Video download ho rahi hai\u2026");
    await downloadParallel(videoUrl, videoFile, progress, "Video");
    const srcWH = await sizeOf(videoFile);
    const out = [];
    for (let i = 0; i < ranges.length; i++) {
      const rg = ranges[i];
      if (progress) progress(`Short ${i + 1} kaat rahe hain\u2026`);
      const f = path4.join(outDir, `Short${i + 1}_${Date.now()}.mp4`);
      const ok = await cutTwoSources(videoFile, audioFile, rg[0], maxSec * 1e3, f);
      if (!ok) {
        L.w(`ClipMaker.twoPass: Short ${i + 1} cut fail`);
        try {
          fs8.rmSync(f, { force: true });
        } catch {
        }
        continue;
      }
      out.push(await buildClip(srcWH, f, rg, out.length + 1));
    }
    if (out.length === 0) throw new Error("Clip banane me fail");
    if (progress) progress(`Ho gaya \u2014 ${out.length} Short taiyar`);
    return out;
  } finally {
    try {
      fs8.rmSync(tmp, { recursive: true, force: true });
    } catch {
    }
  }
}
var PITCH_RATIO = 1.065;
var NOISE_AMP = 0.012;
var AM_FREQ = 45;
var AM_DEPTH = 0.12;
var CROP = 0.9;
var BRIGHT = 1.04;
var CONTRAST = 1.04;
var SATURATION = 1.06;
var XSHIFT = 0.02;
async function transform(inFile, outFile) {
  const dir = path4.dirname(outFile);
  const aOut = path4.join(dir, "_cs_a.m4a");
  const vOut = path4.join(dir, "_cs_v.mp4");
  try {
    const info = await probe(inFile);
    if (!info) {
      L.w("CopyrightSafe: probe fail");
      return false;
    }
    const a = await processAudio(inFile, info, aOut);
    const v = await processVideo(inFile, info, vOut);
    if (!a || !v) {
      L.w(`CopyrightSafe: audio=${a} video=${v}`);
      try {
        fs8.rmSync(aOut, { force: true });
        fs8.rmSync(vOut, { force: true });
      } catch {
      }
      return false;
    }
    const ok = await mux(vOut, aOut, outFile);
    try {
      fs8.rmSync(aOut, { force: true });
      fs8.rmSync(vOut, { force: true });
    } catch {
    }
    L.i("CopyrightSafe: " + (ok ? "OK" : "FAIL"));
    return ok;
  } catch (t) {
    L.e("CopyrightSafe.transform failed", t);
    try {
      fs8.rmSync(aOut, { force: true });
      fs8.rmSync(vOut, { force: true });
    } catch {
    }
    return false;
  }
}
function makeRng(seed) {
  let s2 = seed >>> 0;
  return () => {
    s2 = s2 + 1831565813 >>> 0;
    let t = s2;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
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
    const am = 1 + AM_DEPTH * Math.sin(twoPiF * t);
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
var MUSIC_FREQS = [130.81, 196, 261.63, 329.63, 392];
var MUSIC_AMPS = [0.55, 0.4, 0.35, 0.25, 0.2];
var MUSIC_MASTER = 0.13;
function mixMusic(pcm, sampleRate, channels, startFrame) {
  const frameCount = Math.floor(pcm.length / channels);
  for (let f = 0; f < frameCount; f++) {
    const sample = startFrame + f;
    const t = sample / sampleRate;
    const lfo = 0.7 + 0.3 * Math.sin(2 * Math.PI * 0.1 * t);
    const vib = 1 + 3e-3 * Math.sin(2 * Math.PI * 5 * t);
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
    const as = (info.streams || []).find((s2) => s2.codec_type === "audio");
    if (!as) return false;
    const sr = parseInt(as.sample_rate, 10) || 48e3;
    const ch = parseInt(as.channels, 10) || 2;
    const dec = await spawnCollect(
      FFMPEG,
      ["-v", "error", "-i", inFile, "-vn", "-ac", String(ch), "-ar", String(sr), "-f", "s16le", "-"],
      { timeout: 10 * 60 * 1e3 }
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
    const enc3 = await spawnCollect(
      FFMPEG,
      [
        "-y",
        "-v",
        "error",
        "-f",
        "s16le",
        "-ar",
        String(sr),
        "-ac",
        String(ch),
        "-i",
        "pipe:0",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        outFile
      ],
      { stdin: outBuf, timeout: 10 * 60 * 1e3 }
    );
    if (enc3.code !== 0) {
      L.e("CopyrightSafe audio failed: " + enc3.err.slice(0, 300));
      return false;
    }
    return fileSize(outFile) > 0;
  } catch (t) {
    L.e("CopyrightSafe audio failed", t);
    return false;
  }
}
async function processVideo(inFile, info, outFile) {
  try {
    const vs = (info.streams || []).find((s2) => s2.codec_type === "video");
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
      `colorchannelmixer=rr=${f6(rr)}:rg=${f6(rg)}:rb=${f6(rb)}:gr=${f6(gr)}:gg=${f6(gg)}:gb=${f6(gb)}:br=${f6(br)}:bg=${f6(bg)}:bb=${f6(bb)}`
    );
    const args = [
      "-y",
      "-v",
      "error",
      "-i",
      inFile,
      "-an",
      "-vf",
      filters.join(","),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      outFile
    ];
    const r = await spawnCollect(FFMPEG, args, { timeout: 20 * 60 * 1e3 });
    if (r.code !== 0) {
      L.e("CopyrightSafe video failed: " + r.err.slice(0, 400));
      return false;
    }
    return fileSize(outFile) > 0;
  } catch (t) {
    L.e("CopyrightSafe video failed", t);
    return false;
  }
}
async function mux(videoFile, audioFile, outFile) {
  try {
    const r = await spawnCollect(
      FFMPEG,
      [
        "-y",
        "-v",
        "error",
        "-i",
        videoFile,
        "-i",
        audioFile,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        outFile
      ],
      { timeout: 10 * 60 * 1e3 }
    );
    if (r.code !== 0) {
      L.e("CopyrightSafe mux failed: " + r.err.slice(0, 300));
      return false;
    }
    return fileSize(outFile) > 0;
  } catch (t) {
    L.e("CopyrightSafe mux failed", t);
    return false;
  }
}
function fmtRange(startMs, endMs) {
  const m1 = Math.floor(startMs / 6e4);
  const s1 = Math.floor(startMs / 1e3 % 60);
  const m2 = Math.floor(endMs / 6e4);
  const s2 = Math.floor(endMs / 1e3 % 60);
  return `${m1}:${String(s1).padStart(2, "0")} \u2013 ${m2}:${String(s2).padStart(2, "0")}`;
}

// src/lib/folders.js
import fs9 from "node:fs";
import path5 from "node:path";
function cmpName(a, b) {
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  if (x < y) return -1;
  if (x > y) return 1;
  return 0;
}
function listDir(input) {
  const raw = input == null ? "" : String(input).trim();
  if (process.platform === "win32" && !raw) {
    const dirs2 = [];
    for (let c = 67; c <= 90; c++) {
      const p2 = String.fromCharCode(c) + ":\\";
      try {
        if (fs9.existsSync(p2)) dirs2.push({ name: p2, path: p2 });
      } catch {
      }
    }
    return { ok: true, path: "", parent: null, dirs: dirs2, videos: [], root: true };
  }
  let p;
  try {
    p = raw ? path5.resolve(raw) : process.platform === "win32" ? "" : "/";
  } catch {
    return { ok: false, error: "Path galat hai" };
  }
  if (!p) return listDir("");
  let st;
  try {
    st = fs9.statSync(p);
  } catch {
    return { ok: false, error: "Folder nahi mila" };
  }
  if (!st.isDirectory()) return { ok: false, error: "Ye folder nahi hai" };
  let ents;
  try {
    ents = fs9.readdirSync(p, { withFileTypes: true });
  } catch (e) {
    return { ok: false, error: "Folder read nahi hua: " + (e && e.message ? e.message : e) };
  }
  const dirs = [];
  const videos = [];
  for (const e of ents) {
    const full = path5.join(p, e.name);
    let isDir = e.isDirectory();
    let isFile = e.isFile();
    if (e.isSymbolicLink()) {
      try {
        const s2 = fs9.statSync(full);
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
  if (process.platform === "win32") {
    const parsed = path5.parse(p);
    if (p.toLowerCase() === parsed.root.toLowerCase()) {
      parent = "";
      root = true;
    } else {
      parent = path5.dirname(p);
    }
  } else if (p === path5.parse(p).root) {
    parent = null;
    root = true;
  } else {
    parent = path5.dirname(p);
  }
  return { ok: true, path: p, parent, dirs, videos, root };
}
function scanFolder(rootRaw) {
  let root;
  try {
    root = path5.resolve(String(rootRaw));
  } catch {
    return { ok: false, error: "Path galat hai", videos: [] };
  }
  let st;
  try {
    st = fs9.statSync(root);
  } catch {
    return { ok: false, error: "Folder nahi mila", videos: [] };
  }
  if (!st.isDirectory()) return { ok: false, error: "Ye folder nahi hai", videos: [] };
  const out = [];
  walk(root, 0, out);
  for (const v of out) v.docId = path5.relative(root, v.uri).split(path5.sep).join("/");
  out.sort(cmpName);
  return { ok: true, root, videos: out };
}
function walk(dir, depth, out) {
  if (depth > 3) return;
  let ents;
  try {
    ents = fs9.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) {
    const full = path5.join(dir, e.name);
    let isDir = e.isDirectory();
    let isFile = e.isFile();
    if (e.isSymbolicLink()) {
      try {
        const s2 = fs9.statSync(full);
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

// src/lib/ytdlp.js
import fs10 from "node:fs";
import os2 from "node:os";
import path6 from "node:path";
import { spawn as spawn2 } from "node:child_process";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { Readable as Readable2 } from "node:stream";
import { pipeline as pipeline2 } from "node:stream/promises";
var HERE_DIR2 = path6.dirname(fileURLToPath2(import.meta.url));
var ROOT2 = path6.basename(HERE_DIR2) === "lib" ? path6.resolve(HERE_DIR2, "..") : HERE_DIR2;
function ensureExec2(p) {
  if (!p || process.platform === "win32") return p;
  try {
    fs10.accessSync(p, fs10.constants.X_OK);
    return p;
  } catch {
  }
  try {
    const dir = path6.join(os2.tmpdir(), "reelpost-bin");
    fs10.mkdirSync(dir, { recursive: true });
    const dest = path6.join(dir, path6.basename(p));
    const size = fs10.statSync(p).size;
    let same = false;
    try {
      same = fs10.statSync(dest).size === size;
    } catch {
    }
    if (!same) fs10.copyFileSync(p, dest);
    fs10.chmodSync(dest, 493);
    return dest;
  } catch {
    return p;
  }
}
var cachedBin = "";
function binPath() {
  if (cachedBin) return cachedBin;
  let p = "";
  const env = process.env.YTDLP_PATH;
  if (env && fs10.existsSync(env)) p = env;
  else {
    const name = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
    const inBin = path6.join(ROOT2, "bin", name);
    p = fs10.existsSync(inBin) ? inBin : path6.join(ROOT2, name);
  }
  cachedBin = ensureExec2(p);
  return cachedBin;
}
function ytdlpAvailable() {
  try {
    return fs10.statSync(binPath()).isFile();
  } catch {
    return false;
  }
}
var FORMAT = "bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720][ext=mp4]/b";
function extractUrls(link, timeoutMs = 6e4) {
  return new Promise((resolve) => {
    if (!ytdlpAvailable()) {
      resolve({ ok: false, error: "yt-dlp missing" });
      return;
    }
    const args = [
      "--no-warnings",
      "--no-playlist",
      "--no-progress",
      "--socket-timeout",
      "20",
      "--retries",
      "3",
      "-f",
      FORMAT,
      "-g",
      link
    ];
    let child;
    try {
      child = spawn2(binPath(), args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      resolve({ ok: false, error: String(e) });
      return;
    }
    let out = "";
    let err = "";
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      finish({ ok: false, error: "yt-dlp timeout" });
    }, timeoutMs);
    child.stdout.on("data", (c) => {
      out += c.toString("utf8");
    });
    child.stderr.on("data", (c) => {
      err += c.toString("utf8");
    });
    child.on("error", (e) => finish({ ok: false, error: String(e) }));
    child.on("close", (code) => {
      const urls = out.split(/\r?\n/).map((s2) => s2.trim()).filter((s2) => /^https?:\/\//i.test(s2));
      if (code === 0 && urls.length > 0) {
        finish({ ok: true, urls });
        return;
      }
      const lines = err.split(/\r?\n/).map((s2) => s2.trim()).filter(Boolean);
      const msg = (lines.length ? lines[lines.length - 1] : "").replace(/^ERROR:\s*/i, "");
      finish({ ok: false, error: msg || "yt-dlp exit " + code });
    });
  });
}
function writeCookieFile(cookieHeader, file) {
  const raw = String(cookieHeader || "").replace(/[\r\n]+/g, " ").trim();
  if (!raw) return "";
  const lines = ["# Netscape HTTP Cookie File"];
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (!name || /\s/.test(name)) continue;
    lines.push([".facebook.com", "TRUE", "/", "TRUE", "0", name, value].join("	"));
  }
  if (lines.length <= 1) return "";
  try {
    fs10.writeFileSync(file, lines.join("\n") + "\n", "utf8");
    return file;
  } catch {
    return "";
  }
}
function downloadToFile(url, outPath, { ffmpegDir = "", timeoutMs = 24e4, format = "", cookie = "" } = {}) {
  return new Promise((resolve) => {
    if (!ytdlpAvailable()) {
      resolve({ ok: false, error: "yt-dlp missing" });
      return;
    }
    const cookieFile = cookie ? writeCookieFile(cookie, outPath + ".cookies.txt") : "";
    const args = [
      "--no-warnings",
      "--no-playlist",
      "--no-progress",
      "--no-color",
      "--socket-timeout",
      "20",
      "--retries",
      "3",
      "--fragment-retries",
      "3",
      "-f",
      format || "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]/b",
      "--merge-output-format",
      "mp4",
      "--remux-video",
      "mp4",
      "-o",
      outPath
    ];
    if (ffmpegDir) args.push("--ffmpeg-location", ffmpegDir);
    if (cookieFile) args.push("--cookies", cookieFile);
    args.push(url);
    const cleanup = () => {
      try {
        if (cookieFile) fs10.rmSync(cookieFile, { force: true });
      } catch {
      }
      try {
        const dir = path6.dirname(outPath);
        const base = path6.basename(outPath);
        if (!fs10.existsSync(dir)) return;
        for (const name of fs10.readdirSync(dir)) {
          if (name === base || name.startsWith(base + ".") || name.startsWith(base + "-")) {
            try {
              fs10.rmSync(path6.join(dir, name), { force: true });
            } catch {
            }
          }
        }
      } catch {
      }
    };
    let child;
    try {
      child = spawn2(binPath(), args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    } catch (e) {
      resolve({ ok: false, error: String(e) });
      return;
    }
    let err = "";
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        if (cookieFile) fs10.rmSync(cookieFile, { force: true });
      } catch {
      }
      if (!r.ok) cleanup();
      resolve(r);
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      finish({ ok: false, error: "yt-dlp download timeout" });
    }, timeoutMs);
    child.stderr.on("data", (c) => {
      err += c.toString("utf8");
      if (err.length > 8e3) err = err.slice(-8e3);
    });
    child.on("error", (e) => finish({ ok: false, error: String(e) }));
    child.on("close", (code) => {
      if (code === 0) {
        try {
          const st = fs10.statSync(outPath);
          if (st.isFile() && st.size > 0) {
            finish({ ok: true, path: outPath, size: st.size });
            return;
          }
        } catch {
        }
        finish({ ok: false, error: "yt-dlp ne file nahi banayi" });
        return;
      }
      const lines = err.split(/\r?\n/).map((s2) => s2.trim()).filter(Boolean);
      const msg = (lines.length ? lines[lines.length - 1] : "").replace(/^ERROR:\s*/i, "");
      finish({ ok: false, error: msg || "yt-dlp exit " + code });
    });
  });
}
function listPlaylist(url, { maxItems = 5e3, timeoutMs = 12e4 } = {}) {
  return new Promise((resolve) => {
    if (!ytdlpAvailable()) {
      resolve({ ok: false, error: "yt-dlp missing", entries: [] });
      return;
    }
    const args = [
      "--flat-playlist",
      "--no-warnings",
      "--ignore-errors",
      "--skip-download",
      "--no-color",
      "--socket-timeout",
      "20",
      "--retries",
      "3",
      "--playlist-end",
      String(Math.max(1, Number(maxItems) || 5e3)),
      "--print",
      "%(playlist_title)s	%(id)s	%(title)s",
      url
    ];
    let child;
    try {
      child = spawn2(binPath(), args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      resolve({ ok: false, error: String(e), entries: [] });
      return;
    }
    let out = "";
    let err = "";
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      finish({ ok: false, error: "yt-dlp list timeout", entries: [] });
    }, timeoutMs);
    child.stdout.on("data", (c) => {
      out += c.toString("utf8");
      if (out.length > 8 * 1024 * 1024) out = out.slice(-4 * 1024 * 1024);
    });
    child.stderr.on("data", (c) => {
      err += c.toString("utf8");
      if (err.length > 6e3) err = err.slice(-6e3);
    });
    child.on("error", (e) => finish({ ok: false, error: String(e), entries: [] }));
    child.on("close", (code) => {
      let playlistTitle = "";
      const entries = [];
      const seen = /* @__PURE__ */ new Set();
      for (const rawLine of out.split(/\r?\n/)) {
        if (!rawLine) continue;
        const i1 = rawLine.indexOf("	");
        if (i1 < 0) continue;
        const i2 = rawLine.indexOf("	", i1 + 1);
        if (i2 < 0) continue;
        const pt = rawLine.slice(0, i1).trim();
        const id = rawLine.slice(i1 + 1, i2).trim();
        const title = rawLine.slice(i2 + 1).trim();
        if (!playlistTitle && pt && pt !== "NA") playlistTitle = pt;
        if (!/^[A-Za-z0-9_-]{6,}$/.test(id)) continue;
        if (seen.has(id)) continue;
        seen.add(id);
        entries.push({ id, title: title === "NA" ? "" : title });
      }
      if (code === 0 && entries.length > 0) {
        finish({ ok: true, title: playlistTitle, entries, error: null });
        return;
      }
      if (entries.length > 0) {
        finish({ ok: true, title: playlistTitle, entries, error: null, partial: true });
        return;
      }
      const lines = err.split(/\r?\n/).map((s2) => s2.trim()).filter(Boolean);
      const msg = (lines.length ? lines[lines.length - 1] : "").replace(/^ERROR:\s*/i, "");
      finish({ ok: false, title: playlistTitle, entries: [], error: msg || "yt-dlp exit " + code });
    });
  });
}
var EXT_YT_API = "https://ytdl.fahrigunadi.dev";
var EXT_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
function parseHeight(f) {
  const m = /(\d{3,4})\s*p/i.exec(String(f && f.resolution || ""));
  return m ? parseInt(m[1], 10) : 0;
}
function pickExternalFormat(info) {
  const formats = Array.isArray(info && info.formats) ? info.formats : [];
  const videos = formats.filter((f) => f && !f.is_audio_only && f.download_url);
  if (!videos.length) return null;
  const scored = videos.map((f) => ({ f, h: parseHeight(f), size: Number(f.filesize) || 0 }));
  scored.sort((a, b) => b.h - a.h);
  const hOk = scored.filter((x) => !x.h || x.h <= 720);
  const sizeOk = hOk.filter((x) => !x.size || x.size <= 30 * 1024 * 1024);
  if (sizeOk.length) return sizeOk[0].f;
  if (hOk.length) return hOk[hOk.length - 1].f;
  return scored[scored.length - 1].f;
}
function runFfmpeg(bin, args, timeoutMs) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn2(bin, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    } catch (e) {
      resolve({ ok: false, error: String(e) });
      return;
    }
    let err = "";
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      finish({ ok: false, error: "ffmpeg timeout" });
    }, timeoutMs);
    child.stderr.on("data", (c) => {
      err += c.toString("utf8");
      if (err.length > 4e3) err = err.slice(-4e3);
    });
    child.on("error", (e) => finish({ ok: false, error: String(e) }));
    child.on("close", (code) => {
      if (code === 0) finish({ ok: true });
      else {
        const line = err.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).pop() || "";
        finish({ ok: false, error: line || "ffmpeg exit " + code });
      }
    });
  });
}
async function downloadYoutubeExternal(url, outPath, { ffmpegDir = "", timeoutMs = 18e4, maxBytes = 300 * 1024 * 1024 } = {}) {
  const rawPath = outPath + ".external.src";
  const cleanupRaw = () => {
    try {
      fs10.rmSync(rawPath, { force: true });
    } catch {
    }
    try {
      fs10.rmSync(rawPath + ".part", { force: true });
    } catch {
    }
  };
  try {
    const infoUrl = EXT_YT_API + "/api/info?url=" + encodeURIComponent(url);
    const ir = await fetch(infoUrl, {
      headers: { "User-Agent": EXT_UA, Accept: "application/json" },
      signal: AbortSignal.timeout(3e4)
    });
    if (!ir.ok) throw new Error("external info HTTP " + ir.status);
    const info = await ir.json().catch(() => null);
    if (!info || !Array.isArray(info.formats)) {
      throw new Error("external info invalid: " + String(info && (info.error || info.message) || "").slice(0, 160));
    }
    const fmt = pickExternalFormat(info);
    if (!fmt) throw new Error("external format not found");
    let dl = String(fmt.download_url || "");
    const dlUrl = dl.startsWith("http") ? dl : EXT_YT_API + (dl.startsWith("/") ? dl : "/" + dl);
    const dr = await fetch(dlUrl, {
      headers: { "User-Agent": EXT_UA },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!dr.ok || !dr.body) throw new Error("external download HTTP " + dr.status);
    const tmp = rawPath + ".part";
    await pipeline2(Readable2.fromWeb(dr.body), fs10.createWriteStream(tmp));
    let st;
    try {
      st = fs10.statSync(tmp);
    } catch {
    }
    if (!st || !st.isFile() || st.size <= 0) throw new Error("external download empty");
    if (st.size > maxBytes) throw new Error("external download too big (" + st.size + ")");
    fs10.renameSync(tmp, rawPath);
    let ffmpeg = "ffmpeg";
    if (ffmpegDir) {
      const candidate = path6.join(ffmpegDir, process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
      try {
        fs10.accessSync(candidate, fs10.constants.X_OK);
        ffmpeg = candidate;
      } catch {
      }
    }
    const argsFast = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      rawPath,
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      outPath
    ];
    let fr = await runFfmpeg(ffmpeg, argsFast, Math.min(12e4, timeoutMs));
    if (!fr.ok) {
      const argsSafe = [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        rawPath,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        outPath
      ];
      fr = await runFfmpeg(ffmpeg, argsSafe, Math.min(24e4, timeoutMs));
    }
    if (!fr.ok) throw new Error("ffmpeg remux fail: " + fr.error);
    let outSt;
    try {
      outSt = fs10.statSync(outPath);
    } catch {
    }
    if (!outSt || !outSt.isFile() || outSt.size <= 0) throw new Error("ffmpeg output missing");
    cleanupRaw();
    return { ok: true, path: outPath, size: outSt.size };
  } catch (e) {
    cleanupRaw();
    try {
      fs10.rmSync(outPath, { force: true });
    } catch {
    }
    return { ok: false, error: e && e.message ? e.message : String(e) };
  }
}

// src/lib/urlsource.js
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var FB_PAGE_HEADERS = {
  "User-Agent": UA,
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-Dest": "document",
  "Upgrade-Insecure-Requests": "1"
};
var FB_PAGINATION_DOC_ID_FALLBACK = "29643863005208862";
var FB_GRAPH_VERSION = "v27.0";
var cachedFbPaginationDocId = "";
function cleanInput(raw) {
  let s2 = raw == null ? "" : String(raw).trim();
  if (!s2) return "";
  if (s2.startsWith("@")) s2 = "https://www.youtube.com/" + s2;
  if (!/^https?:\/\//i.test(s2)) s2 = "https://" + s2;
  return s2;
}
function cleanTitleText(s2) {
  let t = s2 == null ? "" : String(s2);
  t = t.replace(/\s+/g, " ").trim();
  if (!t) return "";
  return t.length > 500 ? t.slice(0, 500).trim() : t;
}
function decodeHtml(s2) {
  return String(s2 || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x([0-9a-f]+);/gi, (_, h) => {
    try {
      return String.fromCodePoint(parseInt(h, 16));
    } catch {
      return "";
    }
  }).replace(/&#(\d+);/g, (_, n) => {
    try {
      return String.fromCodePoint(parseInt(n, 10));
    } catch {
      return "";
    }
  });
}
function normalizeSource(input) {
  const s2 = cleanInput(input);
  if (!s2) return { ok: false, error: "Pehle URL daalo" };
  let u;
  try {
    u = new URL(s2);
  } catch {
    return { ok: false, error: "URL sahi format me nahi hai" };
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "").replace(/^web\./, "");
  let parts = u.pathname.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  if (host === "youtube.com" || host === "music.youtube.com" || host === "m.youtube.com") {
    if (!parts.length) return { ok: false, error: "YouTube channel ka link daalo (e.g. youtube.com/@channel)" };
    const first = parts[0];
    if (first === "watch" || first === "playlist" || first === "embed" || first === "live" || first === "results") {
      return { ok: false, error: "YouTube channel ka link daalo (video/playlist link nahi)" };
    }
    if (first === "channel" || first === "c" || first === "user") {
      if (parts.length < 2) return { ok: false, error: "YouTube channel link adhura hai" };
      let baseParts = [first, parts[1]];
      let tab = "";
      if (parts[2] && ["videos", "shorts", "streams", "live", "featured", "playlists", "community"].includes(parts[2].toLowerCase())) {
        tab = parts[2].toLowerCase();
      } else if (parts.length > 2) {
        return { ok: false, error: "Ye YouTube channel link samajh nahi aaya" };
      }
      const base = "https://www.youtube.com/" + baseParts.join("/");
      const tabs = tab === "shorts" ? ["shorts"] : tab === "streams" || tab === "live" ? ["streams"] : ["videos", "shorts"];
      return {
        ok: true,
        kind: "youtube",
        sourceUrl: base,
        videoUrlBase: base,
        tabs,
        labelKind: "YouTube"
      };
    }
    if (first.startsWith("@")) {
      let tab = "";
      if (parts[1] && ["videos", "shorts", "streams", "live", "featured", "playlists", "community"].includes(parts[1].toLowerCase())) {
        tab = parts[1].toLowerCase();
      } else if (parts.length > 1) {
        return { ok: false, error: "YouTube channel link samajh nahi aaya" };
      }
      const base = "https://www.youtube.com/" + first;
      const tabs = tab === "shorts" ? ["shorts"] : tab === "streams" || tab === "live" ? ["streams"] : ["videos", "shorts"];
      return {
        ok: true,
        kind: "youtube",
        sourceUrl: base,
        videoUrlBase: base,
        tabs,
        labelKind: "YouTube"
      };
    }
    return { ok: false, error: "YouTube channel link daalo (e.g. youtube.com/@channel ya /channel/UC...)" };
  }
  if (host === "youtu.be") {
    return { ok: false, error: "YouTube channel ka link daalo (video link nahi)" };
  }
  if (host === "facebook.com" || host === "fb.com" || host === "m.facebook.com" || host === "mbasic.facebook.com") {
    if (!parts.length) return { ok: false, error: "Facebook page ya profile ka link daalo" };
    const p0 = parts[0].toLowerCase();
    if (p0 === "profile.php") {
      const id = u.searchParams.get("id") || "";
      if (!/^\d+$/.test(id)) return { ok: false, error: "Facebook profile link me id nahi mili" };
      const base2 = "https://www.facebook.com/profile.php?id=" + id;
      return {
        ok: true,
        kind: "facebook",
        sourceUrl: base2,
        videosUrl: base2 + "&sk=videos&locale=en_US",
        labelKind: "Facebook"
      };
    }
    if (p0 === "people") {
      if (parts.length < 3 || !/^\d+$/.test(parts[2])) {
        return { ok: false, error: "Facebook profile link sahi nahi hai" };
      }
      const base2 = "https://www.facebook.com/people/" + encodeURIComponent(parts[1]) + "/" + parts[2];
      return {
        ok: true,
        kind: "facebook",
        sourceUrl: base2,
        videosUrl: base2 + "/videos?locale=en_US",
        labelKind: "Facebook"
      };
    }
    const RESERVED = /* @__PURE__ */ new Set([
      "watch",
      "reel",
      "reels",
      "videos",
      "video",
      "story",
      "stories",
      "groups",
      "events",
      "marketplace",
      "gaming",
      "login",
      "login.php",
      "reg",
      "signup",
      "share",
      "sharer",
      "dialog",
      "plugins",
      "hashtag",
      "search",
      "pages",
      "ads",
      "business",
      "help",
      "settings",
      "messages",
      "notifications",
      "bookmarks",
      "friends",
      "memories",
      "saved"
    ]);
    if (RESERVED.has(p0)) {
      if (p0 === "watch" && u.searchParams.get("v")) {
        return { ok: false, error: "Facebook page ya profile ka link daalo (single video link nahi)" };
      }
      return { ok: false, error: "Facebook page ya profile ka link daalo (e.g. facebook.com/pagename)" };
    }
    if (parts.length > 1) {
      const sub = parts[1].toLowerCase();
      if (!["videos", "reels", "about", "photos", "posts", "mentions", "followers", "following", "reviews"].includes(sub)) {
        return { ok: false, error: "Facebook page ya profile ka link samajh nahi aaya" };
      }
    }
    const username = parts[0];
    if (!/^[A-Za-z0-9._-]+$/.test(username)) {
      return { ok: false, error: "Facebook page ya profile ka link sahi nahi hai" };
    }
    const base = "https://www.facebook.com/" + username;
    return {
      ok: true,
      kind: "facebook",
      sourceUrl: base,
      videosUrl: base + "/videos?locale=en_US",
      labelKind: "Facebook"
    };
  }
  return { ok: false, error: "Sirf YouTube channel, Facebook page ya Facebook profile ka link chalega" };
}
function ytChannelTitle(rawTitle) {
  let t = cleanTitleText(rawTitle);
  t = t.replace(/\s*-\s*(Videos|Shorts|Live|Streams|Playlists|Featured)\s*$/i, "").trim();
  if (!t || /^YouTube$/i.test(t)) return "";
  return t;
}
async function scanYoutube(norm, opts = {}) {
  const maxItems = Math.max(1, Number(opts.maxItems) || Number(process.env.URL_MAX_VIDEOS) || 3e3);
  const tabTimeout = Math.max(1e4, Number(opts.tabTimeoutMs) || 11e4);
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  let title = "";
  let truncated = false;
  const failErrors = [];
  for (const tab of norm.tabs) {
    const url = tab === "videos" ? norm.sourceUrl + "/videos" : norm.sourceUrl + "/" + tab;
    const r = await listPlaylist(url, { maxItems, timeoutMs: tabTimeout });
    if (!title && r.ok) title = ytChannelTitle(r.title);
    if (!r.ok || !r.entries || !r.entries.length) {
      if (r.error && !/does not have a|no videos|404|not found/i.test(r.error)) failErrors.push(r.error);
      continue;
    }
    if (r.entries.length >= maxItems) truncated = true;
    const oldestFirst = r.entries.slice().reverse();
    for (const e of oldestFirst) {
      const id = String(e.id || "").trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      entries.push({
        urlKind: "youtube",
        urlId: id,
        uri: "https://www.youtube.com/watch?v=" + encodeURIComponent(id),
        name: cleanTitleText(e.title) || "YouTube video " + id,
        publishedAt: 0
      });
    }
    L.i(`URL source YT: ${tab} -> ${r.entries.length} videos`);
  }
  if (!entries.length) {
    const msg = failErrors.length ? failErrors[0] : "Channel me koi public video nahi mili";
    return { ok: false, error: "YouTube scan fail: " + msg };
  }
  const label = title ? `YouTube: ${title}` : "YouTube channel";
  return {
    ok: true,
    kind: "youtube",
    sourceUrl: norm.sourceUrl,
    label,
    title,
    videos: entries,
    truncated
  };
}
function parseBalancedJsonAt(text, start) {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return { raw: text.slice(start, i + 1), end: i + 1 };
    }
  }
  return null;
}
function extractFbTokens(html) {
  const pick2 = (re) => {
    const m = re.exec(html);
    return m ? String(m[1] || "") : "";
  };
  return {
    lsd: pick2(/\["LSD",\[\],\{"token":"([^"]+)"\}/),
    rev: pick2(/"__spin_r":(\d+)/) || pick2(/"server_revision":(\d+)/),
    spinB: pick2(/"__spin_b":"([^"]+)"/),
    spinT: pick2(/"__spin_t":(\d+)/),
    haste: pick2(/"haste_session":"([^"]+)"/),
    hsi: pick2(/"hsi":"([^"]+)"/),
    dtsg: pick2(/"DTSGInitialData",\[\],\{"token":"([^"]+)"\}/),
    userId: pick2(/"USER_ID":"(\d+)"/)
  };
}
function parsePreloaderDescriptor(html, start) {
  const sliceHead = html.slice(start, start + 1200);
  const idM = /^"preloaderID":"adp_([^"]+)"/.exec(sliceHead);
  if (!idM) return null;
  const rawId = idM[1];
  const opName = rawId.replace(/RelayPreloader.*$/i, "").replace(/RelayPreloader$/i, "");
  const qM = /"queryID":"(\d+)"/.exec(sliceHead);
  if (!qM) return null;
  const vIdx = html.indexOf('"variables":', start);
  if (vIdx < 0 || vIdx - start > 8e3) return { opName, queryId: qM[1], vars: null };
  const brace = html.indexOf("{", vIdx);
  if (brace < 0 || brace - vIdx > 80) return { opName, queryId: qM[1], vars: null };
  const bal = parseBalancedJsonAt(html, brace);
  if (!bal) return { opName, queryId: qM[1], vars: null };
  let vars = null;
  try {
    vars = JSON.parse(bal.raw);
  } catch {
  }
  return { opName, queryId: qM[1], vars };
}
function parseRootPreloader(html) {
  const tokens = extractFbTokens(html);
  const descriptors = [];
  let from = 0;
  while (descriptors.length < 30) {
    const i = html.indexOf('"preloaderID":"adp_', from);
    if (i < 0) break;
    from = i + 20;
    const d = parsePreloaderDescriptor(html, i);
    if (d && d.queryId) descriptors.push(d);
  }
  const hasPageVar = (d) => !!d.vars && (d.vars.pageID != null || d.vars.page_id != null || d.vars.id != null || d.vars.profile_id != null);
  const good = descriptors.filter((d) => d.vars);
  let chosen = good.find((d) => /CometProfilePlusVideosRootQuery/i.test(d.opName)) || good.find((d) => /VideosRootQuery|Profile.*Videos|VideosTab|AllVideos/i.test(d.opName) && hasPageVar(d)) || good.find((d) => hasPageVar(d) && !/LogIn|Login|Header/i.test(d.opName)) || good[0] || null;
  return {
    ...tokens,
    queryId: chosen ? chosen.queryId : "",
    queryName: chosen ? chosen.opName : "",
    vars: chosen ? chosen.vars : null
  };
}
function parseJsonObjects(text) {
  const out = [];
  let i = 0;
  const len = text.length;
  while (i < len) {
    while (i < len && /\s/.test(text[i])) i++;
    if (i >= len) break;
    if (text.startsWith("for (;;);", i)) {
      i += 9;
      continue;
    }
    if (text[i] !== "{") {
      const j = text.indexOf("{", i);
      if (j < 0) break;
      i = j;
    }
    const bal = parseBalancedJsonAt(text, i);
    if (!bal) break;
    try {
      out.push(JSON.parse(bal.raw));
    } catch {
    }
    i = bal.end;
  }
  return out;
}
function findKeyDeep(root, key) {
  const stack = [root];
  while (stack.length) {
    const o = stack.pop();
    if (!o || typeof o !== "object") continue;
    if (!Array.isArray(o) && Object.prototype.hasOwnProperty.call(o, key)) return o[key];
    if (Array.isArray(o)) {
      for (let i = o.length - 1; i >= 0; i--) stack.push(o[i]);
    } else {
      const vals = Object.values(o);
      for (let i = vals.length - 1; i >= 0; i--) stack.push(vals[i]);
    }
  }
  return null;
}
function normalizeCookieHeader(raw) {
  let s2 = String(raw == null ? "" : raw).trim();
  if (!s2) return "";
  s2 = s2.replace(/^cookie\s*:\s*/i, "").replace(/[\r\n]+/g, "; ");
  const parts = [];
  for (const part of s2.split(";")) {
    const x = part.trim();
    if (!x) continue;
    const eq = x.indexOf("=");
    if (eq <= 0) continue;
    parts.push(x);
  }
  return parts.join("; ");
}
function parseCookiePairs(header) {
  const out = [];
  for (const part of String(header || "").split(";")) {
    const x = part.trim();
    const eq = x.indexOf("=");
    if (eq <= 0) continue;
    out.push({ name: x.slice(0, eq).trim(), pair: x });
  }
  return out;
}
function mergeCookiePairs(setCookies, userCookieHeader) {
  const map = /* @__PURE__ */ new Map();
  for (const line of setCookies || []) {
    const kv = String(line).split(";")[0].trim();
    const eq = kv.indexOf("=");
    if (eq > 0) map.set(kv.slice(0, eq).trim(), kv);
  }
  for (const p of parseCookiePairs(userCookieHeader)) map.set(p.name, p.pair);
  return Array.from(map.values());
}
function cookieValue(cookieHeader, name) {
  for (const p of parseCookiePairs(cookieHeader)) {
    if (p.name === name) {
      const i = p.pair.indexOf("=");
      return p.pair.slice(i + 1);
    }
  }
  return "";
}
function fbTitleOf(video, node) {
  const cands = [
    video && video.savable_title && video.savable_title.text,
    video && video.video_title && video.video_title.text,
    video && typeof video.title === "string" ? video.title : video && video.title && video.title.text,
    video && video.creation_story && video.creation_story.message && video.creation_story.message.text,
    node && node.savable_title && node.savable_title.text,
    node && node.video_title && node.video_title.text,
    node && typeof node.title === "string" ? node.title : node && node.title && node.title.text,
    node && node.creation_story && node.creation_story.message && node.creation_story.message.text
  ];
  for (const c of cands) {
    const t = cleanTitleText(c);
    if (t) return t;
  }
  return "";
}
function addFbVideoNode(node, collector, seen) {
  if (!node || typeof node !== "object" || Array.isArray(node)) return;
  const renderer = node.channel_tab_thumbnail_renderer || null;
  const overlayVideo = node.video_thumbnail_overlays_renderer && node.video_thumbnail_overlays_renderer.video;
  const nestedVideo = renderer && renderer.video ? renderer.video : null;
  const directLooks = !!(node.canonical_uri_with_fallback || node.savable_title || node.publish_time || node.playable_url || node.channel_tab_thumbnail_renderer || overlayVideo);
  if (!nestedVideo && !directLooks) return;
  const video = nestedVideo || node;
  const vid = String(video && video.id || node.id || overlayVideo && overlayVideo.id || "").trim();
  if (!/^\d+$/.test(vid)) return;
  const title = fbTitleOf(video, node);
  const pub = Number(video && video.publish_time || node.publish_time || 0) || 0;
  if (seen.has(vid)) {
    if (title && !/^Facebook video /.test(seen.get(vid).name || "")) {
      const prev = seen.get(vid);
      if (!prev.name || /^Facebook video /.test(prev.name)) prev.name = title;
    }
    return;
  }
  const entry = {
    urlKind: "facebook",
    urlId: vid,
    uri: "https://www.facebook.com/watch/?v=" + vid,
    name: title || "Facebook video " + vid,
    publishedAt: pub ? pub * 1e3 : 0,
    _idx: collector.length
  };
  seen.set(vid, entry);
  collector.push(entry);
}
function collectFbVideosFromAllVideos(allVideos, collector, seenMap) {
  if (!allVideos || !Array.isArray(allVideos.edges)) return;
  for (const edge of allVideos.edges) {
    const node = edge && edge.node ? edge.node : null;
    if (node) addFbVideoNode(node, collector, seenMap);
  }
}
function walkFbVideoNodes(obj, collector, seenMap, depth = 0, budget = { n: 0 }) {
  if (!obj || typeof obj !== "object" || depth > 22 || budget.n > 25e3) return;
  budget.n++;
  if (Array.isArray(obj)) {
    for (const x of obj) walkFbVideoNodes(x, collector, seenMap, depth + 1, budget);
    return;
  }
  if (obj.channel_tab_thumbnail_renderer || obj.canonical_uri_with_fallback || obj.video_thumbnail_overlays_renderer) {
    addFbVideoNode(obj, collector, seenMap);
  }
  for (const k of Object.keys(obj)) {
    if (k.startsWith("__module_")) continue;
    const v = obj[k];
    if (v && typeof v === "object") walkFbVideoNodes(v, collector, seenMap, depth + 1, budget);
  }
}
function extractFbPageData(html, norm) {
  const titleM = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  const title = cleanTitleText(decodeHtml(titleM ? titleM[1] : ""));
  const root = parseRootPreloader(html);
  let pageId = root.vars && root.vars.pageID != null ? String(root.vars.pageID) : root.vars && root.vars.page_id != null ? String(root.vars.page_id) : root.vars && root.vars.id != null ? String(root.vars.id) : root.vars && root.vars.profile_id != null ? String(root.vars.profile_id) : "";
  if (!pageId) {
    const m = /"profile_id":"(\d+)"/.exec(html) || /"delegate_page_id":"(\d+)"/.exec(html) || /"pageID":"(\d+)"/.exec(html);
    if (m) pageId = m[1];
  }
  if (!pageId && norm && norm.videosUrl) {
    try {
      const q = new URL(norm.videosUrl).searchParams.get("id");
      if (q && /^\d+$/.test(q)) pageId = q;
    } catch {
    }
  }
  return { title, ...root, pageId };
}
async function discoverFbPaginationDocId(html) {
  try {
    const urls = [];
    const re = /<script[^>]+src="([^"]+\.js[^"]*)"/g;
    let m;
    while (m = re.exec(html)) {
      const u = decodeHtml(m[1]);
      if (/^https:\/\/static\.xx\.fbcdn\.net\//.test(u)) urls.push(u);
    }
    if (!urls.length) return "";
    const chunks = await Promise.all(urls.slice(0, 25).map(async (u) => {
      try {
        const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(2e4) });
        if (!r.ok) return "";
        return await r.text();
      } catch {
        return "";
      }
    }));
    for (const txt of chunks) {
      if (!txt || !txt.includes("PagesCometChannelTabAllVideosCardImplPaginationQuery_facebookRelayOperation")) continue;
      const mm = /PagesCometChannelTabAllVideosCardImplPaginationQuery_facebookRelayOperation"[\s\S]{0,240}?"(\d{10,})"/.exec(txt);
      if (mm) return mm[1];
    }
  } catch (e) {
    L.w("FB doc id discovery fail: " + (e && e.message ? e.message : e));
  }
  return "";
}
function fbCookiesFromResponse(res) {
  const out = [];
  try {
    if (typeof res.headers.getSetCookie === "function") {
      for (const line of res.headers.getSetCookie()) {
        const kv = String(line).split(";")[0].trim();
        if (kv) out.push(kv);
      }
    } else {
      const raw = res.headers.get("set-cookie") || "";
      for (const line of raw.split(/,(?=[^;,]+=)/)) {
        const kv = line.split(";")[0].trim();
        if (kv) out.push(kv);
      }
    }
  } catch {
  }
  return out;
}
async function fbGraphQL({ tokens, cookies, referer, docId, friendlyName, variables, timeoutMs = 3e4 }) {
  const t = tokens || {};
  const lsd = t.lsd || "";
  const jazoest = "2" + Array.from(lsd).reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const params = new URLSearchParams();
  params.set("av", t.userId || "0");
  params.set("__user", t.userId || "0");
  params.set("__a", "1");
  params.set("__req", "1");
  if (t.haste) params.set("__hs", t.haste);
  params.set("dpr", "1");
  params.set("__ccg", "EXCELLENT");
  if (t.rev) params.set("__rev", t.rev);
  if (t.hsi) params.set("__hsi", t.hsi);
  params.set("__comet_req", "15");
  params.set("lsd", lsd);
  params.set("jazoest", jazoest);
  if (t.rev) params.set("__spin_r", t.rev);
  if (t.spinB) params.set("__spin_b", t.spinB);
  if (t.spinT) params.set("__spin_t", t.spinT);
  if (t.dtsg) params.set("fb_dtsg", t.dtsg);
  params.set("fb_api_caller_class", "RelayModern");
  params.set("fb_api_req_friendly_name", friendlyName);
  params.set("variables", JSON.stringify(variables));
  params.set("server_timestamps", "true");
  params.set("doc_id", docId);
  const headers = {
    "User-Agent": UA,
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    "Content-Type": "application/x-www-form-urlencoded",
    "Origin": "https://www.facebook.com",
    "Referer": referer,
    "X-FB-LSD": lsd,
    "X-ASBD-ID": "359341",
    "X-FB-Friendly-Name": friendlyName,
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
    "Priority": "u=1, i"
  };
  const cookieHeader = (cookies || []).join("; ");
  if (cookieHeader) headers.Cookie = cookieHeader;
  const res = await fetch("https://www.facebook.com/api/graphql/", {
    method: "POST",
    headers,
    body: params,
    signal: AbortSignal.timeout(timeoutMs)
  });
  const text = await res.text();
  const objects = parseJsonObjects(text);
  let error = "";
  if (objects.length) {
    for (const o of objects) {
      if (o && o.error) {
        error = o.errorSummary || o.errorDescription || "GraphQL error " + o.error;
        break;
      }
      if (o && Array.isArray(o.errors) && o.errors.length) {
        const e0 = o.errors[0] || {};
        error = (e0.message || "GraphQL error") + (e0.code != null ? ` [code ${e0.code}]` : "");
        break;
      }
    }
  } else if (text.trim()) {
    error = text.slice(0, 200);
  }
  return { objects, error, raw: text };
}
async function fetchFbVideosPage(norm, userCookieHeader) {
  const urls = [norm.videosUrl];
  if (norm.kind === "facebook" && norm.videosUrl) {
    urls.push(norm.videosUrl.replace(/[?&]locale=en_US/g, ""));
    urls.push(norm.videosUrl.replace("://www.facebook.com/", "://web.facebook.com/"));
  }
  const unique = Array.from(new Set(urls));
  async function attempt(cookieHeader) {
    let lastErr = "";
    for (const url of unique) {
      try {
        const headers = { ...FB_PAGE_HEADERS };
        if (cookieHeader) headers.Cookie = cookieHeader;
        const res = await fetch(url, {
          headers,
          redirect: "follow",
          signal: AbortSignal.timeout(3e4)
        });
        const html = await res.text();
        const info = extractFbPageData(html, norm);
        const setCookies = fbCookiesFromResponse(res);
        if (!res.ok || !info.lsd || !info.queryId || !info.vars || !info.pageId) {
          lastErr = !res.ok ? `Facebook HTTP ${res.status}` : "Page ka public videos data nahi mila";
          L.w(`FB page fetch unusable (${res.status}${cookieHeader ? ", cookie" : ""}): ${url}`);
          continue;
        }
        return {
          ok: true,
          html,
          referer: res.url || url,
          setCookies,
          ...info
        };
      } catch (e) {
        lastErr = e && e.message ? e.message : String(e);
      }
    }
    return { ok: false, error: lastErr || "Facebook page fetch fail" };
  }
  if (userCookieHeader) {
    const withCookie = await attempt(userCookieHeader);
    if (withCookie.ok) return { ...withCookie, usedCookie: true };
    L.w("FB page fetch with cookie fail, anonymous fallback: " + withCookie.error);
  }
  const anon = await attempt("");
  if (anon.ok) return { ...anon, usedCookie: false };
  return anon;
}
function parseFbGraphTime(v) {
  const t = Date.parse(String(v || ""));
  return Number.isFinite(t) && t > 0 ? t : 0;
}
function addFbGraphVideo(node, collector, seenMap) {
  if (!node || typeof node !== "object") return;
  const vid = String(node.id || "").trim();
  if (!/^\d+$/.test(vid)) return;
  const title = cleanTitleText(node.title || node.description || "");
  const pa = parseFbGraphTime(node.created_time);
  const permalink = typeof node.permalink_url === "string" && /^https?:\/\//i.test(node.permalink_url) ? node.permalink_url : "";
  if (seenMap.has(vid)) {
    const prev = seenMap.get(vid);
    if (title && (!prev.name || /^Facebook video /.test(prev.name))) prev.name = title;
    if (pa && !prev.publishedAt) prev.publishedAt = pa;
    if (permalink && !prev.uri) prev.uri = permalink;
    return;
  }
  const entry = {
    urlKind: "facebook",
    urlId: vid,
    uri: permalink || "https://www.facebook.com/watch/?v=" + vid,
    name: title || "Facebook video " + vid,
    publishedAt: pa,
    _idx: collector.length
  };
  seenMap.set(vid, entry);
  collector.push(entry);
}
async function fetchFbGraphEdge(pageId, token, edge, fieldSets, collector, seenMap) {
  let lastErr = "";
  for (const fields of fieldSets) {
    let url = "https://graph.facebook.com/" + FB_GRAPH_VERSION + "/" + encodeURIComponent(pageId) + "/" + edge + "?fields=" + encodeURIComponent(fields) + "&limit=100&access_token=" + encodeURIComponent(token);
    let pages = 0;
    let found = 0;
    let ok = true;
    let failed = "";
    let complete = false;
    while (url && pages < 80) {
      pages++;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(3e4) });
        const text = await res.text();
        let o = null;
        try {
          o = JSON.parse(text);
        } catch {
        }
        if (!res.ok || !o || o.error) {
          ok = false;
          failed = o && o.error && (o.error.message || o.error.type) || "Graph HTTP " + res.status;
          break;
        }
        const arr = Array.isArray(o.data) ? o.data : [];
        for (const item of arr) addFbGraphVideo(item, collector, seenMap);
        found += arr.length;
        url = o.paging && o.paging.next ? String(o.paging.next) : "";
        if (url && !/^https:\/\/graph\.facebook\.com\//i.test(url)) url = "";
        if (!url) complete = true;
      } catch (e) {
        ok = false;
        failed = e && e.message ? e.message : String(e);
        break;
      }
    }
    if (ok) return { ok: true, edge, fields, count: found, pages, complete };
    lastErr = failed || "Graph API error";
    if (!/nonexisting field|unknown field|valid field|invalid parameter|cannot be empty/i.test(lastErr)) break;
  }
  return { ok: false, edge, count: 0, error: lastErr };
}
async function fetchFbGraphVideos(pageId, token, collector, seenMap) {
  if (!pageId || !token) return { ok: false, count: 0, error: "token nahi" };
  const edges = [
    ["videos", ["id,title,description,created_time,permalink_url", "id,description,created_time"]],
    ["video_reels", ["id,description,created_time,permalink_url", "id,description,created_time"]]
  ];
  const results = [];
  let anyOk = false;
  let complete = true;
  let addedBefore = collector.length;
  for (const [edge, fieldSets] of edges) {
    const r = await fetchFbGraphEdge(pageId, token, edge, fieldSets, collector, seenMap);
    results.push(r);
    if (r.ok) anyOk = true;
    else complete = false;
    if (r.error) L.w(`FB Graph API ${edge} fail: ${r.error}`);
  }
  return {
    ok: anyOk,
    count: collector.length - addedBefore,
    complete: anyOk && complete,
    results,
    error: results.map((r) => r.ok ? "" : `${r.edge}: ${r.error}`).filter(Boolean).join(" | ")
  };
}
async function scanFacebook(norm, opts = {}) {
  const maxPages = Math.max(1, Number(opts.maxPages) || Number(process.env.FB_MAX_PAGES) || 200);
  const deadline = Date.now() + Math.max(3e4, Number(opts.timeoutMs) || Number(process.env.FB_SCAN_TIMEOUT_MS) || 21e4);
  const rawCookie = opts.fbCookie != null ? opts.fbCookie : opts.cookie != null ? opts.cookie : process.env.FB_COOKIE;
  const userCookie = normalizeCookieHeader(rawCookie);
  const page = await fetchFbVideosPage(norm, userCookie);
  if (!page.ok) {
    if (userCookie) {
      return { ok: false, error: "Facebook page fetch fail (cookie check karo): " + page.error };
    }
    return { ok: false, error: page.error };
  }
  const combinedCookies = mergeCookiePairs(page.setCookies, userCookie);
  const tokens = {
    ...page,
    lsd: page.lsd || (userCookie ? cookieValue(userCookie, "lsd") : ""),
    userId: page && page.userId || (userCookie ? cookieValue(userCookie, "c_user") : "") || ""
  };
  if (!tokens.lsd) return { ok: false, error: "Facebook page token nahi mila, dobara try karo" };
  const collected = [];
  const seen = /* @__PURE__ */ new Map();
  let truncated = false;
  let referer = page.referer;
  const rootName = page.queryName || "CometProfilePlusVideosRootQuery";
  const ownPageToken = opts.fbToken && opts.fbPageId && String(opts.fbPageId) === String(page.pageId) ? String(opts.fbToken) : "";
  const rootRes = await fbGraphQL({
    tokens,
    cookies: combinedCookies,
    referer,
    docId: page.queryId,
    friendlyName: rootName,
    variables: page.vars,
    timeoutMs: 3e4
  });
  let rootError = "";
  let allVideos = null;
  let pageInfo = {};
  let cursor = "";
  let hasNext = false;
  if (rootRes.error) {
    rootError = rootRes.error;
    L.w("FB root query error: " + rootError);
  } else {
    walkFbVideoNodes(rootRes.objects, collected, seen);
    allVideos = findKeyDeep(rootRes.objects.length === 1 ? rootRes.objects[0] : rootRes.objects, "all_videos") || findKeyDeep(rootRes.objects, "all_videos");
    if (allVideos) collectFbVideosFromAllVideos(allVideos, collected, seen);
    pageInfo = allVideos && allVideos.page_info || {};
    cursor = pageInfo.end_cursor || "";
    hasNext = !!pageInfo.has_next_page;
    L.i(`FB root: unique=${collected.length} allVideos=${allVideos && allVideos.edges ? allVideos.edges.length : 0} hasNext=${hasNext} cursorLen=${String(cursor).length} pageId=${page.pageId} qid=${page.queryId} op=${rootName} cookie=${userCookie ? "yes" : "no"}`);
  }
  if (!allVideos && !collected.length && !ownPageToken) {
    return { ok: false, error: rootError ? "Facebook scan fail: " + rootError : "Facebook page/profile ka videos data nahi mila (public videos check karo)" };
  }
  let docId = cachedFbPaginationDocId || FB_PAGINATION_DOC_ID_FALLBACK;
  let pages = 0;
  let discoveryDone = false;
  let lastError = "";
  let refused = false;
  const seenCursors = new Set(cursor ? [cursor] : []);
  while (hasNext && cursor && pages < maxPages && Date.now() < deadline) {
    pages++;
    const vars = {
      alwaysIncludeAudioRooms: true,
      count: 9,
      cursor,
      id: String(page.pageId),
      pageID: String(page.pageId),
      scale: 4,
      showReactions: true,
      useDefaultActor: false
    };
    let res = await fbGraphQL({
      tokens,
      cookies: combinedCookies,
      referer,
      docId,
      friendlyName: "PagesCometChannelTabAllVideosCardImplPaginationQuery",
      variables: vars,
      timeoutMs: 3e4
    });
    if (res.error && !discoveryDone) {
      discoveryDone = true;
      const freshDoc = await discoverFbPaginationDocId(page.html);
      if (freshDoc && freshDoc !== docId) {
        docId = freshDoc;
        cachedFbPaginationDocId = freshDoc;
        res = await fbGraphQL({
          tokens,
          cookies: combinedCookies,
          referer,
          docId,
          friendlyName: "PagesCometChannelTabAllVideosCardImplPaginationQuery",
          variables: vars,
          timeoutMs: 3e4
        });
      }
    }
    if (res.error) {
      lastError = res.error;
      L.w(`FB pagination error (doc ${docId}, cookie=${userCookie ? "yes" : "no"}): ${res.error} | raw=${String(res.raw || "").slice(0, 240).replace(/\s+/g, " ")}`);
      if (/1675004|rate limit|allowlist/i.test(res.error)) {
        refused = true;
        break;
      }
      if (/couldn't be processed|try again|temporar/i.test(res.error)) {
        await new Promise((r) => setTimeout(r, 1200));
        res = await fbGraphQL({
          tokens,
          cookies: combinedCookies,
          referer,
          docId,
          friendlyName: "PagesCometChannelTabAllVideosCardImplPaginationQuery",
          variables: vars,
          timeoutMs: 3e4
        });
        if (res.error) lastError = res.error;
      }
      if (res.error) break;
    }
    let pageObj = null;
    for (const o of res.objects) {
      const data = findKeyDeep(o, "data");
      const node = data && findKeyDeep(data, "node");
      const av = node && findKeyDeep(node, "all_videos");
      if (av) {
        pageObj = av;
        break;
      }
    }
    if (!pageObj) {
      for (const o of res.objects) {
        const av = findKeyDeep(o, "all_videos");
        if (av) {
          pageObj = av;
          break;
        }
      }
    }
    if (!pageObj) {
      walkFbVideoNodes(res.objects, collected, seen);
      lastError = lastError || "Facebook response me videos nahi mile";
      L.w(`FB pagination no all_videos (doc ${docId}) | raw=${String(res.raw || "").slice(0, 240).replace(/\s+/g, " ")}`);
      break;
    }
    collectFbVideosFromAllVideos(pageObj, collected, seen);
    pageInfo = pageObj.page_info || {};
    const nextCursor = pageInfo.end_cursor || "";
    hasNext = !!pageInfo.has_next_page;
    if (!nextCursor || seenCursors.has(nextCursor)) break;
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }
  let graphRes = null;
  if (ownPageToken) {
    graphRes = await fetchFbGraphVideos(page.pageId, ownPageToken, collected, seen);
    L.i(`FB Graph API: ok=${graphRes.ok} new=${graphRes.count} complete=${graphRes.complete}${graphRes.error ? " err=" + graphRes.error : ""}`);
    if (graphRes.ok && graphRes.count > 0 && graphRes.complete) {
      truncated = false;
      refused = false;
      lastError = "";
      hasNext = false;
    }
  }
  if (!collected.length) {
    const why = lastError || rootError;
    return { ok: false, error: why ? "Facebook scan fail: " + why : "Page/profile me koi public video nahi mili" };
  }
  if (hasNext && !(graphRes && graphRes.ok && graphRes.complete)) truncated = true;
  let warning = lastError || "";
  if (truncated && refused) {
    if (userCookie) {
      warning = `Facebook ne cookie ke saath bhi aage ke videos block kiye (${lastError}). Cookie expire ho sakti hai \u2014 naya FB cookie paste karo.`;
    } else if (graphRes && !graphRes.ok && graphRes.error) {
      warning = `Facebook server IP se aage ke videos block kar raha hai \u2014 abhi ${collected.length} videos mile. Page token se Graph API bhi fail hua (${graphRes.error}). \u{1F517} URL dialog me Facebook cookies paste karo (c_user + xs) ya connected page token me pages_read_engagement permission do.`;
    } else {
      warning = `Facebook server IP se aage ke videos block kar raha hai \u2014 abhi ${collected.length} videos mile. \u{1F517} URL dialog me Facebook cookies paste karo (c_user + xs), phir SAARE videos scan honge.`;
    }
  }
  const ordered = collected.slice().sort((a, b) => {
    if (a.publishedAt && b.publishedAt) return a.publishedAt - b.publishedAt;
    if (a.publishedAt && !b.publishedAt) return -1;
    if (!a.publishedAt && b.publishedAt) return 1;
    return b._idx - a._idx;
  }).map((v) => ({
    urlKind: v.urlKind,
    urlId: v.urlId,
    uri: v.uri,
    name: v.name,
    publishedAt: v.publishedAt
  }));
  const title = page.title || "";
  const label = title ? `Facebook: ${title}` : "Facebook page/profile";
  L.i(`URL source FB: ${ordered.length} videos (${pages} pages, root unique)${truncated ? " [truncated]" : ""} cookie=${userCookie ? "yes" : "no"}${lastError ? " err=" + lastError : ""}`);
  return {
    ok: true,
    kind: "facebook",
    sourceUrl: norm.sourceUrl,
    label,
    title,
    videos: ordered,
    truncated,
    pages,
    usedCookie: !!userCookie,
    warning
  };
}
async function scanUrlSource(input, opts = {}) {
  const norm = normalizeSource(input);
  if (!norm.ok) return norm;
  try {
    if (norm.kind === "youtube") return await scanYoutube(norm, opts);
    if (norm.kind === "facebook") return await scanFacebook(norm, opts);
    return { ok: false, error: "URL source support nahi karta" };
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    L.e("URL scan threw: " + msg);
    return { ok: false, error: "Scan fail: " + msg };
  }
}

// src/lib/scheduler.js
var s = null;
var fbBusy = false;
var ytBusy = false;
var watchdogTimer = null;
var tickTimer = null;
var storage = null;
var cloud = false;
var tmpBase = "";
var FB_RETRY_MS = 10 * 60 * 1e3;
var YT_RETRY_MS = 10 * 60 * 1e3;
var MAX_RETRIES = 5;
var WD_INTERVAL_MS = 30 * 60 * 1e3;
function intervalMs() {
  return Math.max(1, Number(s.intervalMin) || 300) * 6e4;
}
function armFb(at) {
  let t = Number(at) || 0;
  if (t < Date.now() + 2e3) t = Date.now() + 2e3;
  L.i("Alarm set: " + alarmTime(t));
}
function armYt(at) {
  let t = Number(at) || 0;
  if (t < Date.now() + 2e3) t = Date.now() + 2e3;
  L.i("Alarm set: " + alarmTime(t));
}
function cancelFb() {
  L.i("Alarm cancel (FB)");
}
function cancelYt() {
  L.i("Alarm cancel (YT)");
}
function resumeState() {
  if (!s) return;
  const now = Date.now();
  if (s.active && s.configured()) {
    if (s.nextAt <= now) {
      s.nextAt = now;
      s.save();
      s.addLog("Alarm due \u2014 turant upload");
      s.save();
    }
    armFb(s.nextAt);
  }
  if (s.ytActive && s.ytConfigured()) {
    if (s.ytNextAt <= now) {
      s.ytNextAt = now;
      s.save();
      s.addLog("YT alarm due \u2014 turant upload");
      s.save();
    }
    armYt(s.ytNextAt);
  }
}
function toggleFb() {
  if (s.active) {
    s.active = false;
    s.nextAt = 0;
    s.save();
    cancelFb();
    s.addLog("STOP (user ne band kiya)");
    s.save();
    return { ok: true };
  }
  if (!s.configured()) return { ok: false, toast: "Pehle Page connect karo" };
  if (s.videos.length === 0) return { ok: false, toast: "Pehle source chuno (Folder, upload ya URL)" };
  if (s.current() === null) return { ok: false, toast: "Queue khatam \u2014 nayi video scan karo, ya failed videos ke liye Reset dabao" };
  const at = Date.now();
  s.active = true;
  s.nextAt = at;
  s.addLog("START \u2014 pehla upload turant");
  s.save();
  armFb(at);
  return { ok: true, toast: "Chalu! Pehla video abhi upload hoga, phir har " + (intervalMs() / 6e4 >= 60 ? intervalMs() / 36e5 + " ghante" : intervalMs() / 6e4 + " min") + " me." };
}
function toggleYt() {
  if (s.ytActive) {
    L.i("YT STOP dabaya");
    s.ytActive = false;
    s.ytNextAt = 0;
    s.save();
    cancelYt();
    s.addLog("YT STOP (user ne band kiya)");
    s.save();
    return { ok: true };
  }
  if (!s.ytConfigured()) return { ok: false, toast: "Pehle Channel connect karo" };
  if (s.ytVideos.length === 0) return { ok: false, toast: "Pehle source chuno (Folder, upload ya URL)" };
  if (s.ytCurrent() === null) return { ok: false, toast: "Queue khatam \u2014 nayi video scan karo, ya failed videos ke liye Reset dabao" };
  const at = Date.now();
  L.i("YT START \u2014 pehla upload turant");
  s.ytActive = true;
  s.ytNextAt = at;
  s.addLog("YT START \u2014 pehla upload turant");
  s.save();
  armYt(at);
  return { ok: true, toast: "Chalu! Pehla video abhi upload hoga, phir har " + (intervalMs() / 6e4 >= 60 ? intervalMs() / 36e5 + " ghante" : intervalMs() / 6e4 + " min") + " me." };
}
function resetFb() {
  s.resetQueue();
}
function resetYt() {
  s.ytResetQueue();
}
function parseInterval(hoursRaw) {
  const hs = hoursRaw == null ? "" : String(hoursRaw).trim();
  let hh = Number(hs);
  if (hs === "" || !Number.isFinite(hh)) return 300;
  if (hh <= 0) hh = 5;
  return Math.max(1, Math.round(hh * 60));
}
function saveFbSettings({ hours, maxCaption, reelMode, order } = {}) {
  s.intervalMin = parseInterval(hours);
  const mc = maxCaption == null ? "" : String(maxCaption).trim();
  const n = parseInt(mc, 10);
  s.maxCaption = Number.isNaN(n) ? 2100 : n;
  s.reelMode = !!reelMode;
  if (order === "oldest" || order === "newest") s.fbOrder = order;
  s.save();
  if (s.active) {
    const at = Date.now() + intervalMs();
    s.nextAt = at;
    s.save();
    armFb(at);
  }
  return { ok: true, toast: "Save ho gaya" };
}
function saveYtSettings({ hours, shortsMode, order } = {}) {
  s.intervalMin = parseInterval(hours);
  s.ytShortsMode = !!shortsMode;
  if (order === "oldest" || order === "newest") s.ytOrder = order;
  s.save();
  L.i(`YT settings save: interval=${s.intervalMin}min, privacy=${s.ytPrivacy}, shorts=${s.ytShortsMode}`);
  if (s.ytActive) {
    const at = Date.now() + intervalMs();
    s.ytNextAt = at;
    s.save();
    armYt(at);
  }
  return { ok: true, toast: "Save ho gaya" };
}
function setYtPrivacy(privacy) {
  const p = String(privacy == null ? "" : privacy);
  if (p === "public" || p === "unlisted" || p === "private") s.ytPrivacy = p;
  s.save();
  return { ok: true };
}
function setOrder(mode, order) {
  const o = order === "newest" ? "newest" : "oldest";
  if (mode === "yt") s.ytOrder = o;
  else s.fbOrder = o;
  s.save();
  const label = mode === "yt" ? "YouTube" : "Facebook";
  return {
    ok: true,
    toast: o === "newest" ? `${label} queue: LAST (newest) video pehle post hoga` : `${label} queue: START (oldest) video pehle post hoga`
  };
}
function disconnectFb() {
  s.pageId = "";
  s.pageName = "";
  s.token = "";
  s.active = false;
  s.nextAt = 0;
  s.addLog("Page disconnected");
  s.save();
}
function disconnectYt() {
  s.ytClientId = "";
  s.ytClientSecret = "";
  s.ytRefreshToken = "";
  s.ytChannelName = "";
  s.ytChannelId = "";
  s.ytActive = false;
  s.ytNextAt = 0;
  s.addLog("YT channel disconnected");
  s.save();
}
function selectPage(page) {
  const name = page && page.name != null ? String(page.name) : "";
  const id = page && page.id != null ? String(page.id) : "";
  const token = page && page.token != null ? String(page.token) : "";
  if (!id || !token) return { ok: false, toast: "Page ka id/token nahi mila \u2014 dobara connect karo" };
  s.pageId = id;
  s.token = token;
  s.pageName = name || "Page " + id;
  s.addLog("Page connected: " + s.pageName);
  s.save();
  return { ok: true, toast: "Connected: " + s.pageName };
}
function selectFolder(rootPath) {
  if (cloud) return { ok: false, toast: "Cloud me folder picker nahi \u2014 videos upload karo" };
  const scan = scanFolder(rootPath);
  if (!scan.ok) return { ok: false, toast: scan.error || "Folder read nahi hua" };
  const count = scan.videos.length;
  s.videos = scan.videos.map((v) => ({
    uri: v.uri,
    docId: v.docId,
    name: v.name,
    postedAt: 0,
    asVideo: false
  }));
  s.folderUri = scan.root;
  s.folderName = folderDisplayName(scan.root);
  s.fbUrlSource = "";
  s.cursor = 0;
  s.applyPostedMarks("fb");
  s.addLog(count + " video mile");
  s.save();
  return { ok: true, count, toast: count + " video mil gayi" };
}
function selectYtFolder(rootPath) {
  if (cloud) return { ok: false, toast: "Cloud me folder picker nahi \u2014 videos upload karo" };
  const scan = scanFolder(rootPath);
  if (!scan.ok) return { ok: false, toast: scan.error || "Folder read nahi hua" };
  const count = scan.videos.length;
  s.ytVideos = scan.videos.map((v) => ({
    uri: v.uri,
    docId: v.docId,
    name: v.name,
    postedAt: 0,
    asVideo: false
  }));
  s.ytFolderUri = scan.root;
  s.ytFolderName = folderDisplayName(scan.root);
  s.ytUrlSource = "";
  s.ytCursor = 0;
  s.applyPostedMarks("yt");
  s.addLog("YT folder: " + count + " video mile");
  s.save();
  return { ok: true, count, toast: count + " video mil gayi (YT)" };
}
function folderDisplayName(root) {
  try {
    const base = root.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
    return base || root;
  } catch {
    return root;
  }
}
function addLibraryVideos(mode, files) {
  const list = Array.isArray(files) ? files : [];
  const clean = [];
  for (const f of list) {
    if (!f || typeof f !== "object") continue;
    const uri = f.pathname == null ? "" : String(f.pathname);
    const name = f.name == null ? "" : String(f.name);
    if (!uri || !name) continue;
    if (!uri.startsWith("reelpost/library/")) continue;
    clean.push({ uri, docId: uri, name, postedAt: 0, asVideo: false });
  }
  if (!clean.length) return { ok: false, toast: "Koi video nahi mili" };
  const isYt = mode === "yt";
  if (isYt) {
    s.ytVideos = s.ytVideos.concat(clean);
    s.ytCursor = Math.min(s.ytCursor, s.ytCursor);
    s.ytFolderUri = "cloud://library";
    s.ytFolderName = "Cloud library (" + s.ytVideos.length + ")";
    s.ytUrlSource = "";
    s.applyPostedMarks("yt");
    s.addLog("YT library: " + clean.length + " video add hui");
  } else {
    s.videos = s.videos.concat(clean);
    s.folderUri = "cloud://library";
    s.folderName = "Cloud library (" + s.videos.length + ")";
    s.fbUrlSource = "";
    s.applyPostedMarks("fb");
    s.addLog(clean.length + " video library me add hui");
  }
  s.save();
  return { ok: true, count: clean.length, toast: clean.length + " video queue me add ho gayi" };
}
function urlEntryFromScan(v) {
  return {
    uri: v.uri,
    docId: v.urlKind + ":" + v.urlId,
    name: v.name,
    postedAt: 0,
    asVideo: false,
    urlKind: v.urlKind,
    urlId: v.urlId,
    publishedAt: Number(v.publishedAt) || 0
  };
}
function urlVideoKey(v) {
  if (!v || !v.urlKind || !v.urlId) return "";
  return String(v.urlKind) + ":" + String(v.urlId);
}
function firstUnpostedIndex(arr) {
  for (let i = 0; i < arr.length; i++) {
    if (!(arr[i] && arr[i].postedAt > 0)) return i;
  }
  return arr.length;
}
function mergeUrlQueue(existing, freshList) {
  const old = Array.isArray(existing) ? existing : [];
  const byKey = /* @__PURE__ */ new Map();
  for (const v of old) {
    const k = urlVideoKey(v);
    if (k) byKey.set(k, v);
  }
  const addedKeys = /* @__PURE__ */ new Set();
  const seen = /* @__PURE__ */ new Set();
  const merged = [];
  for (const fresh of freshList) {
    const k = urlVideoKey(fresh);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const prev = byKey.get(k);
    if (prev) {
      if (!prev.name || /^Facebook video |^YouTube video /.test(prev.name)) {
        if (fresh.name) prev.name = fresh.name;
      }
      if (!prev.uri && fresh.uri) prev.uri = fresh.uri;
      if (!prev.publishedAt && fresh.publishedAt) prev.publishedAt = fresh.publishedAt;
      merged.push(prev);
    } else {
      addedKeys.add(k);
      merged.push(fresh);
    }
  }
  for (const v of old) {
    const k = urlVideoKey(v);
    if (k && seen.has(k)) continue;
    if (k) {
      if (seen.has(k)) continue;
      seen.add(k);
    }
    merged.push(v);
  }
  merged.sort((a, b) => {
    const pa = Number(a && a.publishedAt) || 0;
    const pb = Number(b && b.publishedAt) || 0;
    if (pa && pb) return pa - pb;
    if (pa && !pb) return -1;
    if (!pa && pb) return 1;
    return 0;
  });
  return { items: merged, added: addedKeys.size };
}
async function selectUrlSource(mode, rawUrl, opts = {}) {
  const m = mode === "yt" ? "yt" : "fb";
  const isYt = m === "yt";
  L.i(`URL scan start (${m}): ${rawUrl}`);
  const scanOpts = {
    ...opts || {},
    fbCookie: opts && opts.fbCookie || s.fbCookie || "",
    fbToken: opts && opts.fbToken || s.token,
    fbPageId: opts && opts.fbPageId || s.pageId
  };
  const cookieToSave = opts && opts.fbCookie ? String(opts.fbCookie).slice(0, 12e3) : "";
  const scan = await scanUrlSource(rawUrl, scanOpts);
  try {
    await s.reload({ fresh: true });
  } catch {
  }
  if (cookieToSave) s.fbCookie = cookieToSave;
  if (!scan.ok) {
    const msg = scan.error || "URL scan fail";
    L.e("URL scan fail: " + msg);
    s.addLog((isYt ? "YT " : "") + "URL scan fail: " + msg);
    s.save();
    return { ok: false, toast: msg };
  }
  const list = scan.videos.map(urlEntryFromScan);
  const sourceKey = "url://" + scan.kind + "/" + encodeURIComponent(scan.sourceUrl);
  const curUri = isYt ? s.ytFolderUri : s.folderUri;
  const sameSource = String(curUri || "") === sourceKey;
  const label = scan.label || (scan.kind === "youtube" ? "YouTube channel" : "Facebook page/profile");
  if (!list.length && !sameSource) {
    const msg = "Is source me koi public video nahi mili.";
    s.addLog("URL: koi video nahi mili (" + scan.sourceUrl + ")");
    s.save();
    return { ok: false, toast: msg };
  }
  let added = 0;
  let replaced = false;
  let total = 0;
  if (sameSource) {
    const arr = isYt ? s.ytVideos : s.videos;
    const merged = mergeUrlQueue(arr, list);
    added = merged.added;
    if (isYt) {
      s.ytVideos = merged.items;
      s.applyPostedMarks("yt");
      s.ytCursor = firstUnpostedIndex(s.ytVideos);
      s.ytFolderName = label;
    } else {
      s.videos = merged.items;
      s.applyPostedMarks("fb");
      s.cursor = firstUnpostedIndex(s.videos);
      s.folderName = label;
    }
    total = merged.items.length;
    if (added > 0) {
      s.addLog(`URL ${scan.sourceUrl}: ${added} nayi video add hui (total ${total})`);
    }
  } else {
    if (isYt) {
      s.ytVideos = list;
      s.applyPostedMarks("yt");
      s.ytCursor = 0;
      s.ytFolderUri = sourceKey;
      s.ytFolderName = label;
    } else {
      s.videos = list;
      s.applyPostedMarks("fb");
      s.cursor = 0;
      s.folderUri = sourceKey;
      s.folderName = label;
    }
    added = list.length;
    replaced = true;
    total = list.length;
    s.addLog(`URL ${scan.sourceUrl}: ${added} video mile (oldest first)`);
  }
  if (isYt) s.ytUrlSource = scan.sourceUrl;
  else s.fbUrlSource = scan.sourceUrl;
  s.save();
  let toast;
  const ordTxt = s.orderFor(m) === "newest" ? "last (newest) pehle" : "start (oldest) pehle";
  if (replaced) toast = `\u{1F517} ${added} video mili \u2014 queue ready (${ordTxt})`;
  else if (added > 0) toast = `\u{1F517} ${added} nayi video add ho gayi (total ${total})`;
  else toast = "Koi nayi video nahi mili \u2014 queue same hai";
  if (scan.truncated) {
    toast += "\n(Source bahut bada hai \u2014 pehle " + total + " videos scan hue" + (scan.warning ? "; " + scan.warning : "") + ")";
  } else if (scan.warning) {
    toast += "\n(" + scan.warning + ")";
  }
  return {
    ok: true,
    count: added,
    total,
    replaced,
    truncated: !!scan.truncated,
    kind: scan.kind,
    toast
  };
}
async function hasPermission(userToken, perm) {
  try {
    const r = await get2(BASE + "/me/permissions?fields=permission,status&access_token=" + enc(userToken));
    const o = JSON.parse(r.raw);
    const d = o && o.data;
    if (!Array.isArray(d)) return false;
    for (const x of d) {
      if (x && String(x.permission) === perm && String(x.status) === "granted") return true;
    }
  } catch {
  }
  return false;
}
async function connectFb({ appId, appSecret, userToken } = {}) {
  const a = appId == null ? "" : String(appId).trim();
  const b = appSecret == null ? "" : String(appSecret).trim();
  const c = userToken == null ? "" : String(userToken).trim();
  if (!a || !b || !c) return { ok: false, toast: "Teeno fields bharo" };
  let longToken = "";
  let err = null;
  try {
    const ex = await exchange(a, b, c);
    try {
      const o = JSON.parse(ex.raw);
      longToken = o && o.access_token ? String(o.access_token) : "";
    } catch {
      longToken = "";
    }
    if (!longToken) {
      if (/session has expired|Error validating access token|expired|"code"\s*:\s*190/i.test(String(ex.raw || ""))) {
        err = "FB User Access Token expire ho gaya hai. Graph API Explorer me naya User Access Token banao (same App ID) aur banate hi turant Connect Page dabao. Naya token short-lived hota hai; connect hone ke baad app khud long-lived Page token save kar leta hai.";
      } else {
        err = "Exchange fail: " + ex.raw;
      }
    }
  } catch (e) {
    err = "Exchange error: " + e;
  }
  if (!longToken) {
    L.e("Connect fail: " + err);
    return { ok: false, toast: err };
  }
  const [pages, hasManage, hasPublish] = await Promise.all([
    myPages(longToken),
    hasPermission(longToken, "pages_manage_posts"),
    hasPermission(longToken, "publish_video")
  ]);
  let list = null;
  try {
    const o = JSON.parse(pages.raw);
    const d = o && o.data;
    if (Array.isArray(d)) {
      list = d.map((p, i) => ({
        id: p && p.id != null ? String(p.id) : "",
        name: p && p.name != null ? String(p.name) : "Page " + i,
        token: p && p.access_token != null ? String(p.access_token) : ""
      }));
    }
  } catch {
    list = null;
  }
  const missing = [];
  if (!hasManage) missing.push("pages_manage_posts");
  if (!hasPublish) missing.push("publish_video");
  return { ok: true, pagesRaw: pages.raw, pages: list, missing };
}
async function connectYt({ clientId, clientSecret, refreshToken } = {}) {
  const cid = clientId == null ? "" : String(clientId).trim();
  const csec = clientSecret == null ? "" : String(clientSecret).trim();
  const rtok = refreshToken == null ? "" : String(refreshToken).trim();
  if (!cid || !csec || !rtok) return { ok: false, toast: "Teeno fields bharo" };
  const r = await verify(cid, csec, rtok);
  if (r.ok) {
    s.ytClientId = cid;
    s.ytClientSecret = csec;
    s.ytRefreshToken = rtok;
    s.ytChannelName = r.channelName;
    s.ytChannelId = r.channelId;
    s.addLog("YT connected: " + r.channelName);
    s.save();
    return { ok: true, toast: "Connected: " + r.channelName };
  }
  const message = (r.error || "Unknown error") + "\n\nCheck karo: Client ID, Secret, Refresh Token sahi hai aur YouTube Data API v3 enabled hai.";
  return { ok: false, dialog: { title: "\u26A0\uFE0F Connect fail", message } };
}
var cachedFfmpegDir = "";
function ytDlpFfmpegDir() {
  if (cachedFfmpegDir) return cachedFfmpegDir;
  try {
    const dir = path7.join(tmpBase || os3.tmpdir(), "ffbin");
    fs11.mkdirSync(dir, { recursive: true });
    const linkOne = (src, name) => {
      if (!src) return;
      try {
        fs11.accessSync(src, fs11.constants.X_OK);
      } catch {
        return;
      }
      const dst = path7.join(dir, name);
      try {
        fs11.rmSync(dst, { force: true });
      } catch {
      }
      try {
        fs11.symlinkSync(src, dst);
      } catch {
        try {
          fs11.copyFileSync(src, dst);
          fs11.chmodSync(dst, 493);
        } catch {
        }
      }
    };
    try {
      linkOne(ffmpegPath(), "ffmpeg");
    } catch {
    }
    try {
      linkOne(ffprobePath(), "ffprobe");
    } catch {
    }
    cachedFfmpegDir = dir;
  } catch {
    cachedFfmpegDir = "";
  }
  return cachedFfmpegDir;
}
function sourceTitle(v) {
  if (!v) return "Video";
  const raw = String(v.name || "").replace(/\s+/g, " ").trim();
  if (!raw) return "Video";
  if (v.urlKind && v.urlId) return raw;
  const t = raw.replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/_/g, " ").trim();
  return t || raw;
}
function sourceUrls(v) {
  const out = [];
  const add = (u) => {
    if (u && !out.includes(u)) out.push(u);
  };
  add(v.uri);
  if (v.urlKind === "youtube" && v.urlId) {
    add("https://www.youtube.com/shorts/" + encodeURIComponent(v.urlId));
    add("https://www.youtube.com/watch?v=" + encodeURIComponent(v.urlId));
  } else if (v.urlKind === "facebook" && v.urlId) {
    add("https://www.facebook.com/reel/" + encodeURIComponent(v.urlId));
    add("https://www.facebook.com/watch/?v=" + encodeURIComponent(v.urlId));
  }
  return out;
}
async function usableSource(v) {
  if (!v || !v.uri) return null;
  if (v && v.urlKind && v.urlId) {
    const parent = path7.join(tmpBase || os3.tmpdir(), "urlsrc");
    const base = `url_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const dir = path7.join(parent, base);
    try {
      fs11.mkdirSync(dir, { recursive: true });
    } catch {
    }
    const dest = path7.join(dir, "video.mp4");
    const cleanup = () => {
      try {
        fs11.rmSync(dir, { recursive: true, force: true });
      } catch {
      }
      try {
        if (fs11.readdirSync(parent).length === 0) fs11.rmdirSync(parent);
      } catch {
      }
    };
    const urls = sourceUrls(v);
    const cookie = /facebook\.com|fb\.watch/i.test(String(v.uri || "")) ? s.fbCookie || "" : "";
    let lastErr = "no url";
    for (const url of urls) {
      try {
        const r = await downloadToFile(url, dest, {
          ffmpegDir: ytDlpFfmpegDir(),
          timeoutMs: 24e4,
          cookie
        });
        if (r && r.ok) {
          L.i(`URL downloaded: ${v.name} (${r.size} bytes)`);
          return { path: r.path, cleanup };
        }
        lastErr = r ? r.error : "unknown";
        L.w(`URL download fail (${url}): ${lastErr}`);
      } catch (e) {
        lastErr = e && e.message ? e.message : String(e);
        L.w("URL download threw: " + lastErr);
      }
    }
    if (v.urlKind === "youtube" && v.urlId) {
      const ytUrl = "https://www.youtube.com/watch?v=" + encodeURIComponent(v.urlId);
      try {
        const ext = await downloadYoutubeExternal(ytUrl, dest, {
          ffmpegDir: ytDlpFfmpegDir(),
          timeoutMs: 18e4
        });
        if (ext && ext.ok) {
          L.i(`URL downloaded (external): ${v.name} (${ext.size} bytes)`);
          return { path: ext.path, cleanup };
        }
        lastErr = (lastErr ? lastErr + " | " : "") + (ext ? ext.error : "external fail");
        L.w(`YouTube external fallback fail: ${lastErr}`);
      } catch (e) {
        const em = e && e.message ? e.message : String(e);
        lastErr = (lastErr ? lastErr + " | " : "") + em;
        L.w("YouTube external fallback threw: " + em);
      }
    }
    L.e(`URL download fail: ${v.name} -> ${lastErr}`);
    cleanup();
    return null;
  }
  if (storage && storage.cloud) {
    const dir = path7.join(tmpBase || os3.tmpdir(), "src");
    try {
      fs11.mkdirSync(dir, { recursive: true });
    } catch {
    }
    const dest = path7.join(dir, `src_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp4`);
    try {
      await storage.downloadToFile(v.uri, dest);
      return {
        path: dest,
        cleanup: () => {
          try {
            fs11.rmSync(dest, { force: true });
          } catch {
          }
        }
      };
    } catch (e) {
      L.e("Blob download fail: " + v.name, e);
      return null;
    }
  }
  try {
    const st = fs11.statSync(v.uri);
    if (!st.isFile()) return null;
    fs11.accessSync(v.uri, fs11.constants.R_OK);
    return { path: v.uri, cleanup: () => {
    } };
  } catch {
    return null;
  }
}
function isFbAuthError(err) {
  if (err == null) return false;
  const e = String(err).toLowerCase();
  return e.includes("code 190") || e.includes("code 102") || e.includes("code 200") || e.includes("pages_manage_posts") || e.includes("publish_video") || e.includes("oauth") || e.includes("access token") || e.includes("permission") || e.includes("session has expired");
}
function retryLaterFb(reason) {
  s.retries++;
  let at;
  if (s.retries >= MAX_RETRIES) {
    s.addLog("5 baar fail \u2014 video skip: " + reason);
    const idx = s.nextIndexFor("fb");
    if (idx >= 0) s.videos[idx].postedAt = Date.now();
    s.retries = 0;
    at = Date.now() + intervalMs();
  } else {
    at = Date.now() + FB_RETRY_MS;
  }
  s.nextAt = at;
  s.save();
  armFb(at);
}
async function workFb() {
  L.i("UploadService.work START");
  try {
    if (!s.active || !s.configured()) {
      L.i("UploadService.work: inactive, abort");
      return;
    }
    const now = Date.now();
    const next = now + intervalMs();
    s.nextAt = next;
    s.save();
    armFb(next);
    try {
      await s.flush();
    } catch {
    }
    const idx = s.nextIndexFor("fb");
    const v = idx >= 0 ? s.videos[idx] : null;
    if (v == null) {
      s.active = false;
      s.addLog("Queue poori \u2014 sab videos upload ho gaye");
      s.save();
      L.i("UploadService: queue done");
      return;
    }
    L.i("UploadService: uploading " + v.name);
    const src = await usableSource(v);
    if (!src) {
      s.addLog("Copy fail: " + v.name);
      s.save();
      retryLaterFb("Video read nahi hui");
      L.e("UploadService: copy fail " + v.name);
      return;
    }
    const f = src.path;
    try {
      const title = titleFromSource(s, sourceTitle(v));
      L.i("UploadService: title = " + title);
      const tags2 = build(s, v.name, idx);
      const cap = joinTitleTags(s, title, tags2);
      L.i("UploadService: caption len=" + cap.length);
      const asReel = s.reelMode && !v.asVideo;
      const vt = title.length > 100 ? title.slice(0, 100) : title;
      const r = asReel ? await uploadReel(s.pageId, s.token, f, cap) : await uploadVideo(s.pageId, s.token, f, vt, cap);
      if (r && r.ok) {
        const liveIdx = s.videos.indexOf(v);
        s.confirmPosted(liveIdx, r.id, v);
        s.save();
        L.i("UploadService: success id=" + r.id);
      } else {
        const err = r == null ? "unknown" : r.error || "unknown";
        L.e("UploadService: upload fail -> " + err);
        s.addLog("FAIL: " + v.name + " -> " + err);
        if (isFbAuthError(err)) {
          s.active = false;
          s.nextAt = 0;
          s.save();
        } else {
          retryLaterFb(err);
        }
        s.save();
      }
    } finally {
      try {
        src.cleanup();
      } catch {
      }
    }
  } catch (t) {
    L.e("UploadService.work threw", t);
    try {
      s.addLog("Error: " + t);
      s.save();
    } catch {
    }
  } finally {
    L.i("UploadService.work END");
    try {
      await s.flush();
    } catch {
    }
  }
}
function isYtAuthError(err) {
  if (err == null) return false;
  const e = String(err).toLowerCase();
  return e.includes("invalid_grant") || e.includes("unauthorized") || e.includes("401") || e.includes("403") || e.includes("access_denied") || e.includes("invalid_client") || e.includes("refresh token");
}
function retryLaterYt(reason) {
  s.ytRetries++;
  let at;
  if (s.ytRetries >= MAX_RETRIES) {
    s.addLog("YT 5 fail \u2014 skip: " + reason);
    const idx = s.nextIndexFor("yt");
    if (idx >= 0) s.ytVideos[idx].postedAt = Date.now();
    s.ytRetries = 0;
    at = Date.now() + intervalMs();
  } else {
    at = Date.now() + YT_RETRY_MS;
  }
  s.ytNextAt = at;
  s.save();
  armYt(at);
}
async function workYt() {
  L.i("YT UploadService.work START");
  try {
    if (!s.ytActive || !s.ytConfigured()) {
      L.i("YT work: inactive");
      return;
    }
    const now = Date.now();
    const next = now + intervalMs();
    s.ytNextAt = next;
    s.save();
    armYt(next);
    try {
      await s.flush();
    } catch {
    }
    const idx = s.nextIndexFor("yt");
    const v = idx >= 0 ? s.ytVideos[idx] : null;
    if (v == null) {
      s.ytActive = false;
      s.addLog("YT queue poori \u2014 sab videos upload ho gaye");
      s.save();
      return;
    }
    L.i("YT uploading " + v.name);
    const src = await usableSource(v);
    if (!src) {
      s.addLog("YT copy fail: " + v.name);
      s.save();
      retryLaterYt("Video read nahi hui");
      return;
    }
    const f = src.path;
    try {
      const title = titleFromSource(s, sourceTitle(v));
      L.i("YT title = " + title);
      const tags2 = build(s, v.name, idx);
      let cap = joinTitleTags(s, title, tags2);
      let ytTitle = !title ? "Short" : title;
      if (s.ytShortsMode) {
        if (!ytTitle.toLowerCase().includes("#shorts")) {
          if (ytTitle.length + 8 <= 100) ytTitle = ytTitle + " #Shorts";
        }
        if (!cap.toLowerCase().includes("#shorts")) {
          cap = cap + "\n\n#Shorts";
        }
      }
      if (ytTitle.length > 100) ytTitle = ytTitle.slice(0, 100);
      if (cap.length > 5e3) cap = cap.slice(0, 5e3);
      L.i("YT title len=" + ytTitle.length + " caption len=" + cap.length);
      const privacy = s.ytPrivacy == null || s.ytPrivacy === "" ? "public" : s.ytPrivacy;
      const r = await upload(s.ytClientId, s.ytClientSecret, s.ytRefreshToken, f, ytTitle, cap, privacy);
      if (r && r.ok) {
        const liveIdx = s.ytVideos.indexOf(v);
        s.ytConfirmPosted(liveIdx, r.videoId, v);
        s.save();
        L.i("YT success id=" + r.videoId);
      } else {
        const err = r == null ? "unknown" : r.error || "unknown";
        L.e("YT fail -> " + err);
        s.addLog("YT FAIL: " + v.name + " -> " + err);
        if (isYtAuthError(err)) {
          s.ytActive = false;
          s.ytNextAt = 0;
          s.save();
        } else {
          retryLaterYt(err);
        }
        s.save();
      }
    } finally {
      try {
        src.cleanup();
      } catch {
      }
    }
  } catch (t) {
    L.e("YT work threw", t);
    try {
      s.addLog("YT Error: " + t);
      s.save();
    } catch {
    }
  } finally {
    L.i("YT UploadService.work END");
    try {
      await s.flush();
    } catch {
    }
  }
}
function tickNow() {
  if (!s) return;
  const now = Date.now();
  if (!fbBusy && s.active && s.configured() && s.nextAt > 0 && s.nextAt <= now) {
    fbBusy = true;
    workFb().catch((e) => L.e("workFb unhandled", e)).finally(() => {
      fbBusy = false;
    });
  }
  if (!ytBusy && s.ytActive && s.ytConfigured() && s.ytNextAt > 0 && s.ytNextAt <= now) {
    ytBusy = true;
    workYt().catch((e) => L.e("workYt unhandled", e)).finally(() => {
      ytBusy = false;
    });
  }
}
function hasDueWork() {
  if (!s) return false;
  const now = Date.now();
  const fb = !fbBusy && s.active && s.configured() && s.nextAt > 0 && s.nextAt <= now;
  const yt = !ytBusy && s.ytActive && s.ytConfigured() && s.ytNextAt > 0 && s.ytNextAt <= now;
  return fb || yt;
}
async function runCloudJob(kind) {
  const isFb = kind === "fb";
  if (!s) return;
  if (isFb ? fbBusy : ytBusy) return;
  if (isFb) fbBusy = true;
  else ytBusy = true;
  let lock = null;
  try {
    if (storage && storage.cloud) {
      lock = await storage.acquireLock("job-" + kind, 6 * 60 * 1e3);
      if (!lock) {
        L.i(`tick ${kind}: dusra worker already chal raha hai \u2014 skip`);
        return;
      }
    }
    await s.reload({ fresh: true });
    const now = Date.now();
    const due = isFb ? s.active && s.configured() && s.nextAt > 0 && s.nextAt <= now : s.ytActive && s.ytConfigured() && s.ytNextAt > 0 && s.ytNextAt <= now;
    if (!due) return;
    await (isFb ? workFb() : workYt());
  } catch (e) {
    L.e(`tick ${kind} error`, e);
  } finally {
    try {
      await s.flush();
    } catch {
    }
    if (lock) {
      try {
        await storage.releaseLock(lock);
      } catch {
      }
    }
    if (isFb) fbBusy = false;
    else ytBusy = false;
  }
}
async function tickCloud() {
  const jobs = [];
  if (!s) return jobs;
  let dueFb = false;
  let dueYt = false;
  try {
    await s.reload({ fresh: true });
    const now = Date.now();
    dueFb = !fbBusy && s.active && s.configured() && s.nextAt > 0 && s.nextAt <= now;
    dueYt = !ytBusy && s.ytActive && s.ytConfigured() && s.ytNextAt > 0 && s.ytNextAt <= now;
  } catch (e) {
    L.w("tickCloud reload fail: " + (e && e.message ? e.message : e));
    return jobs;
  }
  if (dueFb) jobs.push(runCloudJob("fb"));
  if (dueYt) jobs.push(runCloudJob("yt"));
  return jobs;
}
function watchdog() {
  if (!s) return;
  const now = Date.now();
  if (!s.active || !s.configured()) {
  } else if (s.nextAt > 0 && s.nextAt < now - 12e4) {
    s.addLog("Watchdog: alarm wapas set kiya");
    s.save();
    armFb(now + 3e3);
  } else if (s.nextAt > now) {
    armFb(s.nextAt);
  }
  if (!s.ytActive || !s.ytConfigured()) {
  } else if (s.ytNextAt > 0 && s.ytNextAt < now - 12e4) {
    s.addLog("YT Watchdog: alarm wapas set kiya");
    s.save();
    armYt(now + 3e3);
  } else if (s.ytNextAt > now) {
    armYt(s.ytNextAt);
  }
}
function initScheduler(store, opts = {}) {
  s = store;
  storage = opts.storage || store && store.storage || null;
  cloud = !!(storage && storage.cloud);
  tmpBase = opts.tmpBase || "";
  if (cloud) {
    return;
  }
  resumeState();
  if (tickTimer) clearInterval(tickTimer);
  if (watchdogTimer) clearInterval(watchdogTimer);
  tickTimer = setInterval(tickNow, 1e3);
  watchdogTimer = setInterval(watchdog, WD_INTERVAL_MS);
  if (tickTimer.unref) tickTimer.unref();
  if (watchdogTimer.unref) watchdogTimer.unref();
}

// src/lib/ui_embed.js
var EMBEDDED_FILES = {
  "index.html": { type: "text/html; charset=utf-8", text: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#1D4ED8">
  <title>ReelPost Pro</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%231D4ED8'/%3E%3Cpath d='M25 18l22 14-22 14z' fill='white'/%3E%3C/svg%3E">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
<div id="stage">
  <div id="phone">
    <!-- ================= TOP BAR ================= -->
    <header id="topbar">
      <button id="burger" class="burger" aria-label="Menu" title="Menu">
        <span></span><span></span><span></span>
      </button>
      <div class="titles">
        <div class="app-name">ReelPost Pro</div>
        <div id="topSub">Facebook Auto Post</div>
      </div>
      <span id="topBadge" class="badge">\u25CF</span>
    </header>

    <!-- ================= CONTENT ================= -->
    <main id="content">


      <!-- ========== FACEBOOK AUTO POST ========== -->
      <section id="sec-fb" class="section active">
        <div class="banner fb-banner">
          <div class="banner-title">Facebook Auto Post</div>
          <div class="banner-sub">Page pe automatic video upload</div>
        </div>
        <div class="sp14"></div>

        <div class="card">
          <div id="fbPage" class="status-title amber">Page connect nahi hai</div>
          <div class="pills">
            <span id="fbPill" class="pill gray">RUKA</span>
            <span class="grow"></span>
            <span id="fbNext" class="small muted">Next: \u2014</span>
          </div>
          <div class="sp8"></div>
          <div id="fbCount" class="small muted">Videos 0   \u2022   Uploaded 0   \u2022   Reel</div>
          <div id="fbSource" class="small muted"></div>
        </div>
        <div class="sp12"></div>

        <button id="fbStart" class="btn btn-start green">\u25B6\uFE0F  START</button>
        <div class="sp10"></div>

        <div class="row gap10 source-row">
          <button id="fbFolder" class="btn ghost h46">\u{1F4C1} Folder</button>
          <button id="fbUrl" class="btn ghost h46">\u{1F517} URL</button>
          <button id="fbReset" class="btn ghost h46">\u{1F504} Reset</button>
        </div>
        <div class="sp8"></div>
        <div class="label muted">Queue order \u2014 kaunsa video pehle post ho</div>
        <div id="fbOrderRow" class="opt-row">
          <button class="btn opt" data-order="oldest">Start se (pehla)</button>
          <button class="btn opt" data-order="newest">Last se (naya)</button>
        </div>
        <div class="sp14"></div>

        <div id="fbSetup" class="card">
          <div class="card-title">Page connect karo</div>
          <div class="card-desc">Ek hi baar. App ID, App Secret aur User Token daalo, phir Page chuno.</div>
          <div class="sp10"></div>
          <input id="fbAppId" class="input" placeholder="App ID" autocomplete="off" spellcheck="false">
          <input id="fbAppSecret" class="input" type="password" placeholder="App Secret" autocomplete="off">
          <input id="fbUserToken" class="input" placeholder="User Access Token" autocomplete="off" spellcheck="false">
          <button id="fbConnect" class="btn primary blue h52 mb10">\u{1F511} Connect Page</button>
        </div>

        <div id="fbConnected" class="card hidden">
          <div class="label muted">Connected Page</div>
          <button id="fbChange" class="btn ghost h44">Page badlo / naya token</button>
        </div>
        <div class="sp12"></div>

        <div class="card">
          <div class="card-title">Advanced</div>
          <div class="sp8"></div>
          <div class="label muted">Interval (ghante)</div>
          <input id="fbHours" class="input" inputmode="decimal" placeholder="5" autocomplete="off">
          <div class="label muted">Max caption length (0 = no limit, Reel ke liye 2100)</div>
          <input id="fbMax" class="input" inputmode="numeric" placeholder="2100" autocomplete="off">
          <label class="check">
            <input type="checkbox" id="fbReel">
            <span>Reel ke roop me post karo (OFF = normal video)</span>
          </label>
          <div id="fbHint" class="hint">Bundled hashtags: 0 (top 4 viral)</div>
          <button id="fbSave" class="btn primary slate h46 mb10">\u{1F4BE} Save</button>
        </div>
        <div class="sp12"></div>

        <div class="card">
          <div class="card-title">Activity</div>
          <div class="sp6"></div>
          <pre id="fbLog" class="log-pre">Abhi tak kuch nahi.</pre>
          <div class="sp8"></div>
          <button id="fbFullLogs" class="btn ghost h44">\u{1F9FE} Full logs (ACS / file)</button>
        </div>
      </section>

      <!-- ========== YOUTUBE SHORT CLIP ========== -->
      <section id="sec-yt" class="section">
        <div class="banner ytclip-banner">
          <div class="banner-title">\u25B6  YouTube Short Clip</div>
          <div class="banner-sub">Link \u2192 length + count \u2192 START \u2192 viral clips</div>
        </div>
        <div class="sp14"></div>

        <div class="card">
          <div class="card-title-sm">YouTube link</div>
          <div class="card-desc fs11">Long video ka link paste karo, length aur count choose karo, phir START dabao.</div>
          <div class="sp10"></div>
          <input id="clipUrl" class="input" placeholder="https://youtube.com/watch?v=\u2026" autocomplete="off" spellcheck="false">
          <div class="label muted">Clip length (seconds)</div>
          <div id="clipSecRow" class="opt-row">
            <button class="btn opt" data-sec="10">10s</button>
            <button class="btn opt" data-sec="20">20s</button>
            <button class="btn opt" data-sec="30">30s</button>
            <button class="btn opt" data-sec="50">50s</button>
          </div>
          <div class="sp8"></div>
          <div class="label muted">How many clips</div>
          <div id="clipCntRow" class="opt-row">
            <button class="btn opt" data-cnt="1">1 clip</button>
            <button class="btn opt" data-cnt="2">2 clips</button>
            <button class="btn opt" data-cnt="3">3 clips</button>
          </div>
          <div class="sp10"></div>
          <button id="clipStart" class="btn clip-start">\u25B6  START</button>
        </div>
        <div class="sp12"></div>

        <div class="card">
          <div id="clipStatus" class="clip-status muted">Link paste karo \u2192 length + count choose karo \u2192 START.</div>
        </div>
        <div class="sp12"></div>

        <div class="card">
          <div class="card-title-sm">Tayyar Shorts</div>
          <div class="sp6"></div>
          <div id="clipList">
            <div class="clip-empty">Abhi kuch nahi.</div>
          </div>
        </div>
        <div class="sp12"></div>

        <div class="note">\u{1F4BE} Save \u2192 Download/shortclip/
\u25B6 Play \u2192 yahin dekho
Transform: pitch +6.5%, noise floor, crop 10%, colour grade, 2% shift
\u2713 Temp files auto-delete</div>
      </section>

      <!-- ========== YOUTUBE AUTO POST ========== -->
      <section id="sec-yt-auto" class="section">
        <div class="banner ytauto-banner">
          <div class="banner-title">\u{1F4FA}  YouTube Auto Post</div>
          <div class="banner-sub">Channel pe automatic video upload</div>
        </div>
        <div class="sp14"></div>

        <div class="card">
          <div id="ytChannel" class="status-title amber">Channel connect nahi hai</div>
          <div class="pills">
            <span id="ytPill" class="pill gray">RUKA</span>
            <span class="grow"></span>
            <span id="ytNext" class="small muted">Next: \u2014</span>
          </div>
          <div class="sp8"></div>
          <div id="ytCount" class="small muted">Videos 0  \xB7  Uploaded 0  \xB7  public  \xB7  Shorts</div>
          <div id="ytSource" class="small muted"></div>
        </div>
        <div class="sp12"></div>

        <button id="ytStart" class="btn btn-start yt-start green">\u25B6  START</button>
        <div class="sp10"></div>

        <div class="row gap10 source-row">
          <button id="ytFolder" class="btn ghost h46">\u{1F4C1} Folder</button>
          <button id="ytUrl" class="btn ghost h46">\u{1F517} URL</button>
          <button id="ytReset" class="btn ghost h46">\u{1F504} Reset</button>
        </div>
        <div class="sp8"></div>
        <div class="label muted">Queue order \u2014 kaunsa video pehle post ho</div>
        <div id="ytOrderRow" class="opt-row">
          <button class="btn opt" data-order="oldest">Start se (pehla)</button>
          <button class="btn opt" data-order="newest">Last se (naya)</button>
        </div>
        <div class="sp14"></div>

        <div id="ytSetup" class="card">
          <div class="card-title">Channel connect karo</div>
          <div class="card-desc">Ek baar. OAuth Client ID, Client Secret aur Refresh Token daalo, phir Connect dabao.</div>
          <div class="sp10"></div>
          <input id="ytClientId" class="input" placeholder="OAuth Client ID" autocomplete="off" spellcheck="false">
          <input id="ytClientSecret" class="input" type="password" placeholder="OAuth Client Secret" autocomplete="off">
          <input id="ytRefreshToken" class="input" placeholder="Refresh Token" autocomplete="off" spellcheck="false">
          <button id="ytConnect" class="btn primary red h52 mb10">\u{1F511} Connect Channel</button>
        </div>

        <div id="ytConnected" class="card hidden">
          <div class="label muted">Connected Channel</div>
          <button id="ytChange" class="btn ghost h44">Channel badlo / naya token</button>
        </div>
        <div class="sp12"></div>

        <div class="card">
          <div class="card-title">Advanced</div>
          <div class="sp8"></div>
          <div class="label muted">Interval (ghante)</div>
          <input id="ytHours" class="input" inputmode="decimal" placeholder="5" autocomplete="off">
          <div class="label muted">Privacy</div>
          <div id="ytPrivacyRow" class="opt-row privacy-row mb10">
            <button class="btn opt" data-privacy="public">Public</button>
            <button class="btn opt" data-privacy="unlisted">Unlisted</button>
            <button class="btn opt" data-privacy="private">Private</button>
          </div>
          <label class="check">
            <input type="checkbox" id="ytShorts">
            <span>Shorts mode (#Shorts title/desc me add hoga)</span>
          </label>
          <div id="ytHint" class="hint">Caption ke neeche 3-4 top viral tags auto lagenge</div>
          <button id="ytSave" class="btn primary slate h46 mb10">\u{1F4BE} Save</button>
        </div>
        <div class="sp12"></div>

        <div class="card">
          <div class="card-title">Activity</div>
          <div class="sp6"></div>
          <pre id="ytLog" class="log-pre">Abhi tak koi YT activity nahi.</pre>
        </div>
      </section>
    </main>

    <!-- ================= DRAWER ================= -->
    <div id="drawer" class="overlay hidden">
      <div id="drawerScrim" class="scrim"></div>
      <aside id="drawerPanel" class="drawer-panel">
        <div class="drawer-head">
          <div class="drawer-head-title">ReelPost Pro</div>
          <div class="drawer-head-sub">Facebook + YouTube Studio</div>
        </div>
        <div class="drawer-label">SECTIONS</div>
        <div class="drawer-menu">
          <button id="menuFb" class="menu-item" data-target="fb">
            <span class="menu-icon">\u{1F4D8}</span>
            <span class="menu-text">
              <span class="menu-title">Facebook Auto Post</span>
              <span class="menu-sub">Page pe automatic video upload</span>
            </span>
            <span class="menu-dot" style="background:#1877F2"></span>
          </button>
          <button id="menuYt" class="menu-item" data-target="yt">
            <span class="menu-icon">\u25B6\uFE0F</span>
            <span class="menu-text">
              <span class="menu-title">YouTube Short Clip</span>
              <span class="menu-sub">Long video se viral Shorts</span>
            </span>
            <span class="menu-dot" style="background:#DC2626"></span>
          </button>
          <button id="menuYtAuto" class="menu-item" data-target="ytAuto">
            <span class="menu-icon">\u{1F4FA}</span>
            <span class="menu-text">
              <span class="menu-title">YouTube Auto Post</span>
              <span class="menu-sub">Channel pe automatic video upload</span>
            </span>
            <span class="menu-dot" style="background:#DC2626"></span>
          </button>
        </div>
        <div class="drawer-label second">TOOLS</div>
        <div class="drawer-menu">
          <button id="menuLogs" class="menu-item">
            <span class="menu-icon">\u{1F9FE}</span>
            <span class="menu-text">
              <span class="menu-title">Logs</span>
              <span class="menu-sub">App log + ACS Log Reader</span>
            </span>
            <span class="menu-dot" style="background:#0EA5E9"></span>
          </button>
        </div>
        <div class="drawer-filler"></div>
        <button id="supportBtn" class="support">
          <span class="support-icon">W</span>
          <span class="support-text">
            <span class="support-title">Customer Support</span>
            <span class="support-sub">WhatsApp pe chat karo</span>
          </span>
          <span class="support-arrow">\u2192</span>
        </button>
      </aside>
    </div>

    <!-- ================= LOGS OVERLAY ================= -->
    <div id="logsOverlay" class="logs-overlay hidden">
      <div class="logs-bar">
        <div class="logs-head">
          <div class="logs-title">Logs</div>
          <div id="logsState" class="logs-state"></div>
        </div>
        <button id="logsCopy" class="logs-btn">Copy</button>
        <button id="logsClear" class="logs-btn">Clear</button>
        <button id="logsClose" class="logs-btn logs-x">\u2715</button>
      </div>
      <div id="logsScroll" class="logs-scroll">
        <pre id="logsView" class="logs-view"></pre>
      </div>
      <div id="logsFoot" class="logs-foot"></div>
    </div>
  </div>
</div>
<script src="/app.js" defer></script>
</body>
</html>
` },
  "app.js": { type: "text/javascript; charset=utf-8", text: "(() => {\n  'use strict';\n\n  const $ = (id) => document.getElementById(id);\n\n  let isCloud = false;\n  let loginShown = false;\n\n  // ============================================================ helpers\n\n  async function api(path, opts = {}) {\n    if (loginShown) return { ok: false, unauthorized: true, skipped: true };\n    const init = { method: opts.method || 'GET', headers: {} };\n    if (opts.body !== undefined) {\n      init.headers['Content-Type'] = 'application/json';\n      init.body = JSON.stringify(opts.body);\n    }\n    let res;\n    try {\n      res = await fetch(path, init);\n    } catch (e) {\n      return { ok: false, error: String(e), network: true };\n    }\n    let data = null;\n    try {\n      data = await res.json();\n    } catch {}\n    if (!data || typeof data !== 'object') {\n      data = { ok: false, error: 'HTTP ' + res.status };\n    }\n    if (res.status === 401 || data.unauthorized) {\n      if (path !== '/api/login') showLoginOverlay();\n    }\n    return data;\n  }\n\n  // ============================================================ login (APP_PASSWORD)\n\n  function showLoginOverlay() {\n    if (loginShown) return;\n    loginShown = true;\n    const ov = document.createElement('div');\n    ov.className = 'login-overlay';\n    const box = document.createElement('div');\n    box.className = 'login-box';\n    const title = document.createElement('div');\n    title.className = 'login-title';\n    title.textContent = '\u{1F512} ReelPost Pro';\n    const sub = document.createElement('div');\n    sub.className = 'login-sub';\n    sub.textContent = 'Aage badhne ke liye password daalo.';\n    const input = document.createElement('input');\n    input.type = 'password';\n    input.className = 'login-input';\n    input.placeholder = 'Password';\n    input.autocomplete = 'current-password';\n    const err = document.createElement('div');\n    err.className = 'login-err';\n    const btn = document.createElement('button');\n    btn.type = 'button';\n    btn.className = 'btn primary blue login-btn';\n    btn.textContent = 'Login';\n    box.appendChild(title);\n    box.appendChild(sub);\n    box.appendChild(input);\n    box.appendChild(err);\n    box.appendChild(btn);\n    ov.appendChild(box);\n    document.body.appendChild(ov);\n\n    async function submit() {\n      const pw = input.value;\n      if (!pw) {\n        err.textContent = 'Password daalo';\n        return;\n      }\n      btn.disabled = true;\n      btn.textContent = 'Check ho raha hai\u2026';\n      err.textContent = '';\n      try {\n        const res = await fetch('/api/login', {\n          method: 'POST',\n          headers: { 'Content-Type': 'application/json' },\n          body: JSON.stringify({ password: pw }),\n        });\n        let d = null;\n        try {\n          d = await res.json();\n        } catch {}\n        if (res.ok && d && d.ok) {\n          location.reload();\n          return;\n        }\n        err.textContent = (d && (d.error || d.toast)) || 'Password galat hai';\n      } catch {\n        err.textContent = 'Network error \u2014 dobara try karo';\n      }\n      btn.disabled = false;\n      btn.textContent = 'Login';\n    }\n\n    btn.addEventListener('click', submit);\n    input.addEventListener('keydown', (e) => {\n      if (e.key === 'Enter') submit();\n    });\n    setTimeout(() => {\n      try {\n        input.focus();\n      } catch {}\n    }, 60);\n  }\n\n  function javaDouble(v) {\n    if (!Number.isFinite(v)) return String(v);\n    if (Number.isInteger(v)) return v.toFixed(1);\n    return String(v);\n  }\n\n  // ============================================================ toast\n\n  let toastTimer = null;\n  let toastEl = null;\n\n  function toast(msg, isLong = true) {\n    if (!msg) return;\n    if (toastEl) {\n      toastEl.remove();\n      toastEl = null;\n    }\n    if (toastTimer) {\n      clearTimeout(toastTimer);\n      toastTimer = null;\n    }\n    const el = document.createElement('div');\n    el.className = 'toast';\n    el.textContent = msg;\n    $('phone').appendChild(el);\n    toastEl = el;\n    toastTimer = setTimeout(() => {\n      if (toastEl === el) {\n        el.remove();\n        toastEl = null;\n      }\n    }, isLong ? 3200 : 2000);\n  }\n\n  // ============================================================ dialogs\n\n  const dialogs = [];\n  let zTop = 1000;\n\n  function openDialog(spec) {\n    const overlay = document.createElement('div');\n    overlay.className = 'modal-overlay';\n    overlay.style.zIndex = String(++zTop);\n    const box = document.createElement('div');\n    box.className = 'dialog';\n    overlay.appendChild(box);\n    $('phone').appendChild(overlay);\n\n    let closed = false;\n    const close = () => {\n      if (closed) return;\n      closed = true;\n      overlay.remove();\n      const i = dialogs.indexOf(handle);\n      if (i >= 0) dialogs.splice(i, 1);\n      if (spec.onClose) {\n        try {\n          spec.onClose();\n        } catch {}\n      }\n    };\n    const handle = { close, overlay };\n    dialogs.push(handle);\n    overlay.addEventListener('mousedown', (e) => {\n      if (e.target === overlay) close();\n    });\n    spec.render(box, close);\n    return handle;\n  }\n\n  function showMessageDialog(title, message, positive = 'OK') {\n    return openDialog({\n      render(box, close) {\n        const t = document.createElement('div');\n        t.className = 'dialog-title';\n        t.textContent = title;\n        box.appendChild(t);\n        const m = document.createElement('div');\n        m.className = 'dialog-msg';\n        m.textContent = message;\n        box.appendChild(m);\n        const actions = document.createElement('div');\n        actions.className = 'dialog-actions';\n        const ok = document.createElement('button');\n        ok.className = 'dialog-btn';\n        ok.textContent = positive;\n        ok.addEventListener('click', close);\n        actions.appendChild(ok);\n        box.appendChild(actions);\n      },\n    });\n  }\n\n  function fbPermissionDialog(missing) {\n    const miss = missing.map((p) => '\u2022 ' + p).join('\\n') + '\\n';\n    return showMessageDialog(\n      '\u26A0\uFE0F Permission missing',\n      miss + \"\\nGraph Explorer me ye add karke 'Generate Access Token' DOBARA dabao, phir naya token daalo.\",\n    );\n  }\n\n  function showPagePicker(pages) {\n    openDialog({\n      render(box, close) {\n        const t = document.createElement('div');\n        t.className = 'dialog-title';\n        t.textContent = 'Page chuno';\n        box.appendChild(t);\n        const list = document.createElement('div');\n        list.className = 'dialog-list';\n        for (const p of pages) {\n          const b = document.createElement('button');\n          b.className = 'dialog-item';\n          b.textContent = p.name;\n          b.addEventListener('click', async () => {\n            close();\n            const r = await api('/api/fb/select-page', { method: 'POST', body: { page: p } });\n            if (r.state) applyState(r.state);\n            if (r.toast) toast(r.toast, true);\n          });\n          list.appendChild(b);\n        }\n        box.appendChild(list);\n        const actions = document.createElement('div');\n        actions.className = 'dialog-actions';\n        const cancel = document.createElement('button');\n        cancel.className = 'dialog-btn';\n        cancel.textContent = 'Cancel';\n        cancel.addEventListener('click', close);\n        actions.appendChild(cancel);\n        box.appendChild(actions);\n      },\n    });\n  }\n\n  function openPlayDialog(cl) {\n    if (!cl || !cl.exists) {\n      toast('File nahi mili', true);\n      return;\n    }\n    let videoEl = null;\n    openDialog({\n      render(box, close) {\n        box.classList.add('play-dialog');\n        const t = document.createElement('div');\n        t.className = 'dialog-title';\n        t.textContent = cl.label;\n        box.appendChild(t);\n        const wrap = document.createElement('div');\n        wrap.className = 'video-wrap';\n        videoEl = document.createElement('video');\n        videoEl.controls = true;\n        videoEl.autoplay = true;\n        videoEl.loop = true;\n        videoEl.playsInline = true;\n        videoEl.setAttribute('playsinline', '');\n        videoEl.setAttribute('webkit-playsinline', '');\n        videoEl.src = `/api/clip/file/${cl.index}?v=${Date.now()}`;\n        wrap.appendChild(videoEl);\n        box.appendChild(wrap);\n        const actions = document.createElement('div');\n        actions.className = 'dialog-actions';\n        const btn = document.createElement('button');\n        btn.className = 'dialog-btn';\n        btn.textContent = 'Band karo';\n        btn.addEventListener('click', close);\n        actions.appendChild(btn);\n        box.appendChild(actions);\n        const p = videoEl.play();\n        if (p && p.catch) p.catch(() => {});\n      },\n      onClose() {\n        if (videoEl) {\n          try {\n            videoEl.pause();\n            videoEl.removeAttribute('src');\n            videoEl.load();\n          } catch {}\n        }\n      },\n    });\n  }\n\n  // ============================================================ state\n\n  let state = null;\n  let fieldsFilled = false;\n\n  function setPill(el, active) {\n    el.textContent = active ? 'CHALU' : 'RUKA';\n    el.className = 'pill ' + (active ? 'green' : 'gray');\n  }\n\n  function paintPrivacy() {\n    const cur = state && state.ytPrivacy ? state.ytPrivacy : 'public';\n    for (const b of document.querySelectorAll('#ytPrivacyRow .opt')) {\n      b.classList.toggle('selected', b.dataset.privacy === cur);\n    }\n  }\n\n  function paintOrder() {\n    const fo = state && state.fbOrder === 'newest' ? 'newest' : 'oldest';\n    const yo = state && state.ytOrder === 'newest' ? 'newest' : 'oldest';\n    for (const b of document.querySelectorAll('#fbOrderRow .opt')) {\n      b.classList.toggle('selected', b.dataset.order === fo);\n    }\n    for (const b of document.querySelectorAll('#ytOrderRow .opt')) {\n      b.classList.toggle('selected', b.dataset.order === yo);\n    }\n  }\n\n  function applyState(st) {\n    if (!st) return;\n    state = st;\n\n    if (!fieldsFilled) {\n      fieldsFilled = true;\n      $('fbHours').value = javaDouble(st.intervalMin / 60);\n      $('fbMax').value = String(st.maxCaption);\n      $('fbReel').checked = !!st.reelMode;\n      $('ytHours').value = javaDouble(st.intervalMin / 60);\n      $('ytShorts').checked = !!st.ytShortsMode;\n    }\n\n    // ---- Facebook\n    const cfg = !!st.configured;\n    $('fbSetup').classList.toggle('hidden', cfg);\n    $('fbConnected').classList.toggle('hidden', !cfg);\n    const pageEl = $('fbPage');\n    if (cfg) {\n      pageEl.textContent = st.pageName || ('Page ' + st.pageId);\n      pageEl.className = 'status-title green';\n    } else {\n      pageEl.textContent = 'Page connect nahi hai';\n      pageEl.className = 'status-title amber';\n    }\n    setPill($('fbPill'), !!st.active);\n    $('fbNext').textContent = st.active ? ('Next: ' + st.nextAtText) : 'Next: \u2014';\n    $('fbCount').textContent = 'Videos ' + st.videosCount + '   \u2022   Uploaded ' + st.postedCount\n      + '   \u2022   ' + (st.reelMode ? 'Reel' : 'Video');\n    $('fbSource').textContent = st.folderName ? ('Source: ' + st.folderName) : 'Source: koi nahi \u2014 Folder, upload ya URL chuno';\n    const fs = $('fbStart');\n    fs.textContent = st.active ? '\u23F8  STOP' : '\u25B6\uFE0F  START';\n    fs.className = 'btn btn-start ' + (st.active ? 'red' : 'green');\n    $('topBadge').classList.toggle('on', !!st.active);\n    $('fbHint').textContent = 'Bundled hashtags: ' + st.tagCount + ' (top 4 viral)';\n    $('fbLog').textContent = st.fbLogText || 'Abhi tak kuch nahi.';\n\n    // ---- YouTube Auto Post\n    const ycfg = !!st.ytConfigured;\n    $('ytSetup').classList.toggle('hidden', ycfg);\n    $('ytConnected').classList.toggle('hidden', !ycfg);\n    const chEl = $('ytChannel');\n    if (ycfg) {\n      chEl.textContent = st.ytChannelName || st.ytChannelId;\n      chEl.className = 'status-title green';\n    } else {\n      chEl.textContent = 'Channel connect nahi hai';\n      chEl.className = 'status-title amber';\n    }\n    setPill($('ytPill'), !!st.ytActive);\n    $('ytNext').textContent = st.ytActive ? ('Next: ' + st.ytNextAtText) : 'Next: \u2014';\n    $('ytCount').textContent = 'Videos ' + st.ytVideosCount + '  \xB7  Uploaded ' + st.ytPostedCount\n      + '  \xB7  ' + (st.ytPrivacy || 'public') + '  \xB7  ' + (st.ytShortsMode ? 'Shorts' : 'Normal');\n    $('ytSource').textContent = st.ytFolderName ? ('Source: ' + st.ytFolderName) : 'Source: koi nahi \u2014 Folder, upload ya URL chuno';\n    const ys = $('ytStart');\n    ys.textContent = st.ytActive ? '\u23F8  STOP' : '\u25B6  START';\n    ys.className = 'btn btn-start yt-start ' + (st.ytActive ? 'red' : 'green');\n    $('ytHint').textContent = 'Caption ke neeche 3-4 top viral tags auto lagenge';\n    $('ytLog').textContent = st.ytLogText || 'Abhi tak koi YT activity nahi.';\n    paintPrivacy();\n    paintOrder();\n  }\n\n  let cloudButtonsPainted = false;\n\n  function paintCloudUi() {\n    if (!isCloud || cloudButtonsPainted) return;\n    cloudButtonsPainted = true;\n    try {\n      $('fbFolder').textContent = '\u2601\uFE0F Upload videos';\n      $('ytFolder').textContent = '\u2601\uFE0F Upload videos';\n    } catch {}\n  }\n\n  async function refreshState(resume = false) {\n    const r = await api('/api/state' + (resume ? '?resume=1' : ''));\n    if (r && typeof r.cloud === 'boolean' && r.cloud) {\n      isCloud = true;\n      paintCloudUi();\n    }\n    if (r && r.state) applyState(r.state);\n  }\n\n  // ============================================================ navigation\n\n  let section = 'fb';\n  let drawerOpen = false;\n  let drawerHideTimer = null;\n\n  const SECTION_TITLES = {\n    fb: 'Facebook Auto Post',\n    yt: 'YouTube Short Clip',\n    ytAuto: 'YouTube Auto Post',\n  };\n\n  function paintMenu() {\n    $('menuFb').className = 'menu-item' + (section === 'fb' ? ' active-fb' : '');\n    $('menuYt').className = 'menu-item' + (section === 'yt' ? ' active-yt' : '');\n    $('menuYtAuto').className = 'menu-item' + (section === 'ytAuto' ? ' active-yt' : '');\n  }\n\n  function selectSection(target) {\n    section = target;\n    $('sec-fb').classList.toggle('active', target === 'fb');\n    $('sec-yt').classList.toggle('active', target === 'yt');\n    $('sec-yt-auto').classList.toggle('active', target === 'ytAuto');\n    $('topSub').textContent = SECTION_TITLES[target] || '';\n    paintMenu();\n    if (target === 'fb') refreshState(false);\n    if (target === 'ytAuto') refreshState(false);\n  }\n\n  function openDrawer() {\n    if (drawerOpen) return;\n    drawerOpen = true;\n    if (drawerHideTimer) {\n      clearTimeout(drawerHideTimer);\n      drawerHideTimer = null;\n    }\n    paintMenu();\n    const d = $('drawer');\n    d.classList.remove('hidden');\n    d.classList.remove('open');\n    void d.offsetWidth;\n    d.classList.add('open');\n  }\n\n  function closeDrawer() {\n    if (!drawerOpen) return;\n    drawerOpen = false;\n    const d = $('drawer');\n    d.classList.remove('open');\n    drawerHideTimer = setTimeout(() => {\n      if (!drawerOpen) d.classList.add('hidden');\n    }, 210);\n  }\n\n  function openWhatsApp() {\n    const url = 'https://wa.me/919026124611?text='\n      + encodeURIComponent('Hi, I need help with ReelPost Pro');\n    let w = null;\n    try {\n      w = window.open(url, '_blank');\n    } catch {}\n    if (w) {\n      try {\n        w.opener = null;\n      } catch {}\n    } else {\n      toast('WhatsApp nahi mila', false);\n    }\n  }\n\n  // ============================================================ logs overlay\n\n  let logsOpen = false;\n  let logsTimer = null;\n  let lastLogsRaw = '';\n\n  async function fetchLogs() {\n    const r = await api('/api/logs');\n    if (!r || !r.ok) return;\n    const text = r.text || '';\n    lastLogsRaw = text;\n    $('logsView').textContent = text.length === 0\n      ? 'Abhi koi log nahi. Kuch action karo (START, Folder, Connect).'\n      : text;\n    $('logsState').textContent = 'logcat tag: ' + r.tag + '  \xB7  ' + r.size + ' lines';\n    $('logsFoot').textContent = 'File: ' + r.file\n      + '\\nACS Log Reader: tag ' + r.tag + ' automatic dikhega.';\n    const sc = $('logsScroll');\n    sc.scrollTop = sc.scrollHeight;\n  }\n\n  function showLogs() {\n    if (logsOpen) return;\n    logsOpen = true;\n    $('logsOverlay').classList.remove('hidden');\n    $('logsView').textContent = '';\n    api('/api/logs/open', { method: 'POST' });\n    fetchLogs();\n    logsTimer = setInterval(fetchLogs, 1500);\n  }\n\n  function hideLogs() {\n    if (!logsOpen) return;\n    logsOpen = false;\n    if (logsTimer) {\n      clearInterval(logsTimer);\n      logsTimer = null;\n    }\n    $('logsOverlay').classList.add('hidden');\n  }\n\n  async function copyLogs() {\n    const text = lastLogsRaw || '';\n    let ok = false;\n    try {\n      if (navigator.clipboard && navigator.clipboard.writeText) {\n        await navigator.clipboard.writeText(text);\n        ok = true;\n      }\n    } catch {}\n    if (!ok) {\n      try {\n        const ta = document.createElement('textarea');\n        ta.value = text;\n        ta.style.position = 'fixed';\n        ta.style.opacity = '0';\n        $('phone').appendChild(ta);\n        ta.select();\n        ok = document.execCommand('copy');\n        ta.remove();\n      } catch {\n        ok = false;\n      }\n    }\n    if (ok) toast('Log copy ho gaya', false);\n  }\n\n  async function clearLogs() {\n    await api('/api/logs/clear', { method: 'POST' });\n    lastLogsRaw = '';\n    $('logsView').textContent = 'Log clear ho gaya.';\n  }\n\n  // ============================================================ cloud upload\n\n  function safeUploadName(name) {\n    let base = String(name || 'video.mp4').replace(/^.*[\\\\/]/, '');\n    const dot = base.lastIndexOf('.');\n    let stem = dot > 0 ? base.slice(0, dot) : base;\n    let ext = dot > 0 ? base.slice(dot) : '';\n    stem = stem.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');\n    ext = ext.replace(/[^A-Za-z0-9.]+/g, '');\n    if (!stem) stem = 'video';\n    if (stem.length > 80) stem = stem.slice(0, 80);\n    if (ext.length > 12) ext = ext.slice(0, 12);\n    return stem + ext;\n  }\n\n  function openCloudUpload(mode) {\n    let uploading = false;\n    openDialog({\n      render(box, close) {\n        box.classList.add('picker-dialog', 'upload-dialog');\n        const t = document.createElement('div');\n        t.className = 'dialog-title';\n        t.textContent = '\u2601\uFE0F Videos upload karo';\n        box.appendChild(t);\n        const sub = document.createElement('div');\n        sub.className = 'picker-sub';\n        sub.textContent = (mode === 'yt' ? 'YouTube Auto Post' : 'Facebook Auto Post')\n          + ' ke liye videos chuno (mp4/mov). Upload ke baad queue me add ho jayengi.';\n        box.appendChild(sub);\n\n        const listEl = document.createElement('div');\n        listEl.className = 'picker-list upload-list';\n        box.appendChild(listEl);\n\n        function msg(text) {\n          listEl.innerHTML = '';\n          const d = document.createElement('div');\n          d.className = 'picker-msg';\n          d.textContent = text;\n          listEl.appendChild(d);\n        }\n        msg('Abhi koi video select nahi ki.');\n\n        const fileInput = document.createElement('input');\n        fileInput.type = 'file';\n        fileInput.accept = 'video/*,.mp4,.mov,.mkv,.webm,.m4v';\n        fileInput.multiple = true;\n        fileInput.style.display = 'none';\n        box.appendChild(fileInput);\n\n        const actions = document.createElement('div');\n        actions.className = 'picker-actions';\n        box.appendChild(actions);\n        const chooseBtn = document.createElement('button');\n        chooseBtn.className = 'btn primary blue';\n        chooseBtn.textContent = '\u{1F3AC} Videos chuno';\n        const cancelBtn = document.createElement('button');\n        cancelBtn.className = 'btn ghost';\n        cancelBtn.textContent = 'Cancel';\n        actions.appendChild(chooseBtn);\n        actions.appendChild(cancelBtn);\n        cancelBtn.addEventListener('click', close);\n        chooseBtn.addEventListener('click', () => {\n          if (uploading) return;\n          fileInput.value = '';\n          fileInput.click();\n        });\n\n        function addRow(name) {\n          const rowEl = document.createElement('div');\n          rowEl.className = 'upload-row';\n          const nm = document.createElement('div');\n          nm.className = 'upload-name';\n          nm.textContent = name;\n          const barWrap = document.createElement('div');\n          barWrap.className = 'upload-bar-wrap';\n          const bar = document.createElement('div');\n          bar.className = 'upload-bar';\n          bar.style.width = '0%';\n          barWrap.appendChild(bar);\n          const st = document.createElement('div');\n          st.className = 'upload-state';\n          st.textContent = '0%';\n          rowEl.appendChild(nm);\n          rowEl.appendChild(barWrap);\n          rowEl.appendChild(st);\n          listEl.appendChild(rowEl);\n          return { rowEl, bar, st };\n        }\n\n        fileInput.addEventListener('change', async () => {\n          const files = Array.from(fileInput.files || []);\n          if (!files.length || uploading) return;\n          uploading = true;\n          chooseBtn.disabled = true;\n          cancelBtn.disabled = true;\n          listEl.innerHTML = '';\n          let mod = null;\n          try {\n            mod = await import('/vendor/blob-client.js');\n          } catch (e) {\n            msg('Upload client load nahi hua: ' + (e && e.message ? e.message : e));\n            uploading = false;\n            chooseBtn.disabled = false;\n            cancelBtn.disabled = false;\n            return;\n          }\n          const uploaded = [];\n          const batch = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);\n          for (const f of files) {\n            const rowRef = addRow(f.name + '  (' + Math.max(1, Math.round(f.size / (1024 * 1024))) + ' MB)');\n            try {\n              const pathname = 'reelpost/library/' + batch + '/' + safeUploadName(f.name);\n              const blob = await mod.upload(pathname, f, {\n                access: 'private',\n                handleUploadUrl: '/api/upload',\n                multipart: f.size > 5 * 1024 * 1024,\n                onUploadProgress: (ev) => {\n                  const pct = ev && typeof ev.percentage === 'number' ? Math.max(0, Math.min(100, ev.percentage)) : 0;\n                  rowRef.bar.style.width = pct + '%';\n                  rowRef.st.textContent = Math.round(pct) + '%';\n                },\n              });\n              rowRef.bar.style.width = '100%';\n              rowRef.st.textContent = '\u2713 ho gaya';\n              rowRef.rowEl.classList.add('done');\n              uploaded.push({ pathname: (blob && blob.pathname) || pathname, name: f.name });\n            } catch (e) {\n              rowRef.st.textContent = '\u2717 fail: ' + (e && e.message ? e.message : String(e));\n              rowRef.rowEl.classList.add('fail');\n            }\n          }\n          if (!uploaded.length) {\n            toast('Koi video upload nahi hui \u2014 dobara try karo', true);\n            uploading = false;\n            chooseBtn.disabled = false;\n            cancelBtn.disabled = false;\n            return;\n          }\n          const r = await api('/api/library/add', { method: 'POST', body: { mode, files: uploaded } });\n          if (r && r.state) applyState(r.state);\n          uploading = false;\n          close();\n          if (r && r.toast) toast(r.toast, true);\n          else if (r && r.ok === false) toast(r.error || 'Library me add nahi hua', true);\n          else toast(uploaded.length + ' video upload ho gayi', true);\n        });\n      },\n    });\n  }\n\n  // ============================================================ folder picker\n\n  function openFolderPicker(mode) {\n    if (isCloud) {\n      openCloudUpload(mode);\n      return;\n    }\n    let cur = '';\n    let parent = null;\n    let loading = false;\n\n    openDialog({\n      render(box, close) {\n        box.classList.add('picker-dialog');\n        const t = document.createElement('div');\n        t.className = 'dialog-title';\n        t.textContent = 'Folder chuno';\n        box.appendChild(t);\n        const sub = document.createElement('div');\n        sub.className = 'picker-sub';\n        sub.textContent = 'Videos wale folder pe jao, phir \"Ye folder chuno\" dabao.';\n        box.appendChild(sub);\n        const pathEl = document.createElement('div');\n        pathEl.className = 'picker-path';\n        box.appendChild(pathEl);\n        const listEl = document.createElement('div');\n        listEl.className = 'picker-list';\n        box.appendChild(listEl);\n        const actions = document.createElement('div');\n        actions.className = 'picker-actions';\n        box.appendChild(actions);\n\n        const upBtn = document.createElement('button');\n        upBtn.className = 'btn ghost';\n        upBtn.textContent = '\u2B06 Upar';\n        const cancelBtn = document.createElement('button');\n        cancelBtn.className = 'btn ghost';\n        cancelBtn.textContent = 'Cancel';\n        const chooseBtn = document.createElement('button');\n        chooseBtn.className = 'btn primary blue';\n        chooseBtn.textContent = '\u{1F4C1} Ye folder chuno';\n        actions.appendChild(upBtn);\n        actions.appendChild(cancelBtn);\n        actions.appendChild(chooseBtn);\n        cancelBtn.addEventListener('click', close);\n\n        function msg(text) {\n          listEl.innerHTML = '';\n          const d = document.createElement('div');\n          d.className = 'picker-msg';\n          d.textContent = text;\n          listEl.appendChild(d);\n        }\n\n        function row(icon, name, isVideo, onClick) {\n          const b = document.createElement('button');\n          b.className = 'picker-row' + (isVideo ? ' video' : '');\n          const ic = document.createElement('span');\n          ic.className = 'ico';\n          ic.textContent = icon;\n          const nm = document.createElement('span');\n          nm.className = 'nm';\n          nm.textContent = name;\n          b.appendChild(ic);\n          b.appendChild(nm);\n          if (onClick) b.addEventListener('click', onClick);\n          listEl.appendChild(b);\n        }\n\n        async function load(path) {\n          if (loading) return;\n          loading = true;\n          msg('Loading\u2026');\n          chooseBtn.disabled = true;\n          const r = await api('/api/fs/list?path=' + encodeURIComponent(path));\n          loading = false;\n          if (!r || !r.ok) {\n            msg((r && r.error) ? r.error : 'Folder read nahi hua');\n            chooseBtn.disabled = true;\n            return;\n          }\n          cur = r.path || '';\n          parent = r.parent == null ? null : r.parent;\n          pathEl.textContent = cur || 'Drives';\n          upBtn.disabled = parent === null;\n          chooseBtn.disabled = cur === '';\n          listEl.innerHTML = '';\n          if (r.dirs && r.dirs.length) {\n            for (const d of r.dirs) {\n              row('\u{1F4C1}', d.name, false, () => load(d.path));\n            }\n          }\n          if (r.videos && r.videos.length) {\n            for (const v of r.videos) row('\u{1F3AC}', v, true, null);\n          }\n          if ((!r.dirs || !r.dirs.length) && (!r.videos || !r.videos.length)) {\n            msg('Is folder me koi subfolder ya video nahi.');\n          }\n        }\n\n        upBtn.addEventListener('click', () => {\n          if (parent !== null) load(parent);\n        });\n\n        chooseBtn.addEventListener('click', async () => {\n          if (cur === '') return;\n          const chosen = cur;\n          chooseBtn.disabled = true;\n          chooseBtn.textContent = 'Scan ho raha hai\u2026';\n          const endpoint = mode === 'yt' ? '/api/yt/folder' : '/api/fb/folder';\n          const r = await api(endpoint, { method: 'POST', body: { path: chosen } });\n          close();\n          if (r.state) applyState(r.state);\n          if (r.toast) toast(r.toast, true);\n        });\n\n        load('');\n      },\n    });\n  }\n\n  // ============================================================ URL source\n\n  function openUrlDialog(mode) {\n    const label = mode === 'yt' ? 'YouTube Auto Post' : 'Facebook Auto Post';\n    const saved = state ? (mode === 'yt' ? state.ytUrlSource : state.fbUrlSource) : '';\n    let scanning = false;\n    openDialog({\n      render(box, close) {\n        box.classList.add('picker-dialog', 'upload-dialog');\n        const t = document.createElement('div');\n        t.className = 'dialog-title';\n        t.textContent = '\u{1F517} URL Video Source';\n        box.appendChild(t);\n        const sub = document.createElement('div');\n        sub.className = 'picker-sub';\n        sub.textContent = 'YouTube channel link, Facebook page link ya Facebook profile link paste karo. '\n          + 'Source ke saare public videos (Shorts/Reels + long) auto-detect honge aur '\n          + label + ' me timer par ek-ek karke upload honge \u2014 queue order (Start se / Last se) ke hisaab se. '\n          + 'Jo video ek baar post ho gaya wo kabhi dobara upload nahi hoga. Source permanently save rahega jab tak tum khud change na karo. '\n          + 'YouTube link FB ke liye aur FB link YT ke liye bhi chalega (cross-post).';\n        box.appendChild(sub);\n        const input = document.createElement('input');\n        input.className = 'input';\n        input.placeholder = 'https://youtube.com/@channel  ya  https://facebook.com/page';\n        input.autocomplete = 'off';\n        input.spellcheck = false;\n        input.value = saved || '';\n        box.appendChild(input);\n        let cookieEl = null;\n        {\n          const ckLabel = document.createElement('div');\n          ckLabel.className = 'picker-sub';\n          ckLabel.style.cssText = 'padding:10px 2px 4px;text-align:left;font-weight:600;';\n          ckLabel.textContent = 'Facebook cookies (optional \u2014 FB link scan/download ke liye)';\n          box.appendChild(ckLabel);\n          cookieEl = document.createElement('textarea');\n          cookieEl.className = 'input';\n          cookieEl.rows = 3;\n          cookieEl.style.cssText = 'width:100%;min-height:64px;resize:vertical;font-size:12px;line-height:1.35;';\n          cookieEl.placeholder = 'c_user=...; xs=...; datr=...';\n          cookieEl.spellcheck = false;\n          cookieEl.autocomplete = 'off';\n          try { cookieEl.value = localStorage.getItem('rp_fb_cookie') || ''; } catch {}\n          box.appendChild(cookieEl);\n          const ckHelp = document.createElement('div');\n          ckHelp.className = 'picker-msg';\n          ckHelp.style.cssText = 'padding:4px 2px 0;text-align:left;font-size:11px;line-height:1.4;';\n          ckHelp.textContent = 'YouTube link ke liye cookie ki zaroorat nahi. Facebook link (FB page scan ya FB video download) ke liye cookie madad karti hai: computer browser me facebook.com login karo \u2192 F12 (DevTools) \u2192 Network \u2192 koi bhi facebook.com request kholo \u2192 Request Headers me Cookie copy karo (c_user=...; xs=...; datr=...). Yahan paste karke scan karo. Khali chhodne par bhi jitne public videos milenge wo queue me add ho jayenge.';\n          box.appendChild(ckHelp);\n        }\n        const msgEl = document.createElement('div');\n        msgEl.className = 'picker-msg';\n        msgEl.style.cssText = 'padding:8px 2px 4px;text-align:left;';\n        msgEl.textContent = 'Public source hona chahiye. Scan me thoda time lag sakta hai (channel/page me jitne videos hain).';\n        box.appendChild(msgEl);\n        const actions = document.createElement('div');\n        actions.className = 'picker-actions';\n        box.appendChild(actions);\n        const scanBtn = document.createElement('button');\n        scanBtn.className = 'btn primary blue';\n        scanBtn.textContent = '\u{1F50D} Detect & Add videos';\n        const cancelBtn = document.createElement('button');\n        cancelBtn.className = 'btn ghost';\n        cancelBtn.textContent = 'Cancel';\n        actions.appendChild(scanBtn);\n        actions.appendChild(cancelBtn);\n        cancelBtn.addEventListener('click', () => {\n          if (!scanning) close();\n        });\n\n        async function doScan() {\n          if (scanning) return;\n          const url = input.value.trim();\n          if (!url) {\n            msgEl.style.color = '#DC2626';\n            msgEl.textContent = 'Pehle YouTube channel ya Facebook page/profile ka link daalo.';\n            return;\n          }\n          scanning = true;\n          scanBtn.disabled = true;\n          cancelBtn.disabled = true;\n          scanBtn.textContent = '\u23F3 Detect ho raha hai\u2026';\n          msgEl.style.color = '';\n          msgEl.textContent = 'Source ke saare videos dhundh rahe hain\u2026 thoda time lag sakta hai.';\n          let r = null;\n          try {\n            const fbCookie = cookieEl ? cookieEl.value.trim() : '';\n            try {\n              if (fbCookie) localStorage.setItem('rp_fb_cookie', fbCookie);\n              else localStorage.removeItem('rp_fb_cookie');\n            } catch {}\n            r = await api('/api/url/scan', { method: 'POST', body: { mode, url, fbCookie } });\n          } catch (e) {\n            r = { ok: false, toast: e && e.message ? e.message : String(e) };\n          }\n          scanning = false;\n          scanBtn.disabled = false;\n          cancelBtn.disabled = false;\n          scanBtn.textContent = '\u{1F50D} Detect & Add videos';\n          if (!r || r.ok === false) {\n            msgEl.style.color = '#DC2626';\n            msgEl.textContent = (r && (r.toast || r.error)) || 'Scan fail \u2014 link check karke dobara try karo';\n            return;\n          }\n          if (r.state) applyState(r.state);\n          close();\n          if (r.toast) toast(r.toast, true);\n        }\n        scanBtn.addEventListener('click', doScan);\n        input.addEventListener('keydown', (e) => {\n          if (e.key === 'Enter') doScan();\n        });\n        setTimeout(() => {\n          try { input.focus(); } catch {}\n        }, 60);\n      },\n    });\n  }\n\n  // ============================================================ clip studio\n\n  let selectedSec = 30;\n  let selectedCount = 1;\n  let clipBusy = false;\n  let clipClips = [];\n  let clipLastToastSeq = null;\n  let clipPollGen = 0;\n\n  function paintClipOptions() {\n    for (const b of document.querySelectorAll('#clipSecRow .opt')) {\n      b.classList.toggle('selected', parseInt(b.dataset.sec, 10) === selectedSec);\n    }\n    for (const b of document.querySelectorAll('#clipCntRow .opt')) {\n      b.classList.toggle('selected', parseInt(b.dataset.cnt, 10) === selectedCount);\n    }\n  }\n\n  function setClipStatus(text, color) {\n    const el = $('clipStatus');\n    el.textContent = text == null ? '' : String(text);\n    el.className = 'clip-status ' + (color || 'muted');\n  }\n\n  function setClipBusy(b) {\n    clipBusy = !!b;\n    const btn = $('clipStart');\n    btn.disabled = !!b;\n    btn.style.opacity = b ? '0.55' : '1';\n    btn.textContent = b ? '\u23F3 Kaam chal raha hai\u2026' : '\u25B6  START';\n  }\n\n  function renderClipClips() {\n    const list = $('clipList');\n    list.innerHTML = '';\n    if (!clipClips || clipClips.length === 0) {\n      const e = document.createElement('div');\n      e.className = 'clip-empty';\n      e.textContent = 'Abhi kuch nahi.';\n      list.appendChild(e);\n      return;\n    }\n    for (const cl of clipClips) {\n      const rowEl = document.createElement('div');\n      rowEl.className = 'clip-row';\n      const title = document.createElement('div');\n      title.className = 'clip-title';\n      title.textContent = cl.label;\n      rowEl.appendChild(title);\n      const sub = document.createElement('div');\n      sub.className = 'clip-sub';\n      sub.textContent = cl.range + '  \xB7  ' + (cl.vertical ? 'vertical \u2713' : 'horizontal')\n        + (cl.saved ? '  \xB7  saved \u2713' : '');\n      rowEl.appendChild(sub);\n      const btns = document.createElement('div');\n      btns.className = 'clip-btns';\n      const play = document.createElement('button');\n      play.className = 'btn play';\n      play.textContent = '\u25B6 Play';\n      play.addEventListener('click', () => openPlayDialog(cl));\n      const save = document.createElement('button');\n      save.className = 'btn save';\n      save.textContent = cl.saved ? '\u{1F4BE} Saved' : '\u{1F4BE} Save';\n      save.addEventListener('click', () => saveClipAction(cl));\n      btns.appendChild(play);\n      btns.appendChild(save);\n      rowEl.appendChild(btns);\n      list.appendChild(rowEl);\n    }\n  }\n\n  function handleClipToastEvent(st) {\n    if (!st || typeof st.toastSeq !== 'number') return;\n    if (clipLastToastSeq === null) {\n      clipLastToastSeq = st.toastSeq;\n      return;\n    }\n    if (st.toastSeq !== clipLastToastSeq) {\n      clipLastToastSeq = st.toastSeq;\n      if (st.toast) toast(st.toast, true);\n    }\n  }\n\n  function applyClipStatus(st, useToastEvent = true) {\n    if (!st) return;\n    if (st.cloud) {\n      isCloud = true;\n      paintCloudUi();\n    }\n    if (typeof st.status === 'string') setClipStatus(st.status, st.statusColor);\n    if (Array.isArray(st.clips)) {\n      clipClips = st.clips;\n      renderClipClips();\n    }\n    if (useToastEvent) handleClipToastEvent(st);\n    if (typeof st.running === 'boolean') setClipBusy(st.running);\n  }\n\n  function startClipPolling() {\n    const gen = ++clipPollGen;\n    const tick = async () => {\n      if (gen !== clipPollGen) return;\n      const st = await api('/api/clip/status');\n      if (gen !== clipPollGen) return;\n      if (st && st.status !== undefined) {\n        applyClipStatus(st, true);\n        if (st.running) {\n          setTimeout(tick, 350);\n          return;\n        }\n        refreshState(false);\n        return;\n      }\n      setTimeout(tick, 900);\n    };\n    setTimeout(tick, 150);\n  }\n\n  async function startClipAction() {\n    if (clipBusy) return;\n    const raw = $('clipUrl').value.trim();\n    if (!raw) {\n      toast('Pehle YouTube link paste karo', true);\n      return;\n    }\n    const sec = selectedSec;\n    const cnt = selectedCount;\n    const r = await api('/api/clip/start', {\n      method: 'POST',\n      body: { url: raw, sec, count: cnt },\n    });\n    if (!r || !r.ok) {\n      toast((r && r.toast) || 'Clip nahi bana \u2014 Logs dekho', true);\n      return;\n    }\n    clipLastToastSeq = 0;\n    clipClips = [];\n    renderClipClips();\n    setClipStatus('Shuru ho rahe hain\u2026 (' + sec + 's \xD7 ' + cnt + ')', 'muted');\n    setClipBusy(true);\n    startClipPolling();\n  }\n\n  async function saveClipAction(cl) {\n    if (!cl || !cl.exists) {\n      toast('File nahi mili', true);\n      return;\n    }\n    const r = await api('/api/clip/save', { method: 'POST', body: { index: cl.index } });\n    if (!r) {\n      toast('Save fail', true);\n      return;\n    }\n    if (r.status !== undefined) applyClipStatus(r, false);\n    if (r.toast) toast(r.toast, true);\n    if (r.ok && r.downloadUrl) {\n      try {\n        const a = document.createElement('a');\n        a.href = r.downloadUrl;\n        if (r.name) a.download = r.name;\n        a.style.display = 'none';\n        document.body.appendChild(a);\n        a.click();\n        setTimeout(() => {\n          try {\n            a.remove();\n          } catch {}\n        }, 1500);\n      } catch {}\n    }\n    refreshState(false);\n  }\n\n  async function initClipStatus() {\n    const st = await api('/api/clip/status');\n    if (!st || st.status === undefined) return;\n    clipLastToastSeq = st.toastSeq;\n    if (st.jobId > 0) {\n      applyClipStatus(st, false);\n      if (st.running) startClipPolling();\n    }\n  }\n\n  // ============================================================ facebook actions\n\n  let fbConnecting = false;\n  let ytConnecting = false;\n\n  async function fbToggleAction() {\n    const r = await api('/api/fb/toggle', { method: 'POST' });\n    if (r.state) applyState(r.state);\n    if (r.toast) toast(r.toast, true);\n  }\n\n  async function fbResetAction() {\n    const r = await api('/api/fb/reset', { method: 'POST' });\n    if (r.state) applyState(r.state);\n  }\n\n  async function fbChangeAction() {\n    const r = await api('/api/fb/disconnect', { method: 'POST' });\n    if (r.state) applyState(r.state);\n  }\n\n  async function fbSaveAction() {\n    const r = await api('/api/fb/settings', {\n      method: 'POST',\n      body: {\n        hours: $('fbHours').value,\n        maxCaption: $('fbMax').value,\n        reelMode: $('fbReel').checked,\n      },\n    });\n    if (r.state) applyState(r.state);\n    if (r.toast) toast(r.toast, false);\n  }\n\n  async function fbConnectAction() {\n    if (fbConnecting) return;\n    const appId = $('fbAppId').value.trim();\n    const appSecret = $('fbAppSecret').value.trim();\n    const userToken = $('fbUserToken').value.trim();\n    if (!appId || !appSecret || !userToken) {\n      toast('Teeno fields bharo', true);\n      return;\n    }\n    fbConnecting = true;\n    toast('Connecting\u2026', false);\n    try {\n      const r = await api('/api/fb/connect', { method: 'POST', body: { appId, appSecret, userToken } });\n      if (!r || !r.ok) {\n        toast((r && r.toast) || 'Exchange fail', true);\n        return;\n      }\n      if (Array.isArray(r.missing) && r.missing.length) {\n        fbPermissionDialog(r.missing);\n      }\n      if (r.pages === null || r.pages === undefined) {\n        toast('Parse fail', true);\n        return;\n      }\n      if (!r.pages.length) {\n        toast('Koi Page nahi mila: ' + (r.pagesRaw || ''), true);\n        return;\n      }\n      if (r.pages.length === 1) {\n        const sp = await api('/api/fb/select-page', { method: 'POST', body: { page: r.pages[0] } });\n        if (sp && sp.state) applyState(sp.state);\n        if (sp && sp.toast) toast(sp.toast, true);\n        else toast('Connect fail', true);\n        return;\n      }\n      showPagePicker(r.pages);\n    } finally {\n      fbConnecting = false;\n    }\n  }\n\n  async function orderAction(mode, order) {\n    const endpoint = mode === 'yt' ? '/api/yt/order' : '/api/fb/order';\n    const r = await api(endpoint, { method: 'POST', body: { order } });\n    if (r && r.state) applyState(r.state);\n    if (r && r.toast) toast(r.toast, true);\n  }\n\n  // ============================================================ youtube auto actions\n\n  async function ytToggleAction() {\n    const r = await api('/api/yt/toggle', { method: 'POST' });\n    if (r.state) applyState(r.state);\n    if (r.toast) toast(r.toast, true);\n  }\n\n  async function ytResetAction() {\n    const r = await api('/api/yt/reset', { method: 'POST' });\n    if (r.state) applyState(r.state);\n  }\n\n  async function ytChangeAction() {\n    const r = await api('/api/yt/disconnect', { method: 'POST' });\n    if (r.state) applyState(r.state);\n  }\n\n  async function ytSaveAction() {\n    const r = await api('/api/yt/settings', {\n      method: 'POST',\n      body: { hours: $('ytHours').value, shortsMode: $('ytShorts').checked },\n    });\n    if (r.state) applyState(r.state);\n    if (r.toast) toast(r.toast, false);\n  }\n\n  async function ytPrivacyAction(privacy) {\n    if (state) {\n      state.ytPrivacy = privacy;\n      paintPrivacy();\n    }\n    const r = await api('/api/yt/privacy', { method: 'POST', body: { privacy } });\n    if (r && r.state) applyState(r.state);\n  }\n\n  async function ytConnectAction() {\n    if (ytConnecting) return;\n    const clientId = $('ytClientId').value.trim();\n    const clientSecret = $('ytClientSecret').value.trim();\n    const refreshToken = $('ytRefreshToken').value.trim();\n    if (!clientId || !clientSecret || !refreshToken) {\n      toast('Teeno fields bharo', true);\n      return;\n    }\n    ytConnecting = true;\n    toast('Verifying\u2026', false);\n    try {\n      const r = await api('/api/yt/connect', {\n        method: 'POST',\n        body: { clientId, clientSecret, refreshToken },\n      });\n      if (!r) {\n        showMessageDialog(\n          '\u26A0\uFE0F Connect fail',\n          'Network error\\n\\nCheck karo: Client ID, Secret, Refresh Token sahi hai aur YouTube Data API v3 enabled hai.',\n        );\n        return;\n      }\n      if (r.state) applyState(r.state);\n      if (r.ok) {\n        if (r.toast) toast(r.toast, true);\n      } else if (r.dialog) {\n        showMessageDialog(r.dialog.title, r.dialog.message);\n      } else {\n        toast(r.toast || 'Connect fail', true);\n      }\n    } finally {\n      ytConnecting = false;\n    }\n  }\n\n  // ============================================================ events\n\n  function bindEvents() {\n    // top bar / drawer\n    $('burger').addEventListener('click', openDrawer);\n    $('drawerScrim').addEventListener('click', closeDrawer);\n    for (const id of ['menuFb', 'menuYt', 'menuYtAuto']) {\n      $(id).addEventListener('click', () => {\n        const target = $(id).dataset.target;\n        selectSection(target);\n        closeDrawer();\n      });\n    }\n    $('menuLogs').addEventListener('click', () => {\n      closeDrawer();\n      setTimeout(showLogs, 220);\n    });\n    $('supportBtn').addEventListener('click', openWhatsApp);\n\n    // logs overlay\n    $('logsClose').addEventListener('click', hideLogs);\n    $('logsCopy').addEventListener('click', copyLogs);\n    $('logsClear').addEventListener('click', clearLogs);\n\n    // facebook\n    $('fbStart').addEventListener('click', fbToggleAction);\n    $('fbFolder').addEventListener('click', () => openFolderPicker('fb'));\n    $('fbUrl').addEventListener('click', () => openUrlDialog('fb'));\n    $('fbReset').addEventListener('click', fbResetAction);\n    $('fbConnect').addEventListener('click', fbConnectAction);\n    $('fbChange').addEventListener('click', fbChangeAction);\n    $('fbSave').addEventListener('click', fbSaveAction);\n    $('fbFullLogs').addEventListener('click', showLogs);\n    for (const b of document.querySelectorAll('#fbOrderRow .opt')) {\n      b.addEventListener('click', () => orderAction('fb', b.dataset.order));\n    }\n    for (const b of document.querySelectorAll('#ytOrderRow .opt')) {\n      b.addEventListener('click', () => orderAction('yt', b.dataset.order));\n    }\n\n    // clip studio\n    for (const b of document.querySelectorAll('#clipSecRow .opt')) {\n      b.addEventListener('click', () => {\n        selectedSec = parseInt(b.dataset.sec, 10);\n        paintClipOptions();\n      });\n    }\n    for (const b of document.querySelectorAll('#clipCntRow .opt')) {\n      b.addEventListener('click', () => {\n        selectedCount = parseInt(b.dataset.cnt, 10);\n        paintClipOptions();\n      });\n    }\n    $('clipStart').addEventListener('click', startClipAction);\n    $('clipUrl').addEventListener('keydown', (e) => {\n      if (e.key === 'Enter') startClipAction();\n    });\n\n    // youtube auto\n    $('ytStart').addEventListener('click', ytToggleAction);\n    $('ytFolder').addEventListener('click', () => openFolderPicker('yt'));\n    $('ytUrl').addEventListener('click', () => openUrlDialog('yt'));\n    $('ytReset').addEventListener('click', ytResetAction);\n    $('ytConnect').addEventListener('click', ytConnectAction);\n    $('ytChange').addEventListener('click', ytChangeAction);\n    $('ytSave').addEventListener('click', ytSaveAction);\n    for (const b of document.querySelectorAll('#ytPrivacyRow .opt')) {\n      b.addEventListener('click', () => ytPrivacyAction(b.dataset.privacy));\n    }\n\n    // escape / back behaviour\n    document.addEventListener('keydown', (e) => {\n      if (e.key !== 'Escape') return;\n      if (logsOpen) {\n        hideLogs();\n        return;\n      }\n      if (drawerOpen) {\n        closeDrawer();\n        return;\n      }\n      if (dialogs.length) {\n        dialogs[dialogs.length - 1].close();\n        return;\n      }\n      if (section !== 'fb') selectSection('fb');\n    });\n  }\n\n  // ============================================================ boot\n\n  function boot() {\n    paintClipOptions();\n    bindEvents();\n    refreshState(true);\n    initClipStatus();\n    setInterval(() => refreshState(false), 2000);\n    document.addEventListener('visibilitychange', () => {\n      if (!document.hidden) refreshState(true);\n    });\n  }\n\n  if (document.readyState === 'loading') {\n    document.addEventListener('DOMContentLoaded', boot);\n  } else {\n    boot();\n  }\n})();\n" },
  "styles.css": { type: "text/css; charset=utf-8", text: ":root {\n  --bg: #F4F6FA;\n  --ink: #0F172A;\n  --muted: #64748B;\n  --blue: #1877F2;\n  --green: #16A34A;\n  --red: #DC2626;\n  --amber: #B45309;\n}\n\n* { box-sizing: border-box; }\n\nhtml, body {\n  margin: 0;\n  height: 100%;\n}\n\nbody {\n  font-family: Roboto, 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif;\n  background: #dfe5ee;\n  color: var(--ink);\n  -webkit-font-smoothing: antialiased;\n  -webkit-tap-highlight-color: transparent;\n}\n\nbutton { font-family: inherit; }\ninput { font-family: inherit; }\n\n.hidden { display: none !important; }\n\n#stage {\n  min-height: 100%;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n\n#phone {\n  position: relative;\n  width: 100%;\n  max-width: 480px;\n  height: 100vh;\n  height: 100dvh;\n  background: var(--bg);\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n}\n\n@media (min-width: 600px) {\n  #stage { padding: 18px; }\n  #phone {\n    height: min(940px, calc(100vh - 36px));\n    border-radius: 22px;\n    box-shadow: 0 24px 60px rgba(15, 23, 42, .28);\n  }\n}\n\n/* ================= top bar ================= */\n\n#topbar {\n  height: 72px;\n  flex: 0 0 72px;\n  display: flex;\n  align-items: center;\n  padding: 8px 16px 8px 8px;\n  background: linear-gradient(135deg, #1D4ED8, #2563EB);\n  box-shadow: 0 4px 10px rgba(15, 23, 42, .18);\n  z-index: 10;\n}\n\n.burger {\n  width: 48px;\n  height: 48px;\n  flex: 0 0 48px;\n  border: 0;\n  background: transparent;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: 4px;\n  cursor: pointer;\n  padding: 0;\n  border-radius: 12px;\n}\n\n.burger:active { background: rgba(255, 255, 255, .12); }\n\n.burger span {\n  display: block;\n  width: 19px;\n  height: 2px;\n  border-radius: 2px;\n  background: #fff;\n}\n\n.titles {\n  flex: 1;\n  min-width: 0;\n  padding-left: 8px;\n}\n\n.app-name {\n  font-size: 17px;\n  font-weight: 700;\n  color: #fff;\n  line-height: 1.25;\n}\n\n#topSub {\n  font-size: 11px;\n  color: #BFDBFE;\n  line-height: 1.35;\n  margin-top: 1px;\n}\n\n.badge {\n  font-size: 13px;\n  font-weight: 700;\n  color: #94A3B8;\n  line-height: 1;\n}\n\n.badge.on { color: #86EFAC; }\n\n/* ================= layout ================= */\n\n#content {\n  position: relative;\n  flex: 1;\n  min-height: 0;\n  overflow: hidden;\n  background: var(--bg);\n}\n\n.section {\n  position: absolute;\n  inset: 0;\n  display: none;\n  overflow-y: auto;\n  overflow-x: hidden;\n  padding: 16px 16px 32px;\n  background: var(--bg);\n  -webkit-overflow-scrolling: touch;\n  scrollbar-width: thin;\n  scrollbar-color: #cbd5e1 transparent;\n}\n\n.section.active { display: block; }\n\n.section::-webkit-scrollbar { width: 6px; }\n.section::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 6px; }\n\n.sp6 { height: 6px; }\n.sp8 { height: 8px; }\n.sp10 { height: 10px; }\n.sp12 { height: 12px; }\n.sp14 { height: 14px; }\n.sp16 { height: 16px; }\n\n.grow { flex: 1; }\n.mb10 { margin-bottom: 10px; }\n\n.hidden { display: none !important; }\n\n/* ================= banners ================= */\n\n.banner {\n  border-radius: 22px;\n  padding: 18px 20px;\n  color: #fff;\n  box-shadow: 0 3px 8px rgba(15, 23, 42, .18);\n}\n\n.fb-banner { background: linear-gradient(135deg, #2563EB, #1D4ED8); }\n.ytclip-banner {\n  background: linear-gradient(135deg, #EF4444, #B91C1C);\n  border-radius: 20px;\n  padding: 16px 18px;\n  box-shadow: 0 2px 6px rgba(15, 23, 42, .15);\n}\n.ytauto-banner { background: linear-gradient(135deg, #DC2626, #991B1B); }\n\n.banner-title {\n  font-size: 21px;\n  font-weight: 700;\n  line-height: 1.3;\n}\n\n.banner-sub {\n  font-size: 12px;\n  color: #BFDBFE;\n  line-height: 1.4;\n  margin-top: 2px;\n}\n\n.ytclip-banner .banner-sub,\n.ytauto-banner .banner-sub { color: #FEE2E2; }\n\n/* ================= cards ================= */\n\n.card {\n  background: #fff;\n  border-radius: 18px;\n  padding: 16px;\n  box-shadow: 0 1px 3px rgba(15, 23, 42, .10), 0 1px 2px rgba(15, 23, 42, .06);\n}\n\n.card-title {\n  font-size: 17px;\n  font-weight: 700;\n  line-height: 1.3;\n}\n\n.card-title-sm {\n  font-size: 16px;\n  font-weight: 700;\n  line-height: 1.3;\n}\n\n.card-desc {\n  font-size: 12px;\n  color: var(--muted);\n  line-height: 1.45;\n  margin-top: 2px;\n}\n\n.fs11 { font-size: 11px; }\n\n.status-title {\n  font-size: 15px;\n  font-weight: 700;\n  line-height: 1.35;\n  word-break: break-word;\n}\n\n.status-title.green { color: var(--green); }\n.status-title.amber { color: var(--amber); }\n\n.pills {\n  display: flex;\n  align-items: center;\n  margin-top: 6px;\n  gap: 8px;\n}\n\n.pill {\n  display: inline-block;\n  padding: 4px 10px;\n  border-radius: 20px;\n  font-size: 11px;\n  font-weight: 700;\n  color: #fff;\n  line-height: 1.3;\n  letter-spacing: .02em;\n}\n\n.pill.gray { background: #94A3B8; }\n.pill.green { background: var(--green); }\n\n.small { font-size: 12px; line-height: 1.4; }\n.muted { color: var(--muted); }\n\n.label {\n  font-size: 12px;\n  color: var(--muted);\n  line-height: 1.35;\n  margin-bottom: 5px;\n}\n\n.hint {\n  font-size: 11px;\n  color: var(--muted);\n  line-height: 1.45;\n  margin: 2px 0 10px;\n}\n\n/* ================= inputs ================= */\n\n.input {\n  display: block;\n  width: 100%;\n  border: 0;\n  outline: none;\n  background: #F1F5F9;\n  border-radius: 12px;\n  padding: 12px 14px;\n  font-size: 14px;\n  line-height: 1.35;\n  color: var(--ink);\n  margin-bottom: 10px;\n  transition: box-shadow .15s;\n}\n\n.input::placeholder { color: #94A3B8; }\n.input:focus { box-shadow: 0 0 0 2px rgba(24, 119, 242, .28); }\n\n.check {\n  display: flex;\n  align-items: flex-start;\n  gap: 9px;\n  font-size: 13px;\n  line-height: 1.4;\n  color: var(--ink);\n  padding: 4px 0 8px;\n  cursor: pointer;\n  user-select: none;\n}\n\n.check input {\n  width: 17px;\n  height: 17px;\n  margin: 1px 0 0;\n  flex: 0 0 auto;\n  accent-color: #2563EB;\n  cursor: pointer;\n}\n\n/* ================= buttons ================= */\n\n.btn {\n  border: 0;\n  cursor: pointer;\n  font-weight: 700;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  text-align: center;\n  line-height: 1.2;\n  padding: 0 10px;\n  transition: filter .15s, transform .05s, opacity .15s;\n  user-select: none;\n}\n\n.btn:active { transform: scale(.992); }\n.btn:disabled { cursor: default; }\n.btn.ghost:active { filter: brightness(.96); }\n\n.btn.primary {\n  width: 100%;\n  font-size: 15px;\n  border-radius: 14px;\n  color: #fff;\n}\n\n.btn.primary.blue { background: #1877F2; }\n.btn.primary.red { background: var(--red); }\n.btn.primary.slate { background: #334155; }\n.btn.primary.green { background: var(--green); }\n\n.btn.ghost {\n  width: 100%;\n  font-size: 13px;\n  font-weight: 500;\n  color: var(--ink);\n  background: #E2E8F0;\n  border-radius: 12px;\n}\n\n.btn.h44 { height: 44px; }\n.btn.h46 { height: 46px; }\n.btn.h52 { height: 52px; }\n\n.row { display: flex; width: 100%; }\n.row .btn { flex: 1; min-width: 0; width: auto; }\n.row.gap10 { gap: 10px; }\n.row.source-row .btn { font-size: 12px; padding: 0 4px; white-space: nowrap; }\n\n.btn-start {\n  width: 100%;\n  height: 62px;\n  border-radius: 14px;\n  font-size: 19px;\n  color: #fff;\n  letter-spacing: .01em;\n}\n\n.btn-start.yt-start { height: 60px; font-size: 18px; }\n.btn.green { background: var(--green); color: #fff; }\n.btn.red { background: var(--red); color: #fff; }\n\n/* ================= clip studio ================= */\n\n.opt-row {\n  display: flex;\n  gap: 4px;\n  width: 100%;\n}\n\n.opt-row .opt {\n  flex: 1;\n  min-width: 0;\n  height: 42px;\n  padding: 0 4px;\n  border-radius: 12px;\n  background: #E2E8F0;\n  color: var(--ink);\n  font-size: 12px;\n  font-weight: 700;\n}\n\n.opt-row .opt.selected {\n  background: var(--green);\n  color: #fff;\n}\n\n.privacy-row .opt { font-size: 13px; font-weight: 500; }\n\n.clip-start {\n  width: 100%;\n  height: 56px;\n  border-radius: 12px;\n  background: var(--green);\n  color: #fff;\n  font-size: 17px;\n  font-weight: 700;\n}\n\n.clip-status {\n  font-size: 12px;\n  line-height: 1.5;\n  word-break: break-word;\n}\n\n.clip-status.muted { color: var(--muted); }\n.clip-status.green { color: var(--green); }\n.clip-status.red { color: var(--red); }\n\n.clip-empty {\n  font-size: 11px;\n  color: var(--muted);\n  line-height: 1.4;\n}\n\n.clip-row {\n  background: #F8FAFC;\n  border-radius: 14px;\n  padding: 10px 12px;\n  margin-bottom: 8px;\n}\n\n.clip-row:last-child { margin-bottom: 0; }\n\n.clip-title {\n  font-size: 14px;\n  font-weight: 700;\n  line-height: 1.35;\n  color: var(--ink);\n}\n\n.clip-sub {\n  font-size: 10px;\n  color: var(--muted);\n  line-height: 1.45;\n  margin-top: 2px;\n}\n\n.clip-btns {\n  display: flex;\n  gap: 4px;\n  margin-top: 6px;\n}\n\n.clip-btns .btn {\n  flex: 1;\n  min-width: 0;\n  height: 40px;\n  border-radius: 12px;\n  font-size: 12px;\n  font-weight: 700;\n  padding: 0 4px;\n}\n\n.clip-btns .btn.play { background: #E2E8F0; color: var(--ink); }\n.clip-btns .btn.save { background: #DBEAFE; color: #1E40AF; }\n\n.note {\n  background: #FFFBEB;\n  border-radius: 12px;\n  padding: 10px 12px;\n  font-size: 11px;\n  color: var(--muted);\n  line-height: 1.55;\n  white-space: pre-line;\n}\n\n/* ================= activity log ================= */\n\n.log-pre {\n  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;\n  font-size: 11px;\n  line-height: 1.5;\n  color: var(--muted);\n  white-space: pre-wrap;\n  word-break: break-word;\n  margin: 0;\n}\n\n/* ================= drawer ================= */\n\n.overlay {\n  position: absolute;\n  inset: 0;\n  z-index: 100;\n  opacity: 0;\n  transition: opacity .2s ease;\n}\n\n.overlay.open { opacity: 1; }\n\n.scrim {\n  position: absolute;\n  inset: 0;\n  background: rgba(0, 0, 0, .6);\n}\n\n.drawer-panel {\n  position: absolute;\n  left: 0;\n  top: 0;\n  bottom: 0;\n  width: 82%;\n  max-width: 390px;\n  background: #fff;\n  border-radius: 0 20px 20px 0;\n  box-shadow: 8px 0 26px rgba(15, 23, 42, .28);\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n  transform: translateX(-102%);\n  transition: transform .22s ease;\n}\n\n.overlay.open .drawer-panel { transform: translateX(0); }\n\n.drawer-head {\n  flex: 0 0 auto;\n  padding: 28px 20px 22px;\n  background: linear-gradient(135deg, #1D4ED8, #7C3AED);\n}\n\n.drawer-head-title {\n  font-size: 21px;\n  font-weight: 700;\n  color: #fff;\n  line-height: 1.3;\n}\n\n.drawer-head-sub {\n  font-size: 11px;\n  color: #DBEAFE;\n  line-height: 1.4;\n  margin-top: 2px;\n}\n\n.drawer-label {\n  flex: 0 0 auto;\n  padding: 20px 22px 8px;\n  font-size: 10px;\n  font-weight: 700;\n  color: #94A3B8;\n  letter-spacing: .06em;\n  line-height: 1.3;\n}\n\n.drawer-label.second { padding-top: 16px; }\n\n.drawer-menu {\n  padding: 0 10px;\n  flex: 0 0 auto;\n}\n\n.menu-item {\n  display: flex;\n  align-items: center;\n  width: 100%;\n  margin: 3px 0;\n  padding: 12px;\n  border: 0;\n  border-radius: 14px;\n  background: transparent;\n  cursor: pointer;\n  text-align: left;\n}\n\n.menu-item:active { filter: brightness(.97); }\n.menu-item.active-fb { background: #EFF6FF; }\n.menu-item.active-yt { background: #FEF2F2; }\n\n.menu-icon {\n  width: 38px;\n  height: 38px;\n  flex: 0 0 38px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  font-size: 18px;\n  line-height: 1;\n  color: var(--ink);\n}\n\n.menu-text {\n  flex: 1;\n  min-width: 0;\n  padding-left: 8px;\n  display: flex;\n  flex-direction: column;\n}\n\n.menu-title {\n  font-size: 14px;\n  font-weight: 700;\n  color: var(--ink);\n  line-height: 1.3;\n}\n\n.menu-sub {\n  font-size: 10px;\n  color: var(--muted);\n  line-height: 1.35;\n  margin-top: 2px;\n}\n\n.menu-dot {\n  width: 8px;\n  height: 8px;\n  flex: 0 0 8px;\n  border-radius: 50%;\n}\n\n.drawer-filler { flex: 1; min-height: 12px; }\n\n.support {\n  flex: 0 0 auto;\n  display: flex;\n  align-items: center;\n  width: 100%;\n  border: 0;\n  margin: 0;\n  padding: 14px 22px 22px;\n  background: #F0FDF4;\n  border-radius: 14px;\n  cursor: pointer;\n  text-align: left;\n}\n\n.support:active { filter: brightness(.97); }\n\n.support-icon {\n  width: 38px;\n  height: 38px;\n  flex: 0 0 38px;\n  border-radius: 50%;\n  background: #25D366;\n  color: #fff;\n  font-size: 18px;\n  font-weight: 700;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n\n.support-text {\n  flex: 1;\n  min-width: 0;\n  padding-left: 12px;\n  display: flex;\n  flex-direction: column;\n}\n\n.support-title {\n  font-size: 13px;\n  font-weight: 700;\n  color: var(--ink);\n  line-height: 1.3;\n}\n\n.support-sub {\n  font-size: 10px;\n  color: var(--muted);\n  line-height: 1.35;\n  margin-top: 2px;\n}\n\n.support-arrow {\n  font-size: 16px;\n  font-weight: 700;\n  color: #25D366;\n  line-height: 1;\n}\n\n/* ================= logs overlay ================= */\n\n.logs-overlay {\n  position: absolute;\n  inset: 0;\n  z-index: 200;\n  background: var(--bg);\n  display: flex;\n  flex-direction: column;\n}\n\n.logs-bar {\n  flex: 0 0 64px;\n  height: 64px;\n  display: flex;\n  align-items: center;\n  padding: 10px 12px;\n  background: #fff;\n  box-shadow: 0 2px 8px rgba(15, 23, 42, .12);\n}\n\n.logs-head {\n  flex: 1;\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n}\n\n.logs-title {\n  font-size: 17px;\n  font-weight: 700;\n  line-height: 1.25;\n  color: var(--ink);\n}\n\n.logs-state {\n  font-size: 10px;\n  color: var(--muted);\n  line-height: 1.35;\n  margin-top: 1px;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.logs-btn {\n  flex: 0 0 76px;\n  width: 76px;\n  height: 40px;\n  padding: 0;\n  border: 0;\n  border-radius: 12px;\n  background: #E2E8F0;\n  color: var(--ink);\n  font-size: 13px;\n  font-weight: 500;\n  cursor: pointer;\n}\n\n.logs-btn + .logs-btn { margin-left: 6px; }\n.logs-btn.logs-x { flex: 0 0 44px; width: 44px; }\n.logs-btn:active { filter: brightness(.95); }\n\n.logs-scroll {\n  flex: 1;\n  min-height: 0;\n  overflow-y: auto;\n  padding: 12px 12px 30px;\n  background: var(--bg);\n}\n\n.logs-view {\n  margin: 0;\n  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;\n  font-size: 10.5px;\n  line-height: 1.5;\n  color: var(--ink);\n  white-space: pre-wrap;\n  word-break: break-word;\n  user-select: text;\n}\n\n.logs-foot {\n  flex: 0 0 auto;\n  padding: 8px 12px 10px;\n  font-size: 9.5px;\n  line-height: 1.5;\n  color: var(--muted);\n  white-space: pre-line;\n  word-break: break-all;\n}\n\n/* ================= dialogs ================= */\n\n.modal-overlay {\n  position: absolute;\n  inset: 0;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 22px;\n  background: rgba(15, 23, 42, .45);\n  animation: fadeIn .12s ease;\n}\n\n.dialog {\n  width: 100%;\n  max-width: 330px;\n  max-height: 88%;\n  overflow-y: auto;\n  background: #fff;\n  border-radius: 16px;\n  padding: 20px 20px 10px;\n  box-shadow: 0 22px 54px rgba(15, 23, 42, .38);\n  animation: popIn .14s ease;\n}\n\n.dialog-title {\n  font-size: 19px;\n  font-weight: 700;\n  line-height: 1.3;\n  color: var(--ink);\n  margin-bottom: 12px;\n  word-break: break-word;\n}\n\n.dialog-msg {\n  font-size: 14px;\n  line-height: 1.5;\n  color: #334155;\n  white-space: pre-wrap;\n  word-break: break-word;\n  margin-bottom: 8px;\n}\n\n.dialog-actions {\n  display: flex;\n  justify-content: flex-end;\n  flex-wrap: wrap;\n  gap: 6px;\n  margin-top: 8px;\n}\n\n.dialog-btn {\n  border: 0;\n  background: transparent;\n  color: #1877F2;\n  font-size: 14px;\n  font-weight: 700;\n  letter-spacing: .03em;\n  padding: 10px 12px;\n  border-radius: 8px;\n  cursor: pointer;\n  text-transform: uppercase;\n}\n\n.dialog-btn:hover { background: rgba(24, 119, 242, .08); }\n\n.dialog-list { margin: 0 0 6px; }\n\n.dialog-item {\n  display: block;\n  width: 100%;\n  border: 0;\n  border-bottom: 1px solid #F1F5F9;\n  background: transparent;\n  padding: 12px 6px;\n  font-size: 15px;\n  line-height: 1.35;\n  color: var(--ink);\n  text-align: left;\n  cursor: pointer;\n}\n\n.dialog-item:last-child { border-bottom: 0; }\n.dialog-item:hover { background: #F8FAFC; }\n\n.play-dialog {\n  max-width: 360px;\n  padding: 18px 18px 10px;\n}\n\n.video-wrap {\n  width: 100%;\n  height: 260px;\n  background: #000;\n  border-radius: 10px;\n  overflow: hidden;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  margin-bottom: 4px;\n}\n\n.video-wrap video {\n  display: block;\n  width: 100%;\n  height: 100%;\n  object-fit: contain;\n  background: #000;\n}\n\n.picker-dialog {\n  max-width: 380px;\n  padding: 20px 18px 14px;\n}\n\n.picker-sub {\n  font-size: 12px;\n  line-height: 1.45;\n  color: var(--muted);\n  margin: -6px 0 10px;\n}\n\n.picker-path {\n  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;\n  font-size: 12px;\n  line-height: 1.4;\n  color: #334155;\n  background: #F1F5F9;\n  border-radius: 10px;\n  padding: 9px 10px;\n  margin-bottom: 8px;\n  word-break: break-all;\n  max-height: 56px;\n  overflow-y: auto;\n}\n\n.picker-list {\n  border: 1px solid #E2E8F0;\n  border-radius: 12px;\n  min-height: 96px;\n  max-height: 270px;\n  overflow-y: auto;\n  margin-bottom: 10px;\n}\n\n.picker-row {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  width: 100%;\n  border: 0;\n  border-bottom: 1px solid #F1F5F9;\n  background: #fff;\n  padding: 10px 12px;\n  font-size: 13px;\n  line-height: 1.35;\n  color: var(--ink);\n  text-align: left;\n  cursor: pointer;\n}\n\n.picker-row:last-child { border-bottom: 0; }\n.picker-row:hover { background: #F8FAFC; }\n.picker-row .ico { flex: 0 0 auto; font-size: 15px; line-height: 1; }\n.picker-row .nm { flex: 1; min-width: 0; word-break: break-word; }\n.picker-row.video { color: var(--muted); font-size: 12px; cursor: default; }\n.picker-row.video:hover { background: #fff; }\n\n.picker-msg {\n  padding: 20px 12px;\n  text-align: center;\n  font-size: 12px;\n  line-height: 1.5;\n  color: var(--muted);\n}\n\n.picker-actions {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 8px;\n}\n\n.picker-actions .btn {\n  flex: 1;\n  min-width: 92px;\n  height: 42px;\n  padding: 0 8px;\n  border-radius: 12px;\n  font-size: 12px;\n}\n\n/* ================= toast ================= */\n\n.toast {\n  position: absolute;\n  left: 50%;\n  bottom: 34px;\n  transform: translateX(-50%);\n  max-width: 86%;\n  padding: 10px 16px;\n  border-radius: 22px;\n  background: rgba(15, 23, 42, .94);\n  color: #fff;\n  font-size: 13px;\n  line-height: 1.4;\n  text-align: center;\n  white-space: pre-line;\n  word-break: break-word;\n  box-shadow: 0 8px 24px rgba(15, 23, 42, .32);\n  z-index: 5000;\n  pointer-events: none;\n  animation: toastIn .18s ease;\n}\n\n@keyframes fadeIn {\n  from { opacity: 0; }\n  to { opacity: 1; }\n}\n\n@keyframes popIn {\n  from { opacity: 0; transform: scale(.96); }\n  to { opacity: 1; transform: scale(1); }\n}\n\n@keyframes toastIn {\n  from { opacity: 0; transform: translate(-50%, 8px); }\n  to { opacity: 1; transform: translate(-50%, 0); }\n}\n\n/* ================= cloud upload + login ================= */\n\n.upload-list {\n  padding: 4px 0;\n}\n\n.upload-row {\n  display: grid;\n  grid-template-columns: 1fr auto;\n  gap: 4px 10px;\n  padding: 9px 12px;\n  border-bottom: 1px solid #F1F5F9;\n}\n\n.upload-row:last-child { border-bottom: 0; }\n\n.upload-name {\n  grid-column: 1 / -1;\n  font-size: 12px;\n  line-height: 1.35;\n  color: var(--ink);\n  word-break: break-word;\n}\n\n.upload-bar-wrap {\n  height: 6px;\n  border-radius: 999px;\n  background: #E2E8F0;\n  overflow: hidden;\n  align-self: center;\n}\n\n.upload-bar {\n  height: 100%;\n  width: 0%;\n  border-radius: 999px;\n  background: #2563EB;\n  transition: width .18s ease;\n}\n\n.upload-row.done .upload-bar { background: #16A34A; }\n.upload-row.fail .upload-bar { background: #DC2626; }\n\n.upload-state {\n  font-size: 11px;\n  line-height: 1.3;\n  color: var(--muted);\n  max-width: 140px;\n  text-align: right;\n  word-break: break-word;\n}\n\n.upload-row.done .upload-state { color: #16A34A; }\n.upload-row.fail .upload-state { color: #DC2626; }\n\n.login-overlay {\n  position: fixed;\n  inset: 0;\n  z-index: 100000;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 22px;\n  background: rgba(15, 23, 42, .72);\n}\n\n.login-box {\n  width: 100%;\n  max-width: 320px;\n  background: #fff;\n  border-radius: 18px;\n  padding: 24px 20px 20px;\n  box-shadow: 0 24px 60px rgba(0, 0, 0, .45);\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n}\n\n.login-title {\n  font-size: 20px;\n  font-weight: 700;\n  color: #0F172A;\n  text-align: center;\n}\n\n.login-sub {\n  font-size: 13px;\n  line-height: 1.45;\n  color: #64748B;\n  text-align: center;\n}\n\n.login-input {\n  width: 100%;\n  height: 44px;\n  border: 1px solid #CBD5E1;\n  border-radius: 12px;\n  padding: 0 12px;\n  font-size: 15px;\n  color: #0F172A;\n  background: #F8FAFC;\n  outline: none;\n  box-sizing: border-box;\n}\n\n.login-input:focus {\n  border-color: #2563EB;\n  background: #fff;\n}\n\n.login-err {\n  min-height: 16px;\n  font-size: 12px;\n  line-height: 1.35;\n  color: #DC2626;\n  text-align: center;\n}\n\n.login-btn {\n  width: 100%;\n  height: 44px;\n  border-radius: 12px;\n  font-size: 14px;\n}\n\n@media (max-width: 380px) {\n  .video-wrap { height: 220px; }\n  .logs-btn { flex-basis: 64px; width: 64px; }\n  .logs-btn.logs-x { flex-basis: 40px; width: 40px; }\n}\n" },
  "vendor/blob-client.js": { type: "text/javascript; charset=utf-8", text: 'var Xt=Object.create;var Ae=Object.defineProperty;var zt=Object.getOwnPropertyDescriptor;var Gt=Object.getOwnPropertyNames;var Jt=Object.getPrototypeOf,Kt=Object.prototype.hasOwnProperty;var S=(e,t)=>()=>(t||e((t={exports:{}}).exports,t),t.exports);var Qt=(e,t,r,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let o of Gt(t))!Kt.call(e,o)&&o!==r&&Ae(e,o,{get:()=>t[o],enumerable:!(n=zt(t,o))||n.enumerable});return e};var Zt=(e,t,r)=>(r=e!=null?Xt(Jt(e)):{},Qt(t||!e||!e.__esModule?Ae(r,"default",{value:e,enumerable:!0}):r,e));var Y=S((sa,Se)=>{"use strict";var ee=Object.defineProperty,er=Object.getOwnPropertyDescriptor,tr=Object.getOwnPropertyNames,rr=Object.prototype.hasOwnProperty,nr=(e,t)=>{for(var r in t)ee(e,r,{get:t[r],enumerable:!0})},or=(e,t,r,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let o of tr(t))!rr.call(e,o)&&o!==r&&ee(e,o,{get:()=>t[o],enumerable:!(n=er(t,o))||n.enumerable});return e},ar=e=>or(ee({},"__esModule",{value:!0}),e),Ue={};nr(Ue,{AccessTokenMissingError:()=>K,RefreshAccessTokenFailedError:()=>Q,VercelAppTokenError:()=>Z});Se.exports=ar(Ue);var K=class extends Error{constructor(){super("No authentication found. Please log in with the Vercel CLI (vercel login)."),this.name="AccessTokenMissingError"}},Q=class extends Error{constructor(t){super("Failed to refresh authentication token."),this.name="RefreshAccessTokenFailedError",t!==void 0&&(this.cause=t)}},Z=class extends Error{constructor(t,r={}){super(t),this.name="VercelAppTokenError",this.code=r.code,this.status=r.status,this.retryAfterMs=r.retryAfterMs}}});var Ie=S((la,Ce)=>{"use strict";var te=Object.defineProperty,ir=Object.getOwnPropertyDescriptor,sr=Object.getOwnPropertyNames,lr=Object.prototype.hasOwnProperty,cr=(e,t)=>{for(var r in t)te(e,r,{get:t[r],enumerable:!0})},dr=(e,t,r,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let o of sr(t))!lr.call(e,o)&&o!==r&&te(e,o,{get:()=>t[o],enumerable:!(n=ir(t,o))||n.enumerable});return e},ur=e=>dr(te({},"__esModule",{value:!0}),e),Re={};cr(Re,{SYMBOL_FOR_REQ_CONTEXT:()=>xe,getContext:()=>fr});Ce.exports=ur(Re);var xe=Symbol.for("@vercel/request-context");function fr(){return globalThis[xe]?.get?.()??{}}});var ne=S((ca,Be)=>{"use strict";var re=Object.defineProperty,pr=Object.getOwnPropertyDescriptor,hr=Object.getOwnPropertyNames,wr=Object.prototype.hasOwnProperty,br=(e,t)=>{for(var r in t)re(e,r,{get:t[r],enumerable:!0})},yr=(e,t,r,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let o of hr(t))!wr.call(e,o)&&o!==r&&re(e,o,{get:()=>t[o],enumerable:!(n=pr(t,o))||n.enumerable});return e},gr=e=>yr(re({},"__esModule",{value:!0}),e),Le={};br(Le,{untilAborted:()=>vr});Be.exports=gr(Le);function vr(e,t){return new Promise((r,n)=>{let o=()=>n(t.reason);if(t.aborted){o();return}t.addEventListener("abort",o,{once:!0}),e.then(a=>{t.removeEventListener("abort",o),r(a)},a=>{t.removeEventListener("abort",o),n(a)})})}});var ae=S((da,Ne)=>{"use strict";var oe=Object.defineProperty,mr=Object.getOwnPropertyDescriptor,_r=Object.getOwnPropertyNames,Er=Object.prototype.hasOwnProperty,Tr=(e,t)=>{for(var r in t)oe(e,r,{get:t[r],enumerable:!0})},kr=(e,t,r,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let o of _r(t))!Er.call(e,o)&&o!==r&&oe(e,o,{get:()=>t[o],enumerable:!(n=mr(t,o))||n.enumerable});return e},Or=e=>kr(oe({},"__esModule",{value:!0}),e),Me={};Tr(Me,{version:()=>Pr});Ne.exports=Or(Me);var Pr="6.0.10"});var Fe=S((ua,$e)=>{"use strict";var ce=Object.defineProperty,Ar=Object.getOwnPropertyDescriptor,Ur=Object.getOwnPropertyNames,Sr=Object.prototype.hasOwnProperty,Rr=(e,t)=>{for(var r in t)ce(e,r,{get:t[r],enumerable:!0})},xr=(e,t,r,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let o of Ur(t))!Sr.call(e,o)&&o!==r&&ce(e,o,{get:()=>t[o],enumerable:!(n=Ar(t,o))||n.enumerable});return e},Cr=e=>xr(ce({},"__esModule",{value:!0}),e),Ve={};Rr(Ve,{exchangePlatformVercelOidcToken:()=>Wr,exchangeVercelOidcToken:()=>Yr});$e.exports=Cr(Ve);var Ir=ne(),Lr=ae(),se=class{constructor(t){this.maxEntries=t,this.entries=new Map}get(t){let r=this.entries.get(t);if(r!==void 0){if(r.expiresAt<=Date.now()){this.entries.delete(t);return}return this.entries.delete(t),this.entries.set(t,r),r}}set(t,r){for(this.entries.delete(t),this.entries.set(t,r);this.entries.size>this.maxEntries;){let n=this.entries.keys().next().value;if(n===void 0)break;this.entries.delete(n)}}},Br=1e3,le=new se(Br);async function Mr(e,t){let r=JSON.stringify([e,t.audience,t.jti]),n=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(r));return Array.from(new Uint8Array(n)).map(o=>o.toString(16).padStart(2,"0")).join("")}var Nr=3600*1e3,Dr=300*1e3,Vr=300*1e3,jr=3,$r=3500,Fr=1500,Hr=5e3,qr=3e4,ie=new Map;async function Yr(e){return je(e,void 0,0)}async function Wr(e){return je(e,Xr(e.token),Math.max(Vr,e.expirationBufferMs??0))}function Xr(e){try{let t=e.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"),{iat:r,nbf:n,exp:o,...a}=JSON.parse(atob(t));if(typeof o=="number")return{claims:JSON.stringify(a),expiresAt:o*1e3}}catch{}}async function je(e,t,r){if(e.signal?.aborted)throw e.signal.reason;let n=await Mr(t===void 0?`token:${e.token}`:`claims:${t.claims}`,e),o=e.skipCache?void 0:le.get(n);if(o!==void 0){if(t===void 0||o.expiresAt>=t.expiresAt)return o.token;let i=Date.now();if(o.expiresAt-i>=r)return i>=o.refreshAt&&De(n,e),o.token}let a=De(n,e);return e.signal?(0,Ir.untilAborted)(a,e.signal):a}function De(e,t){let r=ie.get(e);return r===void 0&&(r=Gr(t).then(({token:n,expiry:o})=>{let a=(o??0)*1e3;if(a>Date.now()){let i=a-Nr-Math.random()*Dr;le.set(e,{token:n,expiresAt:a,refreshAt:i,failures:0})}return n},n=>{let o=le.get(e);throw o!==void 0&&(o.failures+=1,o.refreshAt=Date.now()+zr(o.failures)),n}).finally(()=>{ie.delete(e)}),r.catch(()=>{}),ie.set(e,r)),r}function zr(e){return Math.min(Hr*2**(e-1),qr)*(.5+Math.random())}async function Gr(e){for(let t=0;;t++){let r=await fetch("https://oidc.vercel.com/~token",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json","User-Agent":`@vercel/oidc@${Lr.version}`},body:JSON.stringify({token:e.token,aud:e.audience,...e.jti?{jti:e.jti}:void 0})});if(r.status===429&&t<jr){await r.body?.cancel().catch(()=>{});let a=$r+Math.random()*Fr;await new Promise(i=>setTimeout(i,a));continue}if(!r.ok)throw new Error(`Failed to exchange token: ${await Jr(r)}`);let n;try{n=await r.json()}catch{throw new Error("Failed to exchange token: response was not valid JSON")}if(!n||typeof n!="object"||!("token"in n)||typeof n.token!="string")throw new Error("Failed to exchange token: response did not contain a token");let o="expiry"in n&&typeof n.expiry=="number"?n.expiry:void 0;return{token:n.token,expiry:o}}}async function Jr(e){try{let t=await e.json();if(t&&typeof t=="object"&&"error"in t&&typeof t.error=="string")return t.error}catch{}return e.statusText||`HTTP ${e.status}`}});var Xe=S((fa,We)=>{"use strict";var ue=Object.defineProperty,Kr=Object.getOwnPropertyDescriptor,Qr=Object.getOwnPropertyNames,Zr=Object.prototype.hasOwnProperty,en=(e,t)=>{for(var r in t)ue(e,r,{get:t[r],enumerable:!0})},tn=(e,t,r,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let o of Qr(t))!Zr.call(e,o)&&o!==r&&ue(e,o,{get:()=>t[o],enumerable:!(n=Kr(t,o))||n.enumerable});return e},rn=e=>tn(ue({},"__esModule",{value:!0}),e),qe={};en(qe,{createVercelAppAuthHeaders:()=>pn,createVercelAppTokenProvider:()=>Ye});We.exports=rn(qe);var x=Y(),nn=ne(),on=ae(),an="https://api.vercel.com/login/oauth/token",sn="urn:vercel:params:oauth:client-assertion-type:oidc-bearer",ln=6e4,cn=3e4,dn=5e3,un=3e4,fn=3e5;function Ye(e){let{clientId:t,teamId:r}=e;if(!t)throw new TypeError("`clientId` is required.");if(e.oidcToken===void 0==(e.clientSecret===void 0))throw new TypeError("Pass exactly one of `oidcToken` or `clientSecret`.");if(e.clientSecret!==void 0&&!e.clientSecret)throw new TypeError("`clientSecret` must not be empty.");if(e.oidcToken==="")throw new TypeError("`oidcToken` must not be empty.");let n=e.expirationBufferMs??ln;if(!(n>=0))throw new TypeError("`expirationBufferMs` must be 0 or more.");let o,a,i,s=0;async function d(){try{let c=AbortSignal.timeout(cn),f=e.clientSecret!==void 0?{clientSecret:e.clientSecret}:{oidcToken:await(0,nn.untilAborted)(gn(e.oidcToken),c)},h=Date.now(),{accessToken:u,expiresIn:p}=await vn({clientId:t,teamId:r||("oidcToken"in f?bn(f.oidcToken):void 0),auth:f,signal:c}),b=p*1e3,y=h+b,w=Math.min(n,b/2);return o={token:u,expiresAt:y,refreshAt:y-w,waitAt:y-w/2},i=void 0,s=0,u}catch(c){if(s+=1,i={error:c,retryAt:Date.now()+hn(s,c)},o!==void 0&&Date.now()<o.expiresAt)return o.token;throw c}}return()=>{let c=Date.now();if(o!==void 0&&c<o.refreshAt)return Promise.resolve(o.token);let f=o!==void 0&&c<o.expiresAt?o.token:void 0;return a===void 0&&i!==void 0&&c<i.retryAt?f!==void 0?Promise.resolve(f):Promise.reject(i.error):(a===void 0&&(a=d().finally(()=>{a=void 0}),a.catch(()=>{})),o===void 0||c>=o.expiresAt?a:c<o.waitAt?Promise.resolve(o.token):yn(a,(o.expiresAt-c)/2,o.token))}}function pn(e){let t=Ye(e);return async()=>({authorization:`Bearer ${await t()}`})}function hn(e,t){let r=Math.min(dn*2**(e-1),un)*(.5+Math.random()),n=t instanceof x.VercelAppTokenError&&t.retryAfterMs!==void 0?Math.min(t.retryAfterMs,fn):0;return Math.max(r,n)}function wn(e){if(e===null||!e.trim())return;let t=Number(e);if(Number.isFinite(t))return Math.max(0,t*1e3);let r=Date.parse(e);return Number.isNaN(r)?void 0:Math.max(0,r-Date.now())}var He="https://oidc.vercel.com";function bn(e){let t=e.split(".")[1];if(t)try{let r=de(JSON.parse(atob(t.replace(/-/g,"+").replace(/_/g,"/")))),n=R(r?.iss);if(n!==He&&!n?.startsWith(`${He}/`))return;let o=R(r?.owner_id);return o?.startsWith("team_")?o:void 0}catch{return}}function yn(e,t,r){return new Promise((n,o)=>{let a=setTimeout(()=>n(r),t);e.then(i=>{clearTimeout(a),n(i)},i=>{clearTimeout(a),o(i)})})}async function gn(e){let t=typeof e=="function"?await e():e;if(typeof t!="string"||!t.trim())throw new x.VercelAppTokenError("The OIDC token is empty.");return t.trim()}async function vn({clientId:e,teamId:t,auth:r,signal:n}){let o=new URLSearchParams({grant_type:"client_credentials",client_id:e});"clientSecret"in r?o.set("client_secret",r.clientSecret):(o.set("client_assertion_type",sn),o.set("client_assertion",r.oidcToken)),t&&o.set("team_id",t);let a=await fetch(an,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json","User-Agent":`@vercel/oidc@${on.version}`},body:o,signal:n}),i;try{i=await a.json()}catch(c){if(a.ok&&!(c instanceof SyntaxError))throw c;i=void 0}if(!a.ok)throw mn(a,i);if(!i||typeof i!="object")throw new x.VercelAppTokenError("Failed to get a Vercel App token: response was not a JSON object",{status:a.status});let s=i;if(typeof s.access_token!="string"||!s.access_token)throw new x.VercelAppTokenError("Failed to get a Vercel App token: response did not contain an access token",{status:a.status});if(typeof s.token_type!="string"||s.token_type.toLowerCase()!=="bearer")throw new x.VercelAppTokenError("Failed to get a Vercel App token: response did not contain a Bearer token",{status:a.status});let d=typeof s.expires_in=="number"&&Number.isFinite(s.expires_in)&&s.expires_in>0?s.expires_in:0;return{accessToken:s.access_token,expiresIn:d}}function mn(e,t){let r=de(t),n=de(r?.error),o=R(r?.error)??R(n?.code),a=R(r?.error_description)??R(n?.message),i=[o,a].filter(Boolean).join(": ")||e.statusText||"unknown error";return new x.VercelAppTokenError(`Failed to get a Vercel App token (HTTP ${e.status}): ${i}`,{code:o,status:e.status,retryAfterMs:wn(e.headers.get("retry-after"))})}function de(e){return e&&typeof e=="object"?e:void 0}function R(e){return typeof e=="string"?e:void 0}});var Ke=S((pa,Je)=>{"use strict";var pe=Object.defineProperty,_n=Object.getOwnPropertyDescriptor,En=Object.getOwnPropertyNames,Tn=Object.prototype.hasOwnProperty,kn=(e,t)=>{for(var r in t)pe(e,r,{get:t[r],enumerable:!0})},On=(e,t,r,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let o of En(t))!Tn.call(e,o)&&o!==r&&pe(e,o,{get:()=>t[o],enumerable:!(n=_n(t,o))||n.enumerable});return e},Pn=e=>On(pe({},"__esModule",{value:!0}),e),Ge={};kn(Ge,{AccessTokenMissingError:()=>fe.AccessTokenMissingError,RefreshAccessTokenFailedError:()=>fe.RefreshAccessTokenFailedError,VercelAppTokenError:()=>fe.VercelAppTokenError,createVercelAppAuthHeaders:()=>ze.createVercelAppAuthHeaders,createVercelAppTokenProvider:()=>ze.createVercelAppTokenProvider,exchangeVercelOidcToken:()=>Sn.exchangeVercelOidcToken,getContext:()=>Un.getContext,getVercelOidcToken:()=>Rn,getVercelOidcTokenSync:()=>xn,getVercelToken:()=>Cn,oidcTokenFromFile:()=>In});Je.exports=Pn(Ge);var An=Y(),Un=Ie(),fe=Y(),Sn=Fe(),ze=Xe();async function Rn(){return""}function xn(){return""}async function Cn(){throw new Error("getVercelToken is not supported in browser environments")}function In(e){return async()=>{throw new An.VercelAppTokenError("oidcTokenFromFile is not supported in browser environments")}}});var pt=Zt(Ke(),1),Ln=new Promise(e=>{try{let t=new Uint8Array([104,101,108,108,111]);new Blob([t]).text().then(n=>{e(n==="hello")}).catch(()=>{e(!1)})}catch{e(!1)}});function he(e){return typeof e=="object"&&e!==null&&typeof e.getReader=="function"&&typeof e.cancel=="function"}function we(e){return e instanceof ArrayBuffer||Object.prototype.toString.call(e)==="[object ArrayBuffer]"}function Bn(e){return typeof e=="object"&&e!==null&&typeof e.stream=="function"&&typeof e.arrayBuffer=="function"&&typeof e.size=="number"}async function ut(e){if(he(e))return e;if(Bn(e))return e.stream();if(ft(e))return Dn(e);let t;if(we(e)?t=new Uint8Array(e):e instanceof Uint8Array?t=e:ArrayBuffer.isView(e)?t=new Uint8Array(e.buffer,e.byteOffset,e.byteLength):t=be(e),await Ln){let r=we(t.buffer)?t:new Uint8Array(t);return new Blob([r]).stream()}return new ReadableStream({start(r){r.enqueue(t),r.close()}})}function ft(e){return typeof e=="object"&&e!==null&&typeof e.pipe=="function"&&e.readable&&typeof e._read=="function"&&typeof e._readableState=="object"}function Mn(e){var t;let r=Object.getPrototypeOf(e),n;for(;r&&r!==Object.prototype;){let o=(t=r.constructor)==null?void 0:t.toWeb;typeof o=="function"&&(n=o),r=Object.getPrototypeOf(r)}return n}function Nn(e){return typeof e=="string"?be(e):e instanceof Uint8Array?e:ArrayBuffer.isView(e)?new Uint8Array(e.buffer,e.byteOffset,e.byteLength):we(e)?new Uint8Array(e):be(String(e))}function Dn(e){let t=Mn(e);if(t){let r=t(e);if(he(r))return r;if(typeof r=="object"&&r!==null&&he(r.readable))return r.readable}if(typeof e[Symbol.asyncIterator]=="function"){let r=e[Symbol.asyncIterator]();return new ReadableStream({async pull(n){let{value:o,done:a}=await r.next();if(a){n.close();return}n.enqueue(Nn(o))},async cancel(n){var o;await((o=r.return)==null?void 0:o.call(r,n))}})}throw new TypeError("Vercel Blob: Unsupported Readable stream; expected a Node.js Readable stream or an async iterable stream.")}function be(e){return new TextEncoder().encode(e)}async function Vn(){try{let e=(await(0,pt.getVercelOidcToken)()).trim();return e===""?void 0:e}catch{return}}var jn="https://vercel.com/api/blob";function ye(e){try{let t=process.env[e];return typeof t=="string"&&t.trim()!==""?t.trim():void 0}catch{return}}function X(e){let[,,,t=""]=e.split("_");return t}function $n(e){let t=e.replace(/-/g,"+").replace(/_/g,"/"),r=4-t.length%4;if(r!==4&&(t+="=".repeat(r)),typeof atob=="function")return atob(t);if(typeof Buffer<"u")return Buffer.from(t,"base64").toString("utf8");throw new l("Cannot decode base64: no atob or Buffer available.")}function Fn(e){let t=e.indexOf(".");if(t<0)throw new l("Invalid delegation token format.");let r=e.slice(0,t),n;try{n=JSON.parse($n(r))}catch{throw new l("Invalid delegation token payload.")}if(!n.storeId||typeof n.storeId!="string")throw new l("Delegation token payload is missing `storeId`.");return ge(n.storeId)}function ge(e){return e.startsWith("store_")?e.slice(6):e}async function Hn(e){var t,r;if(e?.presignedUrlPayload)return{kind:"presigned",storeId:Fn(e.presignedUrlPayload.delegationToken)};if(e?.token){let i=X(e.token);return{kind:"readWrite",token:e.token,storeId:i}}let n=(t=e?.oidcToken)==null?void 0:t.trim(),o=n||await Vn();if(o){let i=(r=e?.storeId)==null?void 0:r.trim();if(i)return{kind:"oidc",token:o,storeId:ge(i)};let s=ye("BLOB_STORE_ID");if(s)return{kind:"oidc",token:o,storeId:ge(s)};if(n)throw new l("oidcToken was passed, but no storeId was found. Pass a `storeId` option or set `BLOB_STORE_ID` to use OIDC auth")}let a=ye("BLOB_READ_WRITE_TOKEN");if(a){let i=X(a);return{kind:"readWrite",token:a,storeId:i}}throw new l("No blob credentials found. Pass a `token` option, set `BLOB_READ_WRITE_TOKEN`, or use `oidcToken` (or `VERCEL_OIDC_TOKEN`) with `storeId` or `BLOB_STORE_ID`.")}function Ee(e){if(e?.token)return e.token;let t=ye("BLOB_READ_WRITE_TOKEN");if(t)return t;throw new l("No read-write token found. Either configure the `BLOB_READ_WRITE_TOKEN` environment variable, or pass a `token` option to your calls.")}var l=class extends Error{constructor(e){super(`Vercel Blob: ${e}`)}};function Te(e){if(typeof e!="object"||e===null)return!1;let t=Object.getPrototypeOf(e);return(t===null||t===Object.prototype||Object.getPrototypeOf(t)===null)&&!(Symbol.toStringTag in e)&&!(Symbol.iterator in e)}var qn=["//"],N;function ht(){if(N!==void 0)return N;try{let e=!1,t=new Request("https://vercel.com",{body:new ReadableStream,method:"POST",get duplex(){return e=!0,"half"}}).headers.has("Content-Type");N=e&&!t}catch{N=!1}return N}function Yn(e){return e.startsWith("http://localhost")||e.startsWith("http://127.0.0.1")||e.startsWith("http://[::1]")}function Wn(){return typeof window<"u"||typeof globalThis.importScripts=="function"}function Xn(){return Wn()&&Yn(wt())?!1:ht()}function zn(){try{return process.env.VERCEL_BLOB_API_URL||process.env.NEXT_PUBLIC_VERCEL_BLOB_API_URL||null}catch{return null}}function wt(e=""){var t;return`${(t=zn())!=null?t:jn}${e}`}var Qe=typeof TextEncoder=="function"?new TextEncoder:null;function W(e){return e?typeof e=="string"?Qe?Qe.encode(e).byteLength:new Blob([e]).size:"byteLength"in e&&typeof e.byteLength=="number"?e.byteLength:"size"in e&&typeof e.size=="number"?e.size:0:0}var Gn=(e,t)=>{let r=new Uint8Array(0);return new TransformStream({transform(n,o){let a=new Uint8Array(r.length+n.byteLength);for(a.set(r),a.set(new Uint8Array(n),r.length),r=a;r.length>=e;){let i=r.slice(0,e);o.enqueue(i),t?.(i.byteLength),r=r.slice(e)}},flush(n){r.length>0&&(n.enqueue(r),t?.(r.byteLength))}})};function bt(e){return typeof e=="object"&&e!==null&&typeof e.getReader=="function"&&typeof e.cancel=="function"}function yt(e){return!!(bt(e)||ft(e))}var Jn=(e,t)=>{let r=new URL(e);for(let[n,o]of Object.entries(t.params))r.searchParams.set(n,o);return r.searchParams.set("vercel-blob-delegation",t.delegationToken),r.searchParams.set("vercel-blob-signature",t.signature),r.toString()};var gt=!1,Ze,et;try{((Ze=process.env.DEBUG)!=null&&Ze.includes("blob")||(et=process.env.NEXT_PUBLIC_DEBUG)!=null&&et.includes("blob"))&&(gt=!0)}catch{}function T(e,...t){gt&&console.debug(`vercel-blob: ${e}`,...t)}var Kn=Object.prototype.toString,Qn=e=>Kn.call(e)==="[object Error]",Zn=new Set(["network error","Failed to fetch","NetworkError when attempting to fetch resource.","The Internet connection appears to be offline.","Load failed","Network request failed","fetch failed","terminated"]);function eo(e){return e&&Qn(e)&&e.name==="TypeError"&&typeof e.message=="string"?e.message==="Load failed"?e.stack===void 0:Zn.has(e.message):!1}function vt(){return typeof fetch=="function"}function to(){return vt()&&Xn()}var ro=64*1024,tt=async({input:e,init:t,onUploadProgress:r})=>{T("using fetch");let n;if(t.body)if(r){let a=await ut(t.body),i=0,s=Gn(ro,d=>{i+=d,r(i)});n=a.pipeThrough(s)}else n=t.body;let o=ht()&&n&&yt(n)?"half":void 0;return fetch(e,{...t,...t.body?{body:n}:{},duplex:o})};function rt(){return typeof XMLHttpRequest<"u"}var nt=async({input:e,init:t,onUploadProgress:r})=>{T("using xhr");let n=null;return t.body&&(bt(t.body)?n=await new Response(t.body).blob():n=t.body),new Promise((o,a)=>{let i=new XMLHttpRequest;if(i.open(t.method||"GET",e.toString(),!0),r&&i.upload.addEventListener("progress",s=>{s.lengthComputable&&r(s.loaded)}),i.onload=()=>{var s;if((s=t.signal)!=null&&s.aborted){a(new DOMException("The user aborted the request.","AbortError"));return}let d=new Headers;i.getAllResponseHeaders().trim().split(/[\\r\\n]+/).forEach(h=>{let u=h.split(": "),p=u.shift(),b=u.join(": ");p&&d.set(p.toLowerCase(),b)});let f=new Response(i.response,{status:i.status,statusText:i.statusText,headers:d});o(f)},i.onerror=()=>{a(new TypeError("Network request failed"))},i.ontimeout=()=>{a(new TypeError("Network request timed out"))},i.onabort=()=>{a(new DOMException("The user aborted a request.","AbortError"))},t.headers&&new Headers(t.headers).forEach((d,c)=>{i.setRequestHeader(c,d)}),t.signal&&(t.signal.addEventListener("abort",()=>{i.abort()}),t.signal.aborted)){i.abort();return}i.send(n)})},no=async({input:e,init:t,onUploadProgress:r})=>{if(r){if(to())return tt({input:e,init:t,onUploadProgress:r});if(rt())return nt({input:e,init:t,onUploadProgress:r})}if(vt())return tt({input:e,init:t});if(rt())return nt({input:e,init:t});throw new Error("No request implementation available")},oo=2147483647;function ao(e,t){var r;return t?.aborted?Promise.reject((r=t.reason)!=null?r:new DOMException("The operation was aborted.","AbortError")):new Promise((n,o)=>{let a=()=>{var s;clearTimeout(i),o((s=t?.reason)!=null?s:new DOMException("The operation was aborted.","AbortError"))},i=setTimeout(()=>{t?.removeEventListener("abort",a),n()},e);t?.addEventListener("abort",a,{once:!0})})}async function io(e,t){let{retries:r,factor:n=2,minTimeout:o=1e3,maxTimeout:a=1/0,randomize:i=!0,signal:s,onRetry:d}=t,c=r>0?r:0;for(let f=0;;f++){let h=!1,u,p,b=new Promise((v,m)=>{p=m});b.catch(()=>{});let y=v=>{h||(h=!0,u=v,p?.(v))},w;try{w=await Promise.race([e(y,f+1),b])}catch(v){if(h)throw u;if(f>=c)throw v;d?.(v,f+1);let m=i?Math.random()+1:1,E=Math.min(Math.round(m*Math.max(o,1)*n**f),a,oo);await ao(E,s);continue}if(h)throw u;return w}}var ot=950,so=class extends l{constructor(){super("Access denied, please provide a valid token for this resource.")}},lo=class extends l{constructor(e){super(e??"OIDC is enabled for this project, but not for this token\'s environment.")}},co=class extends l{constructor(e){super(`Content type mismatch, ${e}.`)}},uo=class extends l{constructor(e){super(`Pathname mismatch, ${e}. Check the pathname used in upload() or put() matches the one from the client token.`)}},fo=class extends l{constructor(){super("Client token has expired.")}},po=class extends l{constructor(e){super(`File is too large, ${e}.`)}},ho=class extends l{constructor(){super("This store does not exist.")}},wo=class extends l{constructor(){super("This store has been suspended.")}},mt=class extends l{constructor(){super("Unknown error, please visit https://vercel.com/help.")}},bo=class extends l{constructor(){super("The requested blob does not exist")}},z=class extends l{constructor(){super("The blob service is currently not available. Please try again.")}},yo=class extends l{constructor(e){super(`Too many requests please lower the number of concurrent requests ${e?` - try again in ${e} seconds`:""}.`),this.retryAfter=e??0}},at=class extends l{constructor(){super("The request was aborted.")}},go=class extends l{constructor(){super("Precondition failed: ETag mismatch.")}},vo=13;function mo(){let e=null;try{e=process.env.VERCEL_BLOB_API_VERSION_OVERRIDE||process.env.NEXT_PUBLIC_VERCEL_BLOB_API_VERSION_OVERRIDE}catch{}return`${e??vo}`}function _o(){try{let e=process.env.VERCEL_BLOB_RETRIES||"10";return parseInt(e,10)}catch{return 10}}function Eo(e){let t=e.headers.get("retry-after");return new yo(t?parseInt(t,10):void 0)}async function To(e){var t,r,n;let o,a;try{let s=await e.json();o=(r=(t=s.error)==null?void 0:t.code)!=null?r:"unknown_error",a=(n=s.error)==null?void 0:n.message}catch{o="unknown_error"}a?.includes("contentType")&&a.includes("is not allowed")&&(o="content_type_not_allowed"),a?.includes(\'"pathname"\')&&a.includes("does not match the token payload")&&(o="client_token_pathname_mismatch"),a==="Token expired"&&(o="client_token_expired"),a?.includes("the file length cannot be greater than")&&(o="file_too_large"),a?.startsWith("OIDC is enabled for this project, but not for the")&&a.includes("environment.")&&(o="oidc_environment_not_allowed");let i;switch(o){case"store_suspended":i=new wo;break;case"forbidden":i=new so;break;case"oidc_environment_not_allowed":i=new lo(a);break;case"content_type_not_allowed":i=new co(a);break;case"client_token_pathname_mismatch":i=new uo(a);break;case"client_token_expired":i=new fo;break;case"file_too_large":i=new po(a);break;case"not_found":i=new bo;break;case"client_token_not_allowed":i=new l(a??"This operation is not available when using a client token. Use a read\\u2013write or OIDC token on the server.");break;case"store_not_found":i=new ho;break;case"bad_request":i=new l(a??"Bad request");break;case"service_unavailable":i=new z;break;case"rate_limited":i=Eo(e);break;case"precondition_failed":i=new go;break;case"unknown_error":case"not_allowed":default:i=new mt;break}return{code:o,error:i}}function it(e){return typeof e=="object"&&e!==null&&"name"in e&&e.name==="AbortError"}function st(e){let t=e?.aborted?e.reason:void 0;return typeof t=="object"&&t!==null&&t.name==="TimeoutError"?t:void 0}function ko(e){return e instanceof TypeError||typeof e=="object"&&e!==null&&"name"in e&&e.name==="TypeError"}async function C(e,t,r){var n,o;let a=mo(),i=await Hn(r),s=i.kind==="presigned"?void 0:i.token,d=Oo(),c=wt(e);r?.presignedUrlPayload&&(c=Jn(c,r.presignedUrlPayload));let f=`${i.storeId}:${Date.now()}:${Math.random().toString(16).slice(2)}`,h=0,u=0,p=0,b=r?.onUploadProgress||Po();t.body&&b&&(u=W(t.body)),r?.onUploadProgress&&r.onUploadProgress({loaded:0,total:u,percentage:0});let y;try{y=await io(async w=>{var v;let m;try{m=await no({input:c,init:{...t,headers:{"x-api-blob-request-id":f,"x-vercel-blob-store-id":i.storeId,"x-api-blob-request-attempt":String(h),"x-api-version":a,...b?{"x-content-length":String(u)}:{},...s!==void 0?{authorization:`Bearer ${s}`}:{},...d,...t.headers}},onUploadProgress:r?.onUploadProgress?_=>{var O;let L=u!==0?u:_;p=_;let B=u>0?Number((_/L*100).toFixed(2)):0;B===100&&u>0||(O=r.onUploadProgress)==null||O.call(r,{loaded:_,total:L,percentage:B})}:void 0})}catch(_){let O=st(t.signal);if(O){w(O);return}if(it(_)||(v=t.signal)!=null&&v.aborted){w(new at);return}if(eo(_))throw _;if(ko(_)){w(_);return}throw _}if(m.ok)return m;let{code:E,error:k}=await To(m);if(E==="unknown_error"||E==="service_unavailable"||E==="internal_server_error")throw k;w(k)},{retries:_o(),signal:(n=t.signal)!=null?n:void 0,onRetry:w=>{w instanceof Error&&T(`retrying API request to ${e}`,w.message),h=h+1}})}catch(w){let v=st(t.signal);throw v||(it(w)||(o=t.signal)!=null&&o.aborted?new at:w)}if(!y)throw new mt;return r?.onUploadProgress&&r.onUploadProgress({loaded:p,total:p,percentage:100}),await y.json()}function Oo(){let e={};try{"VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API"in process.env&&process.env.VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API!==void 0?e["x-proxy-through-alternative-api"]=process.env.VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API:"NEXT_PUBLIC_VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API"in process.env&&process.env.NEXT_PUBLIC_VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API!==void 0&&(e["x-proxy-through-alternative-api"]=process.env.NEXT_PUBLIC_VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API)}catch{}return e}function Po(){try{return process.env.VERCEL_BLOB_USE_X_CONTENT_LENGTH==="1"}catch{return!1}}var ve={jpeg:"image/jpeg",png:"image/png",webp:"image/webp",avif:"image/avif"};function Ao(e){if(typeof e!="object"||e===null)throw new l("optimizeImage must be an object, see usage");let{width:t,quality:r,format:n}=e;if(!Number.isInteger(t)||t<1||t>8192)throw new l("optimizeImage.width must be an integer between 1 and 8192");if(r!==void 0&&(!Number.isInteger(r)||r<1||r>100))throw new l("optimizeImage.quality must be an integer between 1 and 100");if(n!==void 0&&!(n in ve))throw new l(`optimizeImage.format must be one of: ${Object.keys(ve).join(", ")}`)}function Uo(e){if(e&&e!=="application/octet-stream"&&!e.startsWith("image/"))throw new l(`optimizeImage requires an image body, but the content type is "${e}"`)}function So(e,t){var r;Ao(t),e.set("width",String(t.width)),e.set("quality",String((r=t.quality)!=null?r:75)),t.format&&e.set("format",ve[t.format])}var A={cacheControlMaxAge:"x-cache-control-max-age",addRandomSuffix:"x-add-random-suffix",allowOverwrite:"x-allow-overwrite",contentType:"x-content-type",access:"x-vercel-blob-access",ifMatch:"x-if-match",ttlDays:"x-ttl-days"};function I(e){return{url:e.url,downloadUrl:e.downloadUrl,pathname:e.pathname,contentType:e.contentType,contentDisposition:e.contentDisposition,etag:e.etag,...e.expiresAt&&{expiresAt:new Date(e.expiresAt)}}}function V(e,t){let r={};if(r[A.access]=t.access,e.includes("contentType")&&t.contentType&&(r[A.contentType]=t.contentType),e.includes("addRandomSuffix")&&t.addRandomSuffix!==void 0&&(r[A.addRandomSuffix]=t.addRandomSuffix?"1":"0"),e.includes("ifMatch")&&t.ifMatch){if(t.allowOverwrite===!1)throw new l("ifMatch and allowOverwrite: false are contradictory. ifMatch is used for conditional overwrites, which requires allowOverwrite to be true.");r[A.ifMatch]=t.ifMatch,e.includes("allowOverwrite")&&t.allowOverwrite===void 0&&(r[A.allowOverwrite]="1")}return e.includes("allowOverwrite")&&t.allowOverwrite!==void 0&&(r[A.allowOverwrite]=t.allowOverwrite?"1":"0"),e.includes("cacheControlMaxAge")&&t.cacheControlMaxAge!==void 0&&(r[A.cacheControlMaxAge]=t.cacheControlMaxAge.toString()),e.includes("ttlDays")&&t.ttlDays!==void 0&&(r[A.ttlDays]=t.ttlDays.toString()),r}async function j({pathname:e,options:t,extraChecks:r,getToken:n}){if(!e)throw new l("pathname is required");if(e.length>ot)throw new l(`pathname is too long, maximum length is ${ot}`);for(let o of qn)if(e.includes(o))throw new l(`pathname cannot contain "${o}", please encode it if needed`);if(!t)throw new l("missing options, see usage");if(t.access!=="public"&&t.access!=="private")throw new l(\'access must be "private" or "public", see https://vercel.com/docs/vercel-blob\');return r&&r(t),n&&(t.token=await n(e,t)),t}function _t({allowedOptions:e,getToken:t,extraChecks:r}){return async(n,o,a)=>{let i=await j({pathname:n,options:a,extraChecks:r,getToken:t}),s=V(e,i);return ke({uploadId:i.uploadId,key:i.key,pathname:n,headers:s,options:i,parts:o})}}async function ke({uploadId:e,key:t,pathname:r,parts:n,headers:o,options:a}){let i=new URLSearchParams({pathname:r});try{let s=await C(`/mpu?${i.toString()}`,{method:"POST",headers:{...o,"content-type":"application/json","x-mpu-action":"complete","x-mpu-upload-id":e,"x-mpu-key":encodeURIComponent(t)},body:JSON.stringify(n),signal:a.abortSignal},a);return T("mpu: complete",s),I(s)}catch(s){throw s instanceof TypeError&&(s.message==="Failed to fetch"||s.message==="fetch failed")?new z:s}}function Et({allowedOptions:e,getToken:t,extraChecks:r}){return async(n,o)=>{let a=await j({pathname:n,options:o,extraChecks:r,getToken:t}),i=V(e,a),s=await Oe(n,i,a);return{key:s.key,uploadId:s.uploadId}}}async function Oe(e,t,r){T("mpu: create","pathname:",e);let n=new URLSearchParams({pathname:e});try{let o=await C(`/mpu?${n.toString()}`,{method:"POST",headers:{...t,"x-mpu-action":"create"},signal:r.abortSignal},r);return T("mpu: create",o),o}catch(o){throw o instanceof TypeError&&(o.message==="Failed to fetch"||o.message==="fetch failed")?new z:o}}function Tt(e,t){let r,n=-1/0;function o(...a){clearTimeout(r);let i=Date.now(),s=t-(i-n);s<=0?(n=i,r=void 0,e.apply(this,a)):r=setTimeout(()=>{n=Date.now(),r=void 0,e.apply(this,a)},s)}return o.cancel=()=>{clearTimeout(r),r=void 0},o}function kt({allowedOptions:e,getToken:t,extraChecks:r}){return async(n,o,a)=>{let i=await j({pathname:n,options:a,extraChecks:r,getToken:t}),s=V(e,i);if(Te(o))throw new l("Body must be a string, buffer or stream. You sent a plain JavaScript object, double check what you\'re trying to upload.");return{etag:(await Pe({uploadId:i.uploadId,key:i.key,pathname:n,part:{blob:o,partNumber:i.partNumber},headers:s,options:i})).etag,partNumber:i.partNumber}}}async function Pe({uploadId:e,key:t,pathname:r,headers:n,options:o,internalAbortController:a=new AbortController,part:i}){var s,d,c;let f=new URLSearchParams({pathname:r}),h=C(`/mpu?${f.toString()}`,{signal:a.signal,method:"POST",headers:{...n,"x-mpu-action":"upload","x-mpu-key":encodeURIComponent(t),"x-mpu-upload-id":e,"x-mpu-part-number":i.partNumber.toString()},body:i.blob},o);function u(){var b;a.abort((b=o.abortSignal)==null?void 0:b.reason)}(s=o.abortSignal)!=null&&s.aborted?u():(d=o.abortSignal)==null||d.addEventListener("abort",u);let p=await h;return(c=o.abortSignal)==null||c.removeEventListener("abort",u),p}var Ot=typeof window<"u"?6:8,me=8*1024*1024,D=Ot*me*2;function Ro({uploadId:e,key:t,pathname:r,stream:n,headers:o,options:a,totalToLoad:i}){T("mpu: upload init","key:",t);let s=new AbortController;return new Promise((d,c)=>{let f=[],h=[],u=n.getReader(),p=0,b=!1,y=1,w=!1,v=0,m=!1,E=0,k=[],_=0,O,L={};a.onUploadProgress&&(O=Tt(()=>{var g;let P=Object.values(L).reduce((H,q)=>H+q,0),U=i||P,M=i>0?Number(((P/i||P)*100).toFixed(2)):0;(g=a.onUploadProgress)==null||g.call(a,{loaded:P,total:U,percentage:M})},150)),B().catch(F);async function B(){for(T("mpu: upload read start","activeUploads:",p,"currentBytesInMemory:",`${v}/${D}`,"bytesSent:",E),b=!0;v<D&&!w;)try{let{value:g,done:P}=await u.read();if(P){m=!0,T("mpu: upload read consumed the whole stream"),k.length>0?(f.push({partNumber:y++,blob:new Blob(k,{type:"application/octet-stream"})}),J()):p===0&&(u.releaseLock(),d(h)),b=!1;return}v+=g.byteLength;let U=0;for(;U<g.byteLength;){let M=me-_,H=Math.min(U+M,g.byteLength),q=g.slice(U,H);k.push(q),_+=q.byteLength,U=H,_===me&&(f.push({partNumber:y++,blob:new Blob(k,{type:"application/octet-stream"})}),k=[],_=0,J())}}catch(g){F(g)}T("mpu: upload read end","activeUploads:",p,"currentBytesInMemory:",`${v}/${D}`,"bytesSent:",E),b=!1}async function Wt(g){p++,T("mpu: upload send part start","partNumber:",g.partNumber,"size:",g.blob.size,"activeUploads:",p,"currentBytesInMemory:",`${v}/${D}`,"bytesSent:",E);try{let P=a.onUploadProgress?M=>{L[g.partNumber]=M.loaded,O&&O()}:void 0,U=await Pe({uploadId:e,key:t,pathname:r,headers:o,options:{...a,onUploadProgress:P},internalAbortController:s,part:g});if(T("mpu: upload send part end","partNumber:",g.partNumber,"activeUploads",p,"currentBytesInMemory:",`${v}/${D}`,"bytesSent:",E),w)return;if(h.push({partNumber:g.partNumber,etag:U.etag}),v-=g.blob.size,p--,E+=g.blob.size,f.length>0&&J(),m){p===0&&(u.releaseLock(),d(h));return}b||B().catch(F)}catch(P){F(P)}}function J(){if(!w)for(T("send parts","activeUploads",p,"partsToUpload",f.length);p<Ot&&f.length>0;){let g=f.shift();g&&Wt(g)}}function F(g){w||(w=!0,O?.cancel(),s.abort(),u.releaseLock(),g instanceof TypeError&&(g.message==="Failed to fetch"||g.message==="fetch failed")?c(new z):c(g))}})}function Pt({allowedOptions:e,getToken:t,extraChecks:r}){return async(n,o)=>{let a=await j({pathname:n,options:o,extraChecks:r,getToken:t}),i=V(e,a),s=await Oe(n,i,a);return{key:s.key,uploadId:s.uploadId,async uploadPart(d,c){if(Te(c))throw new l("Body must be a string, buffer or stream. You sent a plain JavaScript object, double check what you\'re trying to upload.");return{etag:(await Pe({uploadId:s.uploadId,key:s.key,pathname:n,part:{partNumber:d,blob:c},headers:i,options:a})).etag,partNumber:d}},async complete(d){return ke({uploadId:s.uploadId,key:s.key,pathname:n,parts:d,headers:i,options:a})}}}}async function xo(e,t,r,n){T("mpu: init","pathname:",e,"headers:",r);let o={...n,onUploadProgress:void 0};if(n.maximumSizeInBytes!==void 0&&!yt(t)&&W(t)>n.maximumSizeInBytes)throw new l(`Body size of ${W(t)} bytes exceeds the maximum allowed size of ${n.maximumSizeInBytes} bytes`);let a=await Oe(e,r,o),i=W(t),s=await ut(t),d=await Ro({uploadId:a.uploadId,key:a.key,pathname:e,stream:s,headers:r,options:n,totalToLoad:i});return await ke({uploadId:a.uploadId,key:a.key,pathname:e,parts:d,headers:r,options:o})}function G({allowedOptions:e,getToken:t,getPresignedUrlPayload:r,extraChecks:n}){return async function(a,i,s){var d;if(!i)throw new l("body is required");if(Te(i))throw new l("Body must be a string, buffer or stream. You sent a plain JavaScript object, double check what you\'re trying to upload.");let c=await j({pathname:a,options:s,extraChecks:n,getToken:t}),f=await r?.(a,c),h={...c,presignedUrlPayload:f},u=V(e,c);if(c.optimizeImage){if(c.multipart===!0)throw new l("optimizeImage cannot be combined with multipart uploads");Uo((d=c.contentType)!=null?d:typeof Blob<"u"&&i instanceof Blob?i.type:void 0);let y=new URLSearchParams({pathname:a});So(y,c.optimizeImage);let w=await C(`/put-optimized?${y.toString()}`,{method:"POST",body:i,headers:u,signal:c.abortSignal},h);return I(w)}if(c.multipart===!0)return xo(a,i,u,h);let p=c.onUploadProgress?Tt(c.onUploadProgress,100):void 0,b=new URLSearchParams({pathname:a});try{let y=await C(`/?${b.toString()}`,{method:"PUT",body:i,headers:u,signal:c.abortSignal},{...h,onUploadProgress:p});return I(y)}catch(y){throw p?.cancel(),y}}}var At="vercel-blob-valid-until",Ut="vercel-blob-maximum-size-in-bytes",St="vercel-blob-allowed-content-types",Rt="vercel-blob-add-random-suffix",xt="vercel-blob-allow-overwrite",Ct="vercel-blob-cache-control-max-age",_e="vercel-blob-if-match",It="vercel-blob-ttl-days",Lt="vercel-blob-callback-url",Bt="vercel-blob-callback-token-payload",Co=[Rt,xt,St,Ct,Bt,Lt,_e,Ut,It,At],Mt=4096,Nt=8192;function Io(e,t){let[r]=e.split("/"),n=`${r}/*`;return t.includes(e)||(r?t.includes(n):!1)}function Lo(e,t,r){if(e?.length&&t?.length){for(let n of e)if(!Io(n,t))throw new Error(`${r}: allowedContentTypes entry "${n}" is not permitted by the delegation token.`)}}function Bo(e,t,r,n,o){if(t!==void 0&&r!==void 0&&o==="lte"&&t>r)throw new Error(`${n}: ${e} must be \\u2264 delegation (${String(r)}).`)}function Mo(e){if(typeof URL<"u"&&typeof URL.canParse=="function")return URL.canParse(e);try{return new URL(e),!0}catch{return!1}}function No(e,t){if(e){if(typeof e.callbackUrl!="string"||e.callbackUrl.length===0)throw new Error(`${t}: onUploadCompleted.callbackUrl must be a non-empty string.`);if(e.callbackUrl.length>Mt)throw new Error(`${t}: onUploadCompleted.callbackUrl is too long.`);if(!Mo(e.callbackUrl))throw new Error(`${t}: onUploadCompleted.callbackUrl must be a valid URL.`);if(e.tokenPayload!==void 0&&e.tokenPayload!==null){if(typeof e.tokenPayload!="string")throw new Error(`${t}: onUploadCompleted.tokenPayload must be a string.`);if(e.tokenPayload.length>Nt)throw new Error(`${t}: onUploadCompleted.tokenPayload is too long.`)}}}var lt=365*24*60*60,ct=730,Do=256,Vo=/[\\x00-\\x1f\\x7f]/;function jo(e,t){if(e.cacheControlMaxAge!==void 0){let r=e.cacheControlMaxAge;if(!Number.isInteger(r)||r<0||r>lt)throw new Error(`${t}: cacheControlMaxAge must be an integer between 0 and ${lt}.`)}if(e.ifMatch!==void 0){let r=e.ifMatch;if(typeof r!="string"||r.length===0)throw new Error(`${t}: ifMatch must be a non-empty string.`);if(r.length>Do)throw new Error(`${t}: ifMatch is too long.`);if(Vo.test(r))throw new Error(`${t}: ifMatch contains disallowed control characters.`)}if(e.ttlDays!==void 0){let r=e.ttlDays;if(!Number.isInteger(r)||r<1||r>ct)throw new Error(`${t}: ttlDays must be an integer between 1 and ${ct}.`)}}function $o(e){return[...e].sort((t,r)=>t<r?-1:t>r?1:0).join(",")}function Fo(e){let{delegationValidUntil:t,urlOptions:r,nowMs:n}=e,o;if(r?.validUntil!==void 0){if(typeof r.validUntil!="number"||!Number.isFinite(r.validUntil))throw new Error("presignUrl: validUntil must be a finite number (ms).");o=Math.trunc(r.validUntil)}else o=Math.trunc(t);if(Number.isFinite(t)&&(o=Math.min(o,Math.trunc(t))),o<=n)throw new Error("presignUrl: resolved URL expiry is not after the current time; issue a new delegation token or pass a later validUntil.");return o}function Ho(e){let{operation:t,delegation:r,urlOptions:n,nowMs:o}=e,a="presignUrl",i=Fo({delegationValidUntil:r.validUntil,urlOptions:n,nowMs:o}),s=Math.trunc(r.validUntil),d=[];if(i<s&&d.push([At,String(i)]),t==="delete")return n?.ifMatch!==void 0&&d.push([_e,n.ifMatch]),d;if(t!=="put"||!n)return d;if(Lo(n.allowedContentTypes,r.allowedContentTypes,a),Bo("maximumSizeInBytes",n.maximumSizeInBytes,r.maximumSizeInBytes,a,"lte"),jo(n,a),No(n.onUploadCompleted,a),n.allowedContentTypes!==void 0){let c=$o(n.allowedContentTypes);if(c.length>16384)throw new Error(`${a}: allowedContentTypes query value is too long.`);d.push([St,c])}if(n.maximumSizeInBytes!==void 0&&d.push([Ut,String(Math.trunc(n.maximumSizeInBytes))]),n.addRandomSuffix!==void 0&&d.push([Rt,n.addRandomSuffix?"true":"false"]),n.allowOverwrite!==void 0&&d.push([xt,n.allowOverwrite?"true":"false"]),n.cacheControlMaxAge!==void 0&&d.push([Ct,String(Math.trunc(n.cacheControlMaxAge))]),n.ifMatch!==void 0&&d.push([_e,n.ifMatch]),n.ttlDays!==void 0&&d.push([It,String(n.ttlDays)]),n.onUploadCompleted!==void 0){let{callbackUrl:c,tokenPayload:f}=n.onUploadCompleted;if(c.length>Mt)throw new Error(`${a}: onUploadCompleted.callbackUrl is too long.`);if(d.push([Lt,c]),f!=null&&f!==""){if(f.length>Nt)throw new Error(`${a}: onUploadCompleted.tokenPayload is too long.`);d.push([Bt,f])}}return d}function qo(e){let t=e.replace(/-/g,"+").replace(/_/g,"/"),r=4-t.length%4;if(r!==4&&(t+="=".repeat(r)),typeof atob=="function")return atob(t);if(typeof Buffer<"u")return Buffer.from(t,"base64").toString("utf8");throw new l("Cannot decode base64: no atob or Buffer available.")}function Yo(e){let t=e.indexOf(".");if(t<0)return null;let r=e.slice(0,t);try{return JSON.parse(qo(r))}catch{return null}}function Wo(e){if(typeof Buffer<"u")return Buffer.from(e.buffer,e.byteOffset,e.byteLength).toString("base64");let t="";for(let r=0;r<e.length;r++)t+=String.fromCharCode(e[r]);return btoa(t)}async function Xo(e,t){var r;if(!((r=globalThis.crypto)!=null&&r.subtle))throw new l("HMAC is not available: expected globalThis.crypto.subtle (Node 20+ or a modern browser).");let n=new TextEncoder,o=await globalThis.crypto.subtle.importKey("raw",n.encode(e),{name:"HMAC",hash:"SHA-256"},!1,["sign"]),a=await globalThis.crypto.subtle.sign("HMAC",o,n.encode(t));return zo(Wo(new Uint8Array(a)))}function zo(e){return e.replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"")}async function Dt(e,t){var r,n,o,a;if(!e?.clientSigningToken||!e?.delegationToken)throw new l("`clientSigningToken` and `delegationToken` from `issueSignedToken` are required.");let i=Yo(e.delegationToken);if(!i)throw new l("Invalid or unreadable `delegationToken` payload.");let s=i.pathname;if(s&&s!=="*"&&t.pathname!==s)throw new l(`Blob path does not match the signed token scope; expected \\`${s}\\`, got \\`${t.pathname}\\`.`);if(Number.isFinite(i.validUntil)&&Date.now()>i.validUntil)throw new l("The signed delegation has expired; issue a new token first.");if(t.operation==="get"&&!((r=i.operations)!=null&&r.includes("get")))throw new l(\'The delegation token is not valid for `GET` requests. Include `"get"` in `operations` when calling `issueSignedToken`.\');if(t.operation==="head"&&!((n=i.operations)!=null&&n.includes("head")))throw new l(\'The delegation token is not valid for `HEAD` requests. Include `"head"` in `operations` when calling `issueSignedToken`.\');if(t.operation==="put"&&!((o=i.operations)!=null&&o.includes("put")))throw new l(\'The delegation token is not valid for presigned write requests. Include `"put"` in `operations` when calling `issueSignedToken`.\');if(t.operation==="delete"&&!((a=i.operations)!=null&&a.includes("delete")))throw new l(\'The delegation token is not valid for presigned delete requests. Include `"delete"` in `operations` when calling `issueSignedToken`.\');let d={validUntil:i.validUntil,maximumSizeInBytes:i.maximumSizeInBytes,allowedContentTypes:i.allowedContentTypes},c;try{c=Ho({operation:t.operation,delegation:d,urlOptions:t,nowMs:Date.now()})}catch(u){let p=u instanceof Error?u.message:String(u);throw new l(p)}let f=Go(t.pathname,c,t.operation),h=await Xo(e.clientSigningToken,f);return{delegationToken:e.delegationToken,signature:h,params:Object.fromEntries(c)}}function Go(e,t,r){var n;let o=[`operation=${r}`,`pathname=${e}`];for(let a of Co){let i=(n=t.find(([s])=>s===a))==null?void 0:n[1];i&&o.push(`${a}=${i}`)}return o.sort((a,i)=>Jo(a,i)),o.join(`\n`)}var dt=new TextEncoder;function Jo(e,t){let r=dt.encode(e),n=dt.encode(t),o=Math.min(r.length,n.length);for(let a=0;a<o;a++){let i=r[a]-n[a];if(i!==0)return i}return r.length-n.length}async function Ko(e,t={access:"public"}){var r;let n=(r=t.access)!=null?r:"public",o=e.endsWith("/")?e:`${e}/`,a={};a[A.access]=n,a[A.addRandomSuffix]="0";let i=new URLSearchParams({pathname:o}),s=await C(`/?${i.toString()}`,{method:"PUT",headers:a,signal:t.abortSignal},t);return{url:s.url,pathname:s.pathname}}function $(e){return function(r){if(!r.token.startsWith("vercel_blob_client_"))throw new l(`${e} must be called with a client token`);if(r.addRandomSuffix!==void 0||r.allowOverwrite!==void 0||r.cacheControlMaxAge!==void 0||r.ttlDays!==void 0)throw new l(`${e} doesn\'t allow \\`addRandomSuffix\\`, \\`cacheControlMaxAge\\`, \\`allowOverwrite\\` or \\`ttlDays\\`. Configure these options at the server side when generating client tokens.`)}}var xa=G({allowedOptions:["contentType"],extraChecks:$("client/`put`")}),Ca=Et({allowedOptions:["contentType"],extraChecks:$("client/`createMultipartUpload`")}),Ia=Pt({allowedOptions:["contentType"],extraChecks:$("client/`createMultipartUpload`")}),La=kt({allowedOptions:["contentType"],extraChecks:$("client/`multipartUpload`")}),Ba=_t({allowedOptions:["contentType"],extraChecks:$("client/`completeMultipartUpload`")}),Ma=G({allowedOptions:["contentType"],extraChecks(e){if(e.handleUploadUrl===void 0)throw new l("client/`upload` requires the \'handleUploadUrl\' parameter");if(e.addRandomSuffix!==void 0||e.allowOverwrite!==void 0||e.cacheControlMaxAge!==void 0||e.ifMatch!==void 0||e.ttlDays!==void 0)throw new l("client/`upload` doesn\'t allow `addRandomSuffix`, `cacheControlMaxAge`, `allowOverwrite`, `ifMatch` or `ttlDays`. Configure these options at the server side when generating client tokens.")},async getToken(e,t){var r,n;return ra({handleUploadUrl:t.handleUploadUrl,pathname:e,clientPayload:(r=t.clientPayload)!=null?r:null,multipart:(n=t.multipart)!=null?n:!1,headers:t.headers})}}),Na=G({allowedOptions:["contentType"],extraChecks(e){if(e.handleUploadUrl===void 0)throw new l("client/`upload` requires the \'handleUploadUrl\' parameter");if(e.addRandomSuffix!==void 0||e.allowOverwrite!==void 0||e.cacheControlMaxAge!==void 0||e.ifMatch!==void 0||e.ttlDays!==void 0)throw new l("client/`uploadPresigned` doesn\'t allow `addRandomSuffix`, `cacheControlMaxAge`, `allowOverwrite`, `ifMatch` or `ttlDays`. Configure these options at the server side when generating presigned URLs.")},async getPresignedUrlPayload(e,t){var r,n;return na({pathname:e,handleUploadUrl:t.handleUploadUrl,clientPayload:(r=t.clientPayload)!=null?r:null,multipart:(n=t.multipart)!=null?n:!1,headers:t.headers})}});async function jt(e){return globalThis.crypto.subtle.importKey("raw",new TextEncoder().encode(e),{name:"HMAC",hash:"SHA-256"},!1,["sign","verify"])}async function Qo(e,t){let r=await globalThis.crypto.subtle.sign("HMAC",await jt(t),new TextEncoder().encode(e));return Array.from(new Uint8Array(r),n=>n.toString(16).padStart(2,"0")).join("")}function Zo(e){var t;let r=e.trim().match(/-----BEGIN PUBLIC KEY-----([^-]*)-----END PUBLIC KEY-----/s),n=(t=r?.[1])==null?void 0:t.replace(/\\s+/g,"");if(n)try{let o=atob(n),a=new Uint8Array(o.length);for(let i=0;i<o.length;i++)a[i]=o.charCodeAt(i);return a}catch{return}}async function ea({webhookPublicKey:e,signature:t,body:r}){var n;if(typeof t!="string"||!/^[0-9a-fA-F]+$/.test(t)||t.length!==128)return!1;let o=Zo(e);if(!((n=globalThis.crypto)!=null&&n.subtle)||!o)return!1;try{let a=await globalThis.crypto.subtle.importKey("spki",o,{name:"Ed25519"},!1,["verify"]);return await globalThis.crypto.subtle.verify("Ed25519",a,$t(t),new TextEncoder().encode(r))}catch{return!1}}async function ta({token:e,signature:t,body:r}){var n;return typeof t!="string"||!/^[0-9a-fA-F]{64}$/.test(t)||!((n=globalThis.crypto)!=null&&n.subtle)?!1:globalThis.crypto.subtle.verify("HMAC",await jt(e),$t(t),new TextEncoder().encode(r))}function $t(e){if(e.length%2!==0||!/^[0-9a-fA-F]*$/.test(e))throw new RangeError("Expected an even-length hexadecimal string");let t=new Uint8Array(e.length/2);for(let r=0;r<e.length;r+=2)t[r/2]=Number.parseInt(e.substring(r,r+2),16);return t}function Vt(e){let t=atob(e),r=new Uint8Array(t.length);for(let n=0;n<t.length;n++)r[n]=t.charCodeAt(n);return new TextDecoder().decode(r)}function Da(e){let[,,,,t]=e.split("_"),r=Vt(t??"").split(".")[1],n=Vt(r??"");return JSON.parse(n)}var Ft={generateClientToken:"blob.generate-client-token",generatePresignedUrl:"blob.generate-presigned-url",uploadCompleted:"blob.upload-completed"};async function Va({token:e,request:t,body:r,onBeforeGenerateToken:n,onUploadCompleted:o}){var a,i,s,d;let c=Ee({token:e}),f=r.type;switch(f){case"blob.generate-client-token":{let{pathname:h,clientPayload:u,multipart:p}=r.payload,b=await n(h,u,p),y=(a=b.tokenPayload)!=null?a:u,{callbackUrl:w,...v}=b,m=w;o&&!m&&(m=Yt(t)),!o&&m&&console.warn("callbackUrl was provided but onUploadCompleted is not defined. The callback will not be handled.");let E=3600,k=new Date,_=(i=b.validUntil)!=null?i:k.setSeconds(k.getSeconds()+E);return{type:f,clientToken:await oa({...v,token:c,pathname:h,onUploadCompleted:m?{callbackUrl:m,tokenPayload:y}:void 0,validUntil:_})}}case"blob.upload-completed":{let h="x-vercel-signature",u="credentials"in t?(s=t.headers.get(h))!=null?s:"":(d=t.headers[h])!=null?d:"";if(!u)throw new l("Missing callback signature");if(!await ta({token:c,signature:u,body:JSON.stringify(r)}))throw new l("Invalid callback signature");return o&&await o({...r.payload,blob:I(r.payload.blob)}),{type:f,response:"ok"}}default:throw new l("Invalid event type")}}async function ja({body:e,request:t,webhookPublicKey:r,getSignedToken:n,onUploadCompleted:o}){var a,i,s,d;let c=r??process.env.BLOB_WEBHOOK_PUBLIC_KEY;if(!c)throw new l("Missing webhook public key");let f=e.type;switch(f){case"blob.generate-presigned-url":{let{pathname:h,clientPayload:u,multipart:p}=e.payload,{token:b,urlOptions:y={}}=await n(h,u,p),w=(i=(a=y?.tokenPayload)!=null?a:u)!=null?i:void 0,{callbackUrl:v}=y,m=v;o&&!m&&(m=Yt(t)),!o&&m&&console.warn("callbackUrl was provided but onUploadCompleted is not defined. The callback will not be handled.");let E={...y,onUploadCompleted:m?{callbackUrl:m,tokenPayload:w}:void 0},k=await Dt(b,{...E,operation:"put",pathname:h});return{type:f,presignedUrlPayload:k}}case"blob.upload-completed":{let h="x-vercel-signature",u="credentials"in t?(s=t.headers.get(h))!=null?s:"":(d=t.headers[h])!=null?d:"";if(!u)throw new l("Missing callback signature");if(!await ea({webhookPublicKey:c,signature:u,body:JSON.stringify(e)}))throw new l("Invalid callback signature");return o&&await o({...e.payload,blob:I(e.payload.blob)}),{type:f,response:"ok"}}default:throw new l("Invalid event type")}}async function ra(e){let{handleUploadUrl:t,pathname:r}=e,n=qt(t)?t:Ht(t),o={type:Ft.generateClientToken,payload:{pathname:r,clientPayload:e.clientPayload,multipart:e.multipart}},a=await fetch(n,{method:"POST",body:JSON.stringify(o),headers:{"content-type":"application/json",...e.headers},signal:e.abortSignal});if(!a.ok)throw new l("Failed to  retrieve the client token");try{let{clientToken:i}=await a.json();return i}catch{throw new l("Failed to retrieve the client token")}}async function na(e){let{handleUploadUrl:t,pathname:r}=e,n=qt(t)?t:Ht(t),o={type:Ft.generatePresignedUrl,payload:{pathname:r,clientPayload:e.clientPayload,multipart:e.multipart}},a=await fetch(n,{method:"POST",body:JSON.stringify(o),headers:{"content-type":"application/json",...e.headers},signal:e.abortSignal});if(!a.ok)throw new l("Failed to retrieve the presigned URL");try{let{presignedUrlPayload:i}=await a.json();if(i)return i;throw new l("Missing presignedUrlPayload")}catch(i){throw i instanceof l?i:new l("Failed to retrieve the presigned URL")}}function Ht(e){return new URL(e,location.href).href}function qt(e){try{return!!new URL(e)}catch{return!1}}async function oa({token:e,...t}){var r;if(typeof window<"u")throw new l(\'"generateClientTokenFromReadWriteToken" must be called from a server environment\');if(t.ifMatch&&t.allowOverwrite===!1)throw new l("ifMatch and allowOverwrite: false are contradictory. ifMatch is used for conditional overwrites, which requires allowOverwrite to be true.");t.ifMatch&&t.allowOverwrite===void 0&&(t.allowOverwrite=!0);let n=new Date;n.setSeconds(n.getSeconds()+30);let o=Ee({token:e}),a=X(o)||null;if(!a)throw new l(e?"Invalid `token` parameter":"Invalid `BLOB_READ_WRITE_TOKEN`");let i=Buffer.from(JSON.stringify({...t,validUntil:(r=t.validUntil)!=null?r:n.getTime()})).toString("base64"),s=await Qo(i,o);return`vercel_blob_client_${a}_${Buffer.from(`${s}.${i}`).toString("base64")}`}function Yt(e){let t=aa(e.url);if(!t){console.warn("onUploadCompleted provided but no callbackUrl could be determined. Please provide a callbackUrl in onBeforeGenerateToken or set the VERCEL_BLOB_CALLBACK_URL environment variable.");return}if(process.env.VERCEL_BLOB_CALLBACK_URL)return`${process.env.VERCEL_BLOB_CALLBACK_URL}${t}`;if(process.env.VERCEL!=="1"){console.warn("onUploadCompleted provided but no callbackUrl could be determined. Please provide a callbackUrl in onBeforeGenerateToken or set the VERCEL_BLOB_CALLBACK_URL environment variable.");return}if(process.env.VERCEL_ENV==="preview"){if(process.env.VERCEL_BRANCH_URL)return`https://${process.env.VERCEL_BRANCH_URL}${t}`;if(process.env.VERCEL_URL)return`https://${process.env.VERCEL_URL}${t}`}if(process.env.VERCEL_ENV==="production"&&process.env.VERCEL_PROJECT_PRODUCTION_URL)return`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}${t}`}function aa(e){try{let t=new URL(e,"https://dummy.com");return t.pathname+t.search}catch{return null}}export{Ba as completeMultipartUpload,Ko as createFolder,Ca as createMultipartUpload,Ia as createMultipartUploader,oa as generateClientTokenFromReadWriteToken,Da as getPayloadFromClientToken,Va as handleUpload,ja as handleUploadPresigned,xa as put,Ma as upload,La as uploadPart,Na as uploadPresigned};\n' }
};

// src/lib/app.js
var HERE_DIR3 = path8.dirname(fileURLToPath3(import.meta.url));
var ROOT3 = path8.basename(HERE_DIR3) === "lib" ? path8.resolve(HERE_DIR3, "..") : HERE_DIR3;
var PUBLIC_DIR = path8.join(ROOT3, "public");
var ASSETS_DIR = path8.join(ROOT3, "assets");
var CLOUD = isCloudMode();
var DATA_DIR = CLOUD ? path8.join(os4.tmpdir(), "reelpost-data") : process.env.REELPOST_DATA_DIR ? path8.resolve(process.env.REELPOST_DATA_DIR) : path8.join(ROOT3, "data");
var CLIPS_DIR = path8.join(DATA_DIR, "clips");
var TMP_BASE = path8.join(DATA_DIR, "tmp");
var LOG_FILE = path8.join(DATA_DIR, "app.log");
var AUTH_COOKIE = "rp_auth";
var CLIP_STALE_MS = 330 * 1e3;
function errMsg(e) {
  return e && e.message != null ? e.message : String(e);
}
function background(promise) {
  try {
    waitUntil(promise);
  } catch {
  }
  if (promise && typeof promise.catch === "function") promise.catch(() => {
  });
}
function sendJson(res, obj, status = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}
function readJsonBody(req, limit = 4 * 1024 * 1024) {
  if (req.body !== void 0 && req.body !== null) {
    try {
      if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
        return Promise.resolve(req.body);
      }
      const t = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body);
      const o = t.trim() ? JSON.parse(t) : {};
      return Promise.resolve(o && typeof o === "object" ? o : {});
    } catch {
      return Promise.resolve({});
    }
  }
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let bad = false;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        bad = true;
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (bad) {
        resolve({});
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString("utf8").trim();
        const o = text ? JSON.parse(text) : {};
        resolve(o && typeof o === "object" ? o : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}
function requestUrl(req) {
  const url = new URL(req.url || "/", "http://localhost");
  if (url.pathname === "/api/index" && url.searchParams.has("__rp")) {
    const rest = url.searchParams.getAll("__rp")[0] || "";
    url.searchParams.delete("__rp");
    url.pathname = "/api/" + String(rest).replace(/^\/+/, "");
  } else if (url.searchParams.has("__path")) {
    const rest = url.searchParams.get("__path") || "/";
    url.searchParams.delete("__path");
    url.pathname = "/" + String(rest).replace(/^\/+/, "");
  } else if (url.pathname === "/server.js") {
    url.pathname = "/";
  }
  return url;
}
function toWebRequest(req) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (v === void 0) continue;
    try {
      headers.set(k, Array.isArray(v) ? v.join(", ") : String(v));
    } catch {
    }
  }
  const host = req.headers?.host || "localhost";
  const proto = String(req.headers?.["x-forwarded-proto"] || "").split(",")[0].trim() || "https";
  const u = requestUrl(req);
  return new Request(`${proto}://${host}${u.pathname}${u.search}`, {
    method: req.method || "GET",
    headers
  });
}
function getState(app) {
  return loadStateForClient(app.store, pool, { fmtTime });
}
function payload(app, extra = {}) {
  return {
    ...extra,
    state: getState(app),
    serverTime: Date.now(),
    cloud: CLOUD,
    storage: app && app.storage && app.storage.mode ? app.storage.mode() : "local"
  };
}
var BLOB_REQUIRED_MSG = "Ye feature (video upload / Short Clip) Vercel Blob storage maangta hai. URL source se auto-post bina Blob ke chalta hai.";
function storageFallback(app) {
  return CLOUD && !!(app && app.storage && app.storage.mode && app.storage.mode() === "fallback");
}
function fileExists(p) {
  try {
    return !!p && fs12.statSync(p).isFile();
  } catch {
    return false;
  }
}
function rmrfQuiet(p) {
  try {
    fs12.rmSync(p, { recursive: true, force: true });
  } catch {
  }
}
function authConfig() {
  const password = process.env.APP_PASSWORD || "";
  const secret = process.env.APP_SECRET || "reelpost::" + password;
  return { required: !!password, password, secret };
}
function authToken() {
  const { password, secret } = authConfig();
  return crypto2.createHmac("sha256", secret).update("reelpost-auth-v1:" + password).digest("hex");
}
function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}
function safeEq(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  if (x.length !== y.length) return false;
  return crypto2.timingSafeEqual(x, y);
}
function isAuthed(req) {
  const cfg = authConfig();
  if (!cfg.required) return true;
  const cookies = parseCookies(req.headers?.cookie || "");
  const got = cookies[AUTH_COOKIE];
  if (!got) return false;
  return safeEq(got, authToken());
}
function authCookie(req, value, maxAgeSec) {
  const https2 = String(req.headers?.["x-forwarded-proto"] || "").includes("https") || !!process.env.VERCEL || req.socket?.encrypted;
  const parts = [
    `${AUTH_COOKIE}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`
  ];
  if (https2) parts.push("Secure");
  return parts.join("; ");
}
function tickAuthorized(req, url) {
  const secret = process.env.CRON_SECRET || process.env.REELPOST_TICK_SECRET || "";
  if (!secret) return false;
  const auth = String(req.headers?.authorization || "");
  if (safeEq(auth, "Bearer " + secret)) return true;
  const key = url.searchParams.get("key") || "";
  return !!key && safeEq(key, secret);
}
function schedulerRequest(req) {
  const h = req.headers || {};
  if (h["x-vercel-cron-schedule"]) return true;
  if (/vercel-cron/i.test(String(h["user-agent"] || ""))) return true;
  return /schedule/i.test(String(h["ce-type"] || ""));
}
var IDLE_CLIP_STATUS = "Link paste karo \u2192 length + count choose karo \u2192 START.";
function freshJob() {
  return {
    id: 0,
    running: false,
    status: IDLE_CLIP_STATUS,
    statusColor: "muted",
    clips: [],
    sec: 30,
    count: 1,
    toast: "",
    toastSeq: 0,
    updatedAt: 0
  };
}
function normalizeJob(o) {
  const j = freshJob();
  if (!o || typeof o !== "object") return j;
  j.id = Number(o.id) || 0;
  j.running = !!o.running;
  j.status = typeof o.status === "string" ? o.status : j.status;
  j.statusColor = typeof o.statusColor === "string" ? o.statusColor : "muted";
  j.sec = Number(o.sec) || 30;
  j.count = Number(o.count) || 1;
  j.toast = typeof o.toast === "string" ? o.toast : "";
  j.toastSeq = Number(o.toastSeq) || 0;
  j.updatedAt = Number(o.updatedAt) || 0;
  j.clips = Array.isArray(o.clips) ? o.clips.filter((c) => c && typeof c === "object").map((c) => ({
    index: Number(c.index) || 0,
    startMs: Number(c.startMs) || 0,
    endMs: Number(c.endMs) || 0,
    vertical: !!c.vertical,
    saved: !!c.saved,
    pathname: c.pathname ? String(c.pathname) : "",
    file: ""
  })) : [];
  return j;
}
var ClipManager = class {
  constructor(app) {
    this.storage = app.storage;
    this.store = app.store;
    this.cloud = app.cloud;
    this.job = freshJob();
    this.jobLocal = false;
    this._persistChain = Promise.resolve();
    this._persistTimer = null;
    this._lastPersistAt = 0;
  }
  async init() {
    if (!this.cloud) return;
    try {
      const o = await this.storage.readJson(CLIPJOB_KEY, { useCache: false });
      if (o) this.job = normalizeJob(o);
    } catch (e) {
      L.w("clipjob load fail: " + errMsg(e));
    }
    await this.expireIfStale();
  }
  serializeJob(j = this.job) {
    return {
      id: j.id,
      running: !!j.running,
      status: j.status,
      statusColor: j.statusColor,
      sec: j.sec,
      count: j.count,
      toast: j.toast,
      toastSeq: j.toastSeq,
      updatedAt: j.updatedAt,
      clips: (j.clips || []).map((c) => ({
        index: c.index,
        startMs: c.startMs,
        endMs: c.endMs,
        vertical: !!c.vertical,
        saved: !!c.saved,
        pathname: c.pathname || ""
      }))
    };
  }
  persist() {
    if (!this.cloud) return Promise.resolve();
    this.job.updatedAt = Date.now();
    const snapshot = JSON.stringify(this.serializeJob());
    this._persistChain = this._persistChain.catch(() => {
    }).then(() => this.storage.writeText(CLIPJOB_KEY, snapshot, "application/json")).catch((e) => {
      L.w("clipjob save fail: " + errMsg(e));
    });
    return this._persistChain;
  }
  persistThrottled() {
    if (!this.cloud || !this.jobLocal) return;
    const now = Date.now();
    if (now - this._lastPersistAt >= 1500) {
      this._lastPersistAt = now;
      this.persist();
      return;
    }
    if (this._persistTimer) return;
    this._persistTimer = setTimeout(() => {
      this._persistTimer = null;
      this._lastPersistAt = Date.now();
      this.persist();
    }, 1600);
    if (this._persistTimer.unref) this._persistTimer.unref();
  }
  async loadFromBlob() {
    if (!this.cloud) return;
    try {
      const o = await this.storage.readJson(CLIPJOB_KEY, { useCache: false });
      if (o) this.job = normalizeJob(o);
    } catch (e) {
      L.w("clipjob read fail: " + errMsg(e));
    }
  }
  async expireIfStale() {
    if (!this.cloud) return false;
    if (this.job.running && Date.now() - (this.job.updatedAt || 0) > CLIP_STALE_MS) {
      this.job.running = false;
      this.job.status = "\u274C Fail: time limit (5 min) \u2014 dobara try karo.";
      this.job.statusColor = "red";
      this.job.clips = [];
      this.job.toast = "Clip nahi bana \u2014 Logs dekho";
      this.job.toastSeq++;
      await this.persist();
      return true;
    }
    return false;
  }
  async refreshFromBlobIfNeeded() {
    if (!this.cloud) return;
    await this._persistChain.catch(() => {
    });
    if (!this.jobLocal) await this.loadFromBlob();
    await this.expireIfStale();
  }
  setStatus(msg, color = "muted") {
    this.job.status = msg;
    this.job.statusColor = color;
    this.persistThrottled();
  }
  toast(msg) {
    this.job.toast = msg;
    this.job.toastSeq++;
    this.persistThrottled();
  }
  publicClips() {
    return (this.job.clips || []).map((c) => {
      const dur = Math.max(0, c.endMs - c.startMs);
      return {
        index: c.index,
        label: `Short ${c.index}  \xB7  ${Math.floor(dur / 1e3)}s`,
        startMs: c.startMs,
        endMs: c.endMs,
        range: fmtRange(c.startMs, c.endMs),
        vertical: !!c.vertical,
        saved: !!c.saved,
        exists: this.cloud ? !!c.pathname : fileExists(c.file)
      };
    });
  }
  statusPayload() {
    return {
      ok: true,
      cloud: this.cloud,
      running: !!this.job.running,
      jobId: this.job.id,
      status: this.job.status,
      statusColor: this.job.statusColor,
      clips: this.publicClips(),
      toast: this.job.toast,
      toastSeq: this.job.toastSeq
    };
  }
  async getStatus() {
    await this.refreshFromBlobIfNeeded();
    return this.statusPayload();
  }
  cleanupClipTemp(tmpDir) {
    try {
      rmrfQuiet(tmpDir);
    } catch {
    }
    try {
      if (fs12.existsSync(CLIPS_DIR)) {
        for (const name of fs12.readdirSync(CLIPS_DIR)) {
          if (name.startsWith("_")) rmrfQuiet(path8.join(CLIPS_DIR, name));
        }
      }
    } catch {
    }
  }
  async makeClipsFromYouTube(link, sec, cnt) {
    const id = videoId(link);
    if (!id) throw new Error("Link galat hai");
    const prog = (msg) => this.setStatus(msg, "muted");
    let lastErr = null;
    try {
      this.setStatus("visitorData\u2026", "muted");
      const visitorData = await fetchVisitorData();
      L.i("YT: visitorData len=" + (visitorData ? visitorData.length : 0));
      this.setStatus("Player info\u2026", "muted");
      const pr = await tryClients(id, visitorData);
      if (!pr || !pr.player) {
        throw new Error(!pr || !pr.error ? "Player response nahi mila" : pr.error);
      }
      const playability = pr.player.playabilityStatus || {};
      const st = playability.status || "";
      const reason = playability.reason || "";
      L.i(`YT: playability=${st} reason=${reason}`);
      if (st !== "OK") throw new Error(`Unavailable (${st}): ${reason}`);
      const streaming = pr.player.streamingData;
      if (!streaming) throw new Error("streamingData missing");
      const formats = streaming.formats || null;
      const adaptive = streaming.adaptiveFormats || null;
      L.i(`YT: formats=${formats ? formats.length : 0} adaptive=${adaptive ? adaptive.length : 0}`);
      const muxed = pickMuxed(formats);
      if (muxed != null) {
        L.i(`YT: primary \u2014 parallel muxed, want=${cnt} sec=${sec}`);
        try {
          return await makeFromUrlParallel(muxed, CLIPS_DIR, cnt, sec, prog);
        } catch (t) {
          L.e("YT: parallel muxed failed \u2014 two-pass fallback", t);
        }
      } else {
        L.i("YT: no muxed \u2014 two-pass only");
      }
      const av = pickAdaptive(adaptive);
      if (av != null) {
        L.i(`YT: fallback \u2014 two-pass, want=${cnt} sec=${sec}`);
        return await makeTwoPass(av[1], av[0], CLIPS_DIR, cnt, sec, prog);
      }
      throw new Error("Koi downloadable stream nahi mila");
    } catch (t) {
      lastErr = t;
      L.w("YT: APK/innertube flow failed \u2014 yt-dlp fallback: " + errMsg(t));
    }
    if (ytdlpAvailable()) {
      this.setStatus("Player info\u2026", "muted");
      L.i("YT: extract with yt-dlp\u2026");
      const ex = await extractUrls(link);
      if (ex.ok) {
        L.i(`YT: yt-dlp -> ${ex.urls.length} url(s)`);
        if (ex.urls.length >= 2) {
          const videoUrl = ex.urls[0];
          const audioUrl = ex.urls[1];
          L.i(`YT: yt-dlp two-pass, want=${cnt} sec=${sec}`);
          try {
            return await makeTwoPass(audioUrl, videoUrl, CLIPS_DIR, cnt, sec, prog);
          } catch (t) {
            lastErr = t;
            L.e("YT: yt-dlp two-pass failed", t);
          }
        } else {
          L.i(`YT: yt-dlp muxed, want=${cnt} sec=${sec}`);
          try {
            return await makeFromUrlParallel(ex.urls[0], CLIPS_DIR, cnt, sec, prog);
          } catch (t) {
            lastErr = t;
            L.e("YT: yt-dlp muxed failed", t);
          }
        }
      } else {
        lastErr = new Error(ex.error || "yt-dlp fail");
        L.w("YT: yt-dlp failed \u2014 " + ex.error);
      }
    } else {
      L.w("YT: yt-dlp binary missing");
    }
    throw new Error(lastErr ? errMsg(lastErr) : "YouTube stream nahi mila");
  }
  async runJob(link, sec, cnt) {
    const tmpDir = path8.join(TMP_BASE, "yt");
    let err = null;
    let made = null;
    try {
      made = await this.makeClipsFromYouTube(link, sec, cnt);
      if (made) {
        for (const cl of made) {
          this.setStatus("Copyright-safe transform\u2026", "muted");
          const safe2 = path8.join(path8.dirname(cl.file), "safe_" + path8.basename(cl.file));
          const ok = await transform(cl.file, safe2);
          if (ok) {
            try {
              fs12.rmSync(cl.file, { force: true });
            } catch {
            }
            cl.file = safe2;
            L.i("YT: copyright transform OK for " + cl.index);
          } else {
            L.w("YT: copyright transform failed \u2014 using raw clip");
          }
        }
      }
    } catch (t) {
      err = errMsg(t);
      L.e("YT: start failed", t);
    } finally {
      try {
        this.cleanupClipTemp(tmpDir);
      } catch {
      }
    }
    if (!made || made.length === 0) {
      this.job.clips = [];
      this.setStatus("\u274C Fail: " + (err || "Clip nahi bana"), "red");
      this.toast("Clip nahi bana \u2014 Logs dekho");
      this.job.running = false;
      return;
    }
    if (this.cloud) {
      this.setStatus("Clips cloud me upload ho rahe hain\u2026", "muted");
      const uploaded = [];
      for (const cl of made) {
        const key = `${CLIP_PREFIX}${this.job.id}/${cl.index}.mp4`;
        try {
          await this.storage.uploadFile(cl.file, key, "video/mp4");
          uploaded.push({
            index: cl.index,
            startMs: cl.startMs,
            endMs: cl.endMs,
            vertical: !!cl.vertical,
            saved: false,
            pathname: key,
            file: ""
          });
          try {
            fs12.rmSync(cl.file, { force: true });
          } catch {
          }
        } catch (e) {
          L.e("YT: clip upload fail " + cl.index, e);
        }
      }
      if (!uploaded.length) {
        this.job.clips = [];
        this.setStatus("\u274C Fail: clip cloud me upload nahi hua", "red");
        this.toast("Clip nahi bana \u2014 Logs dekho");
        this.job.running = false;
        return;
      }
      this.job.clips = uploaded;
    } else {
      this.job.clips = made;
    }
    this.job.running = false;
    this.setStatus(`\u2705 ${this.job.clips.length} Short taiyar \u2014 play ya save karo.`, "green");
    this.store.addLog(`Clip Studio: ${this.job.clips.length} short bane (${sec}s \xD7 ${cnt})`);
    this.store.save();
  }
  async start({ url, sec, count }) {
    if (this.cloud) {
      await this.refreshFromBlobIfNeeded();
      if (this.job.running) return { ok: false, toast: "Kaam chal raha hai\u2026" };
    } else if (this.job.running) {
      return { ok: false, toast: "Kaam chal raha hai\u2026" };
    }
    let raw = url == null ? "" : String(url).trim();
    if (!raw) return { ok: false, toast: "Pehle YouTube link paste karo" };
    if (!raw.startsWith("http")) raw = "https://" + raw;
    const link = raw;
    if (videoId(link) == null) return { ok: false, toast: "YouTube link galat hai" };
    let s2 = parseInt(sec, 10);
    if (![10, 20, 30, 50].includes(s2)) s2 = 30;
    let c2 = parseInt(count, 10);
    if (![1, 2, 3].includes(c2)) c2 = 1;
    L.i(`YT: start link=${link} sec=${s2} count=${c2}`);
    this.job.id++;
    this.job.running = true;
    this.job.sec = s2;
    this.job.count = c2;
    this.job.clips = [];
    this.job.toast = "";
    this.job.toastSeq = 0;
    this.job.status = `Shuru ho rahe hain\u2026 (${s2}s \xD7 ${c2})`;
    this.job.statusColor = "muted";
    this.job.updatedAt = Date.now();
    this.jobLocal = true;
    this._lastPersistAt = Date.now();
    if (this.cloud) {
      try {
        await this.persist();
      } catch {
      }
    }
    const work = (async () => {
      try {
        await this.runJob(link, s2, c2);
      } catch (e) {
        L.e("YT: clip job wrapper threw", e);
        this.job.clips = [];
        this.setStatus("\u274C Fail: " + errMsg(e), "red");
        this.toast("Clip nahi bana \u2014 Logs dekho");
        this.job.running = false;
      } finally {
        try {
          if (this.cloud) await this.persist();
        } catch {
        }
        this.jobLocal = false;
      }
    })();
    if (this.cloud) background(work);
    else work.catch(() => {
    });
    return { ok: true };
  }
  async save(body) {
    const index = parseInt(body && body.index, 10);
    if (this.cloud) {
      await this.refreshFromBlobIfNeeded();
      const cl2 = this.job.clips.find((c) => c.index === index);
      if (!cl2 || !cl2.pathname) {
        return { ...this.statusPayload(), ok: false, toast: "File nahi mili" };
      }
      const name2 = "short" + cl2.index + "_" + fileStamp() + ".mp4";
      cl2.saved = true;
      await this.markSaved(index);
      return {
        ...this.statusPayload(),
        ok: true,
        toast: "Download shuru ho gaya",
        downloadUrl: `/api/clip/file/${cl2.index}?download=1`,
        name: name2
      };
    }
    const cl = this.job.clips.find((c) => c.index === index);
    if (!cl || !fileExists(cl.file)) {
      return { ...this.statusPayload(), ok: false, toast: "File nahi mili" };
    }
    this.setStatus("Save ho raha hai\u2026", "muted");
    const name = "short" + cl.index + "_" + fileStamp() + ".mp4";
    const dir = path8.join(os4.homedir(), "Downloads", "shortclip");
    const dst = path8.join(dir, name);
    try {
      fs12.mkdirSync(dir, { recursive: true });
      fs12.copyFileSync(cl.file, dst);
      cl.saved = true;
      L.i("YT: saved " + name);
      this.setStatus(`\u2705 Save ho gaya: Download/shortclip/${name}`, "green");
      return {
        ...this.statusPayload(),
        ok: true,
        toast: "Download/shortclip me save ho gaya",
        path: dst,
        name
      };
    } catch (e) {
      L.e("YT: save fail", e);
      this.setStatus("Save fail: " + errMsg(e), "red");
      return { ...this.statusPayload(), ok: false, toast: "Save fail" };
    }
  }
  async markSaved(index) {
    if (this.jobLocal) {
      try {
        await this.persist();
      } catch {
      }
      return;
    }
    try {
      const o = await this.storage.readJson(CLIPJOB_KEY, { useCache: false });
      if (!o) return;
      const j = normalizeJob(o);
      const c = j.clips.find((x) => x.index === index);
      if (!c) return;
      c.saved = true;
      j.updatedAt = Date.now();
      await this.storage.writeText(CLIPJOB_KEY, JSON.stringify(this.serializeJob(j)), "application/json");
    } catch (e) {
      L.w("clipjob markSaved fail: " + errMsg(e));
    }
  }
  /** For /api/clip/file/:index — returns local file path or a signed redirect URL. */
  async resolveFile(index, { download = false } = {}) {
    if (this.cloud) {
      await this.refreshFromBlobIfNeeded();
      const cl2 = this.job.clips.find((c) => c.index === index);
      if (!cl2 || !cl2.pathname) return null;
      const url = await this.storage.signedGetUrl(cl2.pathname, {
        expiresInMs: 60 * 60 * 1e3,
        download: !!download
      });
      return { redirect: url };
    }
    const cl = this.job.clips.find((c) => c.index === index);
    if (!cl || !fileExists(cl.file)) return null;
    return { file: cl.file };
  }
};
var appPromise = null;
function getApp() {
  if (!appPromise) appPromise = initApp().catch((e) => {
    appPromise = null;
    throw e;
  });
  return appPromise;
}
async function initApp() {
  fs12.mkdirSync(DATA_DIR, { recursive: true });
  fs12.mkdirSync(CLIPS_DIR, { recursive: true });
  fs12.mkdirSync(TMP_BASE, { recursive: true });
  const storage2 = createStorage({ dataDir: DATA_DIR, cloud: CLOUD });
  if (CLOUD) {
    initCloudLogger(async (text) => {
      await storage2.writeText(LOG_KEY, text, "text/plain; charset=utf-8");
    }, null);
    try {
      const old = await storage2.readText(LOG_KEY);
      seedLogs(old);
    } catch (e) {
      L.w("log seed fail: " + errMsg(e));
    }
    L.i("Application ready");
  } else {
    initLogger(LOG_FILE, "Application ready");
  }
  const store = new Store({ dataDir: DATA_DIR, assetsDir: ASSETS_DIR, storage: storage2 });
  await store.init();
  const app = { storage: storage2, store, cloud: CLOUD };
  app.clips = new ClipManager(app);
  await app.clips.init();
  initScheduler(store, { storage: storage2, tmpBase: TMP_BASE });
  L.i("Web UI ready");
  return app;
}
async function cloudTickBackground() {
  try {
    const jobs = await tickCloud();
    for (const p of jobs) background(p);
  } catch (e) {
    L.e("cloud tick fail", e);
  }
}
async function runCronTick() {
  await getApp();
  if (!CLOUD) {
    tickNow();
    return { ok: true, local: true };
  }
  const jobs = await tickCloud();
  await Promise.allSettled(jobs);
  try {
    const app = await getApp();
    await app.store.flush();
  } catch {
  }
  try {
    await flushLogs();
  } catch {
  }
  return { ok: true, started: jobs.length };
}
var MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4"
};
function serveStatic(req, res, pathname) {
  if (pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  let rel;
  try {
    rel = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
  } catch {
    res.writeHead(400);
    res.end("Bad request");
    return;
  }
  const embKey = rel.replace(/^\/+/, "");
  const emb = EMBEDDED_FILES[embKey];
  if (emb) {
    const buf = Buffer.from(emb.text, "utf8");
    res.writeHead(200, {
      "Content-Type": emb.type || MIME[path8.extname(embKey).toLowerCase()] || "application/octet-stream",
      "Content-Length": String(buf.length),
      "Cache-Control": "no-cache"
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.end(buf);
    return;
  }
  if (CLOUD) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const file = path8.normalize(path8.join(PUBLIC_DIR, rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path8.sep)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  let st;
  try {
    st = fs12.statSync(file);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  if (!st.isFile()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const type = MIME[path8.extname(file).toLowerCase()] || "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": String(st.size),
    "Cache-Control": "no-cache"
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  fs12.createReadStream(file).on("error", () => res.end()).pipe(res);
}
function serveClipFileLocal(req, res, filePath) {
  let st;
  try {
    st = fs12.statSync(filePath);
  } catch {
    sendJson(res, { ok: false, error: "File nahi mili" }, 404);
    return;
  }
  const size = st.size;
  const range = req.headers.range;
  const baseHeaders = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store"
  };
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!m || m[1] === "" && m[2] === "") {
      res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${size}` });
      res.end();
      return;
    }
    let start;
    let end;
    if (m[1] === "") {
      const suffix = parseInt(m[2], 10);
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = parseInt(m[1], 10);
      end = m[2] === "" ? size - 1 : Math.min(size - 1, parseInt(m[2], 10));
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
      res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      ...baseHeaders,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1)
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs12.createReadStream(filePath, { start, end }).on("error", () => res.end()).pipe(res);
    return;
  }
  res.writeHead(200, { ...baseHeaders, "Content-Length": String(size) });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  fs12.createReadStream(filePath).on("error", () => res.end()).pipe(res);
}
async function handleApi(app, req, res, url) {
  const { store, clips } = app;
  const p = url.pathname;
  const method = req.method || "GET";
  const tickKeyOk = (p === "/api/tick" || p === "/api/cron") && tickAuthorized(req, url);
  const schedulerOk = p === "/api/cron" && schedulerRequest(req);
  if (p === "/api/config" && method === "GET") {
    sendJson(res, {
      ok: true,
      cloud: CLOUD,
      passwordRequired: authConfig().required,
      storage: app.storage && app.storage.mode ? app.storage.mode() : "local"
    });
    return;
  }
  if (p === "/api/login" && method === "POST") {
    const body = await readJsonBody(req);
    const cfg = authConfig();
    if (!cfg.required) {
      sendJson(res, { ok: true });
      return;
    }
    const given = body && body.password != null ? String(body.password) : "";
    const ok = safeEq(
      crypto2.createHash("sha256").update(given).digest("hex"),
      crypto2.createHash("sha256").update(cfg.password).digest("hex")
    );
    if (!ok) {
      L.w("Login fail (galat password)");
      sendJson(res, { ok: false, unauthorized: true, wrongPassword: true, error: "Password galat hai" }, 401);
      return;
    }
    res.setHeader("Set-Cookie", authCookie(req, authToken(), 30 * 24 * 3600));
    L.i("Login OK");
    sendJson(res, { ok: true });
    return;
  }
  if (p === "/api/logout" && method === "POST") {
    res.setHeader("Set-Cookie", authCookie(req, "", 0));
    sendJson(res, { ok: true });
    return;
  }
  if (!tickKeyOk && !schedulerOk && !isAuthed(req)) {
    sendJson(res, { ok: false, unauthorized: true, error: "Login karo" }, 401);
    return;
  }
  if (p === "/api/cron" && (method === "GET" || method === "POST")) {
    const r = await runCronTick();
    sendJson(res, r);
    return;
  }
  if (p === "/api/tick" && (method === "GET" || method === "POST")) {
    if (!CLOUD) {
      tickNow();
      sendJson(res, { ok: true, cloud: false });
      return;
    }
    const jobs = await tickCloud();
    for (const j of jobs) background(j);
    sendJson(res, { ok: true, cloud: true, started: jobs.length });
    return;
  }
  if (p === "/api/state" && method === "GET") {
    if (CLOUD) {
      const resume = url.searchParams.get("resume") === "1";
      if (resume) {
        await store.reload({ fresh: true });
      } else if (store.active || store.ytActive) {
        await store.ensureFresh(12e4, { fresh: true });
      }
      if (resume) {
        resumeState();
        background(store.flush());
      }
      if (hasDueWork()) background(cloudTickBackground());
    } else if (url.searchParams.get("resume") === "1") {
      resumeState();
    }
    sendJson(res, payload(app, { ok: true }));
    return;
  }
  if (p === "/api/logs" && method === "GET") {
    if (CLOUD) {
      try {
        await flushLogs();
      } catch {
      }
      let text = L.recent();
      if (!text) {
        try {
          const persisted = await app.storage.readText(LOG_KEY, { useCache: true });
          if (persisted) text = persisted;
        } catch {
        }
      }
      sendJson(res, {
        ok: true,
        text,
        size: L.size(),
        file: L.filePath(),
        tag: L.TAG
      });
      return;
    }
    sendJson(res, {
      ok: true,
      text: L.recent(),
      size: L.size(),
      file: L.filePath(),
      tag: L.TAG
    });
    return;
  }
  if (p === "/api/logs/clear" && method === "POST") {
    L.clear();
    if (CLOUD) {
      try {
        await flushLogs();
      } catch {
      }
    }
    sendJson(res, { ok: true });
    return;
  }
  if (p === "/api/logs/open" && method === "POST") {
    L.i("Logs screen khula");
    sendJson(res, { ok: true });
    return;
  }
  if (p === "/api/fs/list" && method === "GET") {
    if (CLOUD) {
      sendJson(res, { ok: false, error: "Cloud me folder browse nahi hota \u2014 videos upload karo" });
      return;
    }
    const dir = url.searchParams.get("path") || "";
    sendJson(res, listDir(dir));
    return;
  }
  if (p === "/api/upload" && method === "POST") {
    if (!CLOUD) {
      sendJson(res, { ok: false, error: "Upload sirf cloud mode me hai" }, 400);
      return;
    }
    if (storageFallback(app)) {
      sendJson(res, { ok: false, error: BLOB_REQUIRED_MSG }, 400);
      return;
    }
    try {
      const body = await readJsonBody(req);
      const { handleUpload } = await import("@vercel/blob/client");
      const jsonResponse = await handleUpload({
        request: toWebRequest(req),
        body,
        onBeforeGenerateToken: async (pathname, clientPayload, multipart) => {
          const pn = String(pathname || "");
          if (!pn.startsWith("reelpost/library/") || pn.includes("..") || pn.includes("//")) {
            throw new Error("Galat upload path");
          }
          return {
            allowedContentTypes: ["video/*", "application/octet-stream"],
            maximumSizeInBytes: 2 * 1024 * 1024 * 1024,
            addRandomSuffix: false,
            allowOverwrite: false,
            cacheControlMaxAge: 60
          };
        }
      });
      sendJson(res, jsonResponse);
    } catch (e) {
      L.e("Upload token fail", e);
      sendJson(res, { ok: false, error: errMsg(e) }, 400);
    }
    return;
  }
  if (p === "/api/library/add" && method === "POST") {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = addLibraryVideos(body.mode === "yt" ? "yt" : "fb", body.files);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/clip/start" && method === "POST") {
    if (storageFallback(app)) {
      sendJson(res, { ok: false, toast: BLOB_REQUIRED_MSG });
      return;
    }
    const body = await readJsonBody(req);
    sendJson(res, await clips.start(body));
    return;
  }
  if (p === "/api/clip/status" && method === "GET") {
    sendJson(res, await clips.getStatus());
    return;
  }
  if (p === "/api/clip/save" && method === "POST") {
    const body = await readJsonBody(req);
    sendJson(res, await clips.save(body));
    return;
  }
  const fileM = /^\/api\/clip\/file\/(\d+)$/.exec(p);
  if (fileM && (method === "GET" || method === "HEAD")) {
    const index = parseInt(fileM[1], 10);
    const download = url.searchParams.get("download") === "1";
    let info;
    try {
      info = await clips.resolveFile(index, { download });
    } catch (e) {
      L.e("Clip file resolve fail", e);
      sendJson(res, { ok: false, error: "File nahi mili" }, 502);
      return;
    }
    if (!info) {
      sendJson(res, { ok: false, error: "File nahi mili" }, 404);
      return;
    }
    if (info.redirect) {
      res.writeHead(302, { Location: info.redirect, "Cache-Control": "no-store" });
      res.end();
      return;
    }
    serveClipFileLocal(req, res, info.file);
    return;
  }
  if (p === "/api/url/scan" && method === "POST") {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const cookie = body.fbCookie ? String(body.fbCookie).slice(0, 12e3) : "";
    const r = await selectUrlSource(body.mode === "yt" ? "yt" : "fb", body.url, { fbCookie: cookie });
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/fb/connect" && method === "POST") {
    const body = await readJsonBody(req);
    const r = await connectFb(body);
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/fb/select-page" && method === "POST") {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = selectPage(body.page || body);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/fb/order" && method === "POST") {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = setOrder("fb", body.order);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/fb/disconnect" && method === "POST") {
    if (CLOUD) await store.reload({ fresh: true });
    disconnectFb();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, { ok: true }));
    return;
  }
  if (p === "/api/fb/toggle" && method === "POST") {
    if (CLOUD) await store.reload({ fresh: true });
    const r = toggleFb();
    if (CLOUD) {
      await store.flush();
      if (r && r.ok) background(cloudTickBackground());
    } else if (r && r.ok) {
      tickNow();
    }
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/fb/reset" && method === "POST") {
    if (CLOUD) await store.reload({ fresh: true });
    resetFb();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, { ok: true }));
    return;
  }
  if (p === "/api/fb/settings" && method === "POST") {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = saveFbSettings(body);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/fb/folder" && method === "POST") {
    if (CLOUD) {
      sendJson(res, payload(app, { ok: false, toast: "Cloud me videos upload karo (Folder picker nahi hai)" }));
      return;
    }
    const body = await readJsonBody(req);
    sendJson(res, payload(app, selectFolder(body.path)));
    return;
  }
  if (p === "/api/yt/connect" && method === "POST") {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = await connectYt(body);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/yt/order" && method === "POST") {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = setOrder("yt", body.order);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/yt/privacy" && method === "POST") {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = setYtPrivacy(body.privacy);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/yt/disconnect" && method === "POST") {
    if (CLOUD) await store.reload({ fresh: true });
    disconnectYt();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, { ok: true }));
    return;
  }
  if (p === "/api/yt/toggle" && method === "POST") {
    if (CLOUD) await store.reload({ fresh: true });
    const r = toggleYt();
    if (CLOUD) {
      await store.flush();
      if (r && r.ok) background(cloudTickBackground());
    } else if (r && r.ok) {
      tickNow();
    }
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/yt/reset" && method === "POST") {
    if (CLOUD) await store.reload({ fresh: true });
    resetYt();
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, { ok: true }));
    return;
  }
  if (p === "/api/yt/settings" && method === "POST") {
    const body = await readJsonBody(req);
    if (CLOUD) await store.reload({ fresh: true });
    const r = saveYtSettings(body);
    if (CLOUD) await store.flush();
    sendJson(res, payload(app, r));
    return;
  }
  if (p === "/api/yt/folder" && method === "POST") {
    if (CLOUD) {
      sendJson(res, payload(app, { ok: false, toast: "Cloud me videos upload karo (Folder picker nahi hai)" }));
      return;
    }
    const body = await readJsonBody(req);
    sendJson(res, payload(app, selectYtFolder(body.path)));
    return;
  }
  sendJson(res, { ok: false, error: "Not found" }, 404);
}
async function handleRequest(req, res) {
  let app;
  try {
    app = await getApp();
    const url = requestUrl(req);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(app, req, res, url);
      if (CLOUD) background(flushLogs());
      return;
    }
    if ((req.method === "GET" || req.method === "HEAD") && !url.pathname.startsWith("/api/")) {
      serveStatic(req, res, url.pathname);
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  } catch (e) {
    L.e("HTTP handler error", e);
    if (res && !res.headersSent) sendJson(res, { ok: false, error: errMsg(e) }, 500);
    else {
      try {
        res.end();
      } catch {
      }
    }
  }
}

// entry.mjs
var config = { maxDuration: 300 };
async function handler(req, res) {
  try {
    await handleRequest(req, res);
  } catch (e) {
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: String(e) }));
    } else {
      try {
        res.end();
      } catch {
      }
    }
  }
}
async function startLocal() {
  await getApp();
  if (CLOUD) {
    console.log("REELPOST_STORAGE=blob / VERCEL detect hua \u2014 local server cloud storage ke saath chal raha hai.");
  }
  const server = http2.createServer(async (req, res) => {
    try {
      await handleRequest(req, res);
    } catch (e) {
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: String(e) }));
      } else {
        try {
          res.end();
        } catch {
        }
      }
    }
  });
  const HOST = process.env.REELPOST_HOST || "127.0.0.1";
  const BASE_PORT = Number(process.env.PORT || process.env.REELPOST_PORT || 3e3);
  function listenOn(port, triesLeft) {
    const onError = (err) => {
      server.removeListener("listening", onListening);
      if (err && err.code === "EADDRINUSE" && triesLeft > 0) listenOn(port + 1, triesLeft - 1);
      else {
        console.error("Server start fail:", err);
        process.exit(1);
      }
    };
    const onListening = () => {
      server.removeListener("error", onError);
      console.log("");
      console.log("  ReelPost Pro web chal raha hai:  http://localhost:" + port);
      console.log("  Band karne ke liye is window me Ctrl+C dabao.");
      console.log("");
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, HOST);
  }
  listenOn(BASE_PORT, 30);
}
var isMain = process.argv[1] && path9.resolve(process.argv[1]) === fileURLToPath4(import.meta.url);
if (isMain) {
  startLocal().catch((e) => {
    console.error("Server start fail:", e);
    process.exit(1);
  });
}
export {
  config,
  handler as default
};
