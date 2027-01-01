# ReelPost Pro — Web (Vercel Deploy Ready)

Ye app local (`node server.js`) aur Vercel (cloud) dono par chalti hai.
Teen features waise hi kaam karte hain: **Facebook Auto Post**, **YouTube Short Clip**, **YouTube Auto Post**.

Cloud mode me data **private Vercel Blob** me save hota hai (state, logs, library videos, clip job, clips).
Local mode me sab pehle jaisa `data/` folder me hi rehta hai.

---

## 1) Local par chalana (pehle jaisa)

```bash
npm install
npm start
```

Browser me kholo: `http://localhost:3000` (port busy ho to 3001, 3002... khud try karega).

- Local me folder picker se videos select hote hain, ya **🔗 URL** button se YouTube channel / Facebook page / Facebook profile ke saare public videos auto-detect karke oldest-first queue me add hote hain (source permanently save rehta hai).
- Clips `data/clips/` me bante hain, Download button `~/Downloads/shortclip` me save karta hai.
- Scheduler har 1 second check karta hai (pehle jaisa).
- Optional: `APP_PASSWORD=mera_pass npm start` rakho to login screen aayegi.

---

## 2) Vercel par deploy (ek hi baar setup)

Requirements: Node 22+, Vercel account (Hobby chalega), Vercel CLI.

```bash
cd "auto post web"
npm i -g vercel
vercel login
vercel link          # naya project banao (ya existing se link karo)
```

### Blob storage connect karo (zaroori)

Vercel Dashboard → apna project → **Storage** → **Create** → **Blob**:
- Store name: `reelpost` (kuch bhi)
- Access: **Private**
- Project se connect karo (Connect to Project).

Isse project par `BLOB_READ_WRITE_TOKEN` environment variable apne aap aa jata hai.
(Hath se lagana ho to `.env.local` me `vercel env pull` se check kar sakte ho.)

### Environment variables (Dashboard → Settings → Environment Variables)

| Variable | Zaroori? | Kaam |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | Haan (Blob connect karne par auto) | Private Blob storage |
| `APP_PASSWORD` | Bahut recommended | App ka login password. Bina iske URL par koi bhi aapka FB/YT post kar sakta hai |
| `APP_SECRET` | Optional | Login cookie sign karne ki key (na do to password se banti hai) |
| `CRON_SECRET` | Optional | `/api/tick` ko `Authorization: Bearer <secret>` ya `?key=<secret>` se chalane ke liye |
| `FFMPEG_PATH` / `FFPROBE_PATH` / `YTDLP_PATH` | Optional | Apna binary use karna ho to path |
| `FB_MAX_PAGES` | Optional | Facebook page/profile scan me max GraphQL pages (default 200, ~6 videos/page) |
| `URL_MAX_VIDEOS` | Optional | YouTube channel URL scan me max videos per tab (default 3000) |

### Deploy

```bash
vercel --prod
```

Deploy ke baad jo URL mile use kholo, `APP_PASSWORD` set kiya ho to login karo. Bas!

> Note: Is environment se live deploy nahi kiya gaya (Vercel login/token nahi tha). Config schema, cloud-mode logic (mock Blob ke saath 55 checks) aur local mode tests pass hain.

---

## 3) Cloud mode me kya badalta hai

- **Videos**: Folder button ki jagah **"☁️ Upload videos"** — browser se videos direct private Vercel Blob me upload hoti hain (per file max 2GB, bade file multipart me). Upload ke baad FB/YT library me add ho jati hain.
- **FB Auto Post / YT Auto Post**: Pehle jaisa. Har post ek Vercel Function invocation me hota hai (max 300 second). Bahut badi video / slow upload 5 min se zyada le to timeout ho sakta hai.
- **URL Video Source (FB + YT Auto Post)**: **🔗 URL** button dabao aur YouTube channel link, Facebook page link ya Facebook profile link paste karo. App source ke saare public videos auto-detect karta hai, **oldest/first video se shuru** karke queue me daalta hai, aur configured timer par ek-ek karke post karta hai. YouTube link ko FB Auto Post me aur Facebook link ko YT Auto Post me bhi use kar sakte ho (cross-post). Selected URL state me permanently save rehta hai jab tak tum khud folder/upload/doosra URL na chuno. Facebook videos public page/profile ke Videos tab se paginate hote hain; bahut bade page par default 200 pages (~1200 videos) cap hai (env `FB_MAX_PAGES` se badha sakte ho). Upload se pehle video yt-dlp se temp file me download hoti hai aur upload ke turant baad (pass ya fail) delete ho jati hai — server/Blob me koi copy nahi rehti.
- **YouTube Short Clip**: Link dalo, clip job background me chalti hai; status `/api/clip/status` se poll hota hai. Bane clips private Blob me save hote hain aur Download par signed URL redirect hota hai. Ek job ke saare clips ek hi invocation me bante hain, isliye zyada clips/lamba video 300s limit ke andar rakho.
- **Scheduler**:
  - App jab browser me khuli hai to frontend har kuch second `/api/state` poll karta hai, jo due kaam turant chala deta hai.
  - App band ho to `vercel.json` ka schedule `*/15 * * * *` (path `/api/cron`) background me tick karta hai.
  - Hobby plan par schedule minimum har 15 min hai aur ~15 min tak jitter ho sakta hai (billing period me 5000 runs limit).
  - Do workers ek hi video na post karein, iske liye private Blob lock use hota hai.
- **Logs**: `reelpost/app.log` me persist hote hain, Logs screen par dikhte hain.
- **State**: `reelpost/state.json` (FB/YT settings, tokens, library list).

## 4) Cloud limitations / dhyan rakhne wali baatein

- **Hobby Blob free limit**: 1GB storage. Uploaded videos + banaye gaye clips dono Blob me hain, isliye purane clips/videos delete karte raho (ya Pro plan lo).
- **Function timeout 300s**: bahut lambi video download / upload / bahut se clips ek job me fail ho sakte hain.
- **YouTube**: `bin/yt-dlp` (Linux x64) aur ffmpeg/ffprobe binaries function ke andar bundled hain. YouTube kabhi-kabhi IP/bot check laga deta hai — tab "Sign in to confirm you're not a bot" jaisi error aa sakti hai. Fresh `bin/yt-dlp` (yt-dlp GitHub release linux binary) se replace karke redeploy karne se aksar theek ho jata hai.
- **Private Blob**: uploads/clips public URL se nahi khulte, sirf app ke through (login ke baad) milte hain.
- **Cold start**: pehli request thodi slow ho sakti hai (function + binaries load hote hain).
- **Security**: `APP_PASSWORD` zaroor lagao, warna jisne bhi URL kholega wo aapke Facebook page / YouTube channel par post kar payega.
- `bin/yt-dlp.exe` (Windows) aur `start.bat` Vercel par upload nahi hote (`.vercelignore`), local Windows ke liye waise hi hain.

## 5) Files ka short map

- `server.js` — local server (`node server.js`)
- `api/index.js` — Vercel function for `/api/*` (vercel.json rewrite se aata hai; `/api/cron` bhi isi se handle hota hai)
- `lib/app.js` — saare API routes + auth + clip manager + Vercel handler
- `lib/storage.js` — LocalStorage / BlobStorage (private Vercel Blob + locks + signed URLs)
- `lib/scheduler.js` — FB/YT posting logic (local 1s loop + cloud tick + locks)
- `lib/urlsource.js` — YouTube channel + Facebook page/profile public video scan (URL source), temp download/cleanup yt-dlp se
- `lib/store.js`, `lib/logger.js` — state/logs persistence
- `lib/media.js`, `lib/ytdlp.js` — ffmpeg/ffprobe/yt-dlp binary paths
- `public/` — UI (`index.html`, `app.js`, `styles.css`, `vendor/blob-client.js`)
- `vercel.json` — `framework: null` (classic functions build), function config (`maxDuration: 300`, `includeFiles`), rewrite, schedule (`path: /api/cron`)
- `.env.example` — env vars ka list
