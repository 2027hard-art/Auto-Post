(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  let isCloud = false;
  let loginShown = false;

  // ============================================================ helpers

  async function api(path, opts = {}) {
    if (loginShown) return { ok: false, unauthorized: true, skipped: true };
    const init = { method: opts.method || 'GET', headers: {} };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(path, init);
    } catch (e) {
      return { ok: false, error: String(e), network: true };
    }
    let data = null;
    try {
      data = await res.json();
    } catch {}
    if (!data || typeof data !== 'object') {
      data = { ok: false, error: 'HTTP ' + res.status };
    }
    if (res.status === 401 || data.unauthorized) {
      if (path !== '/api/login') showLoginOverlay();
    }
    return data;
  }

  // ============================================================ login (APP_PASSWORD)

  function showLoginOverlay() {
    if (loginShown) return;
    loginShown = true;
    const ov = document.createElement('div');
    ov.className = 'login-overlay';
    const box = document.createElement('div');
    box.className = 'login-box';
    const title = document.createElement('div');
    title.className = 'login-title';
    title.textContent = '🔒 ReelPost Pro';
    const sub = document.createElement('div');
    sub.className = 'login-sub';
    sub.textContent = 'Aage badhne ke liye password daalo.';
    const input = document.createElement('input');
    input.type = 'password';
    input.className = 'login-input';
    input.placeholder = 'Password';
    input.autocomplete = 'current-password';
    const err = document.createElement('div');
    err.className = 'login-err';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn primary blue login-btn';
    btn.textContent = 'Login';
    box.appendChild(title);
    box.appendChild(sub);
    box.appendChild(input);
    box.appendChild(err);
    box.appendChild(btn);
    ov.appendChild(box);
    document.body.appendChild(ov);

    async function submit() {
      const pw = input.value;
      if (!pw) {
        err.textContent = 'Password daalo';
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Check ho raha hai…';
      err.textContent = '';
      try {
        const res = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: pw }),
        });
        let d = null;
        try {
          d = await res.json();
        } catch {}
        if (res.ok && d && d.ok) {
          location.reload();
          return;
        }
        err.textContent = (d && (d.error || d.toast)) || 'Password galat hai';
      } catch {
        err.textContent = 'Network error — dobara try karo';
      }
      btn.disabled = false;
      btn.textContent = 'Login';
    }

    btn.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
    });
    setTimeout(() => {
      try {
        input.focus();
      } catch {}
    }, 60);
  }

  function javaDouble(v) {
    if (!Number.isFinite(v)) return String(v);
    if (Number.isInteger(v)) return v.toFixed(1);
    return String(v);
  }

  // ============================================================ toast

  let toastTimer = null;
  let toastEl = null;

  function toast(msg, isLong = true) {
    if (!msg) return;
    if (toastEl) {
      toastEl.remove();
      toastEl = null;
    }
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('phone').appendChild(el);
    toastEl = el;
    toastTimer = setTimeout(() => {
      if (toastEl === el) {
        el.remove();
        toastEl = null;
      }
    }, isLong ? 3200 : 2000);
  }

  // ============================================================ dialogs

  const dialogs = [];
  let zTop = 1000;

  function openDialog(spec) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.style.zIndex = String(++zTop);
    const box = document.createElement('div');
    box.className = 'dialog';
    overlay.appendChild(box);
    $('phone').appendChild(overlay);

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      overlay.remove();
      const i = dialogs.indexOf(handle);
      if (i >= 0) dialogs.splice(i, 1);
      if (spec.onClose) {
        try {
          spec.onClose();
        } catch {}
      }
    };
    const handle = { close, overlay };
    dialogs.push(handle);
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) close();
    });
    spec.render(box, close);
    return handle;
  }

  function showMessageDialog(title, message, positive = 'OK') {
    return openDialog({
      render(box, close) {
        const t = document.createElement('div');
        t.className = 'dialog-title';
        t.textContent = title;
        box.appendChild(t);
        const m = document.createElement('div');
        m.className = 'dialog-msg';
        m.textContent = message;
        box.appendChild(m);
        const actions = document.createElement('div');
        actions.className = 'dialog-actions';
        const ok = document.createElement('button');
        ok.className = 'dialog-btn';
        ok.textContent = positive;
        ok.addEventListener('click', close);
        actions.appendChild(ok);
        box.appendChild(actions);
      },
    });
  }

  function fbPermissionDialog(missing) {
    const miss = missing.map((p) => '• ' + p).join('\n') + '\n';
    return showMessageDialog(
      '⚠️ Permission missing',
      miss + "\nGraph Explorer me ye add karke 'Generate Access Token' DOBARA dabao, phir naya token daalo.",
    );
  }

  function showPagePicker(pages) {
    openDialog({
      render(box, close) {
        const t = document.createElement('div');
        t.className = 'dialog-title';
        t.textContent = 'Page chuno';
        box.appendChild(t);
        const list = document.createElement('div');
        list.className = 'dialog-list';
        for (const p of pages) {
          const b = document.createElement('button');
          b.className = 'dialog-item';
          b.textContent = p.name;
          b.addEventListener('click', async () => {
            close();
            const r = await api('/api/fb/select-page', { method: 'POST', body: { page: p } });
            if (r.state) applyState(r.state);
            if (r.toast) toast(r.toast, true);
          });
          list.appendChild(b);
        }
        box.appendChild(list);
        const actions = document.createElement('div');
        actions.className = 'dialog-actions';
        const cancel = document.createElement('button');
        cancel.className = 'dialog-btn';
        cancel.textContent = 'Cancel';
        cancel.addEventListener('click', close);
        actions.appendChild(cancel);
        box.appendChild(actions);
      },
    });
  }

  function openPlayDialog(cl) {
    if (!cl || !cl.exists) {
      toast('File nahi mili', true);
      return;
    }
    let videoEl = null;
    openDialog({
      render(box, close) {
        box.classList.add('play-dialog');
        const t = document.createElement('div');
        t.className = 'dialog-title';
        t.textContent = cl.label;
        box.appendChild(t);
        const wrap = document.createElement('div');
        wrap.className = 'video-wrap';
        videoEl = document.createElement('video');
        videoEl.controls = true;
        videoEl.autoplay = true;
        videoEl.loop = true;
        videoEl.playsInline = true;
        videoEl.setAttribute('playsinline', '');
        videoEl.setAttribute('webkit-playsinline', '');
        videoEl.src = `/api/clip/file/${cl.index}?v=${Date.now()}`;
        wrap.appendChild(videoEl);
        box.appendChild(wrap);
        const actions = document.createElement('div');
        actions.className = 'dialog-actions';
        const btn = document.createElement('button');
        btn.className = 'dialog-btn';
        btn.textContent = 'Band karo';
        btn.addEventListener('click', close);
        actions.appendChild(btn);
        box.appendChild(actions);
        const p = videoEl.play();
        if (p && p.catch) p.catch(() => {});
      },
      onClose() {
        if (videoEl) {
          try {
            videoEl.pause();
            videoEl.removeAttribute('src');
            videoEl.load();
          } catch {}
        }
      },
    });
  }

  // ============================================================ state

  let state = null;
  let fieldsFilled = false;

  function setPill(el, active) {
    el.textContent = active ? 'CHALU' : 'RUKA';
    el.className = 'pill ' + (active ? 'green' : 'gray');
  }

  function paintPrivacy() {
    const cur = state && state.ytPrivacy ? state.ytPrivacy : 'public';
    for (const b of document.querySelectorAll('#ytPrivacyRow .opt')) {
      b.classList.toggle('selected', b.dataset.privacy === cur);
    }
  }

  function applyState(st) {
    if (!st) return;
    state = st;

    if (!fieldsFilled) {
      fieldsFilled = true;
      $('fbHours').value = javaDouble(st.intervalMin / 60);
      $('fbMax').value = String(st.maxCaption);
      $('fbReel').checked = !!st.reelMode;
      $('ytHours').value = javaDouble(st.intervalMin / 60);
      $('ytShorts').checked = !!st.ytShortsMode;
    }

    // ---- Facebook
    const cfg = !!st.configured;
    $('fbSetup').classList.toggle('hidden', cfg);
    $('fbConnected').classList.toggle('hidden', !cfg);
    const pageEl = $('fbPage');
    if (cfg) {
      pageEl.textContent = st.pageName || ('Page ' + st.pageId);
      pageEl.className = 'status-title green';
    } else {
      pageEl.textContent = 'Page connect nahi hai';
      pageEl.className = 'status-title amber';
    }
    setPill($('fbPill'), !!st.active);
    $('fbNext').textContent = st.active ? ('Next: ' + st.nextAtText) : 'Next: —';
    $('fbCount').textContent = 'Videos ' + st.videosCount + '   •   Uploaded ' + st.postedCount
      + '   •   ' + (st.reelMode ? 'Reel' : 'Video');
    $('fbSource').textContent = st.folderName ? ('Source: ' + st.folderName) : 'Source: koi nahi — Folder, upload ya URL chuno';
    const fs = $('fbStart');
    fs.textContent = st.active ? '⏸  STOP' : '▶️  START';
    fs.className = 'btn btn-start ' + (st.active ? 'red' : 'green');
    $('topBadge').classList.toggle('on', !!st.active);
    $('fbHint').textContent = 'Bundled hashtags: ' + st.tagCount + ' (top 4 viral)';
    $('fbLog').textContent = st.fbLogText || 'Abhi tak kuch nahi.';

    // ---- YouTube Auto Post
    const ycfg = !!st.ytConfigured;
    $('ytSetup').classList.toggle('hidden', ycfg);
    $('ytConnected').classList.toggle('hidden', !ycfg);
    const chEl = $('ytChannel');
    if (ycfg) {
      chEl.textContent = st.ytChannelName || st.ytChannelId;
      chEl.className = 'status-title green';
    } else {
      chEl.textContent = 'Channel connect nahi hai';
      chEl.className = 'status-title amber';
    }
    setPill($('ytPill'), !!st.ytActive);
    $('ytNext').textContent = st.ytActive ? ('Next: ' + st.ytNextAtText) : 'Next: —';
    $('ytCount').textContent = 'Videos ' + st.ytVideosCount + '  ·  Uploaded ' + st.ytPostedCount
      + '  ·  ' + (st.ytPrivacy || 'public') + '  ·  ' + (st.ytShortsMode ? 'Shorts' : 'Normal');
    $('ytSource').textContent = st.ytFolderName ? ('Source: ' + st.ytFolderName) : 'Source: koi nahi — Folder, upload ya URL chuno';
    const ys = $('ytStart');
    ys.textContent = st.ytActive ? '⏸  STOP' : '▶  START';
    ys.className = 'btn btn-start yt-start ' + (st.ytActive ? 'red' : 'green');
    $('ytHint').textContent = 'Caption ke neeche 3-4 top viral tags auto lagenge';
    $('ytLog').textContent = st.ytLogText || 'Abhi tak koi YT activity nahi.';
    paintPrivacy();
  }

  let cloudButtonsPainted = false;

  function paintCloudUi() {
    if (!isCloud || cloudButtonsPainted) return;
    cloudButtonsPainted = true;
    try {
      $('fbFolder').textContent = '☁️ Upload videos';
      $('ytFolder').textContent = '☁️ Upload videos';
    } catch {}
  }

  function paintStorageBanner(mode) {
    try {
      const el = document.getElementById('storageBanner');
      if (el) el.classList.toggle('hidden', mode !== 'fallback');
    } catch {}
  }

  async function refreshState(resume = false) {
    const r = await api('/api/state' + (resume ? '?resume=1' : ''));
    if (r && typeof r.cloud === 'boolean' && r.cloud) {
      isCloud = true;
      paintCloudUi();
    }
    if (r && r.storage) paintStorageBanner(r.storage);
    if (r && r.state) applyState(r.state);
  }

  // ============================================================ navigation

  let section = 'fb';
  let drawerOpen = false;
  let drawerHideTimer = null;

  const SECTION_TITLES = {
    fb: 'Facebook Auto Post',
    yt: 'YouTube Short Clip',
    ytAuto: 'YouTube Auto Post',
  };

  function paintMenu() {
    $('menuFb').className = 'menu-item' + (section === 'fb' ? ' active-fb' : '');
    $('menuYt').className = 'menu-item' + (section === 'yt' ? ' active-yt' : '');
    $('menuYtAuto').className = 'menu-item' + (section === 'ytAuto' ? ' active-yt' : '');
  }

  function selectSection(target) {
    section = target;
    $('sec-fb').classList.toggle('active', target === 'fb');
    $('sec-yt').classList.toggle('active', target === 'yt');
    $('sec-yt-auto').classList.toggle('active', target === 'ytAuto');
    $('topSub').textContent = SECTION_TITLES[target] || '';
    paintMenu();
    if (target === 'fb') refreshState(false);
    if (target === 'ytAuto') refreshState(false);
  }

  function openDrawer() {
    if (drawerOpen) return;
    drawerOpen = true;
    if (drawerHideTimer) {
      clearTimeout(drawerHideTimer);
      drawerHideTimer = null;
    }
    paintMenu();
    const d = $('drawer');
    d.classList.remove('hidden');
    d.classList.remove('open');
    void d.offsetWidth;
    d.classList.add('open');
  }

  function closeDrawer() {
    if (!drawerOpen) return;
    drawerOpen = false;
    const d = $('drawer');
    d.classList.remove('open');
    drawerHideTimer = setTimeout(() => {
      if (!drawerOpen) d.classList.add('hidden');
    }, 210);
  }

  function openWhatsApp() {
    const url = 'https://wa.me/919026124611?text='
      + encodeURIComponent('Hi, I need help with ReelPost Pro');
    let w = null;
    try {
      w = window.open(url, '_blank');
    } catch {}
    if (w) {
      try {
        w.opener = null;
      } catch {}
    } else {
      toast('WhatsApp nahi mila', false);
    }
  }

  // ============================================================ logs overlay

  let logsOpen = false;
  let logsTimer = null;
  let lastLogsRaw = '';

  async function fetchLogs() {
    const r = await api('/api/logs');
    if (!r || !r.ok) return;
    const text = r.text || '';
    lastLogsRaw = text;
    $('logsView').textContent = text.length === 0
      ? 'Abhi koi log nahi. Kuch action karo (START, Folder, Connect).'
      : text;
    $('logsState').textContent = 'logcat tag: ' + r.tag + '  ·  ' + r.size + ' lines';
    $('logsFoot').textContent = 'File: ' + r.file
      + '\nACS Log Reader: tag ' + r.tag + ' automatic dikhega.';
    const sc = $('logsScroll');
    sc.scrollTop = sc.scrollHeight;
  }

  function showLogs() {
    if (logsOpen) return;
    logsOpen = true;
    $('logsOverlay').classList.remove('hidden');
    $('logsView').textContent = '';
    api('/api/logs/open', { method: 'POST' });
    fetchLogs();
    logsTimer = setInterval(fetchLogs, 1500);
  }

  function hideLogs() {
    if (!logsOpen) return;
    logsOpen = false;
    if (logsTimer) {
      clearInterval(logsTimer);
      logsTimer = null;
    }
    $('logsOverlay').classList.add('hidden');
  }

  async function copyLogs() {
    const text = lastLogsRaw || '';
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {}
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        $('phone').appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }
    if (ok) toast('Log copy ho gaya', false);
  }

  async function clearLogs() {
    await api('/api/logs/clear', { method: 'POST' });
    lastLogsRaw = '';
    $('logsView').textContent = 'Log clear ho gaya.';
  }

  // ============================================================ cloud upload

  function safeUploadName(name) {
    let base = String(name || 'video.mp4').replace(/^.*[\\/]/, '');
    const dot = base.lastIndexOf('.');
    let stem = dot > 0 ? base.slice(0, dot) : base;
    let ext = dot > 0 ? base.slice(dot) : '';
    stem = stem.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
    ext = ext.replace(/[^A-Za-z0-9.]+/g, '');
    if (!stem) stem = 'video';
    if (stem.length > 80) stem = stem.slice(0, 80);
    if (ext.length > 12) ext = ext.slice(0, 12);
    return stem + ext;
  }

  function openCloudUpload(mode) {
    let uploading = false;
    openDialog({
      render(box, close) {
        box.classList.add('picker-dialog', 'upload-dialog');
        const t = document.createElement('div');
        t.className = 'dialog-title';
        t.textContent = '☁️ Videos upload karo';
        box.appendChild(t);
        const sub = document.createElement('div');
        sub.className = 'picker-sub';
        sub.textContent = (mode === 'yt' ? 'YouTube Auto Post' : 'Facebook Auto Post')
          + ' ke liye videos chuno (mp4/mov). Upload ke baad queue me add ho jayengi.';
        box.appendChild(sub);

        const listEl = document.createElement('div');
        listEl.className = 'picker-list upload-list';
        box.appendChild(listEl);

        function msg(text) {
          listEl.innerHTML = '';
          const d = document.createElement('div');
          d.className = 'picker-msg';
          d.textContent = text;
          listEl.appendChild(d);
        }
        msg('Abhi koi video select nahi ki.');

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'video/*,.mp4,.mov,.mkv,.webm,.m4v';
        fileInput.multiple = true;
        fileInput.style.display = 'none';
        box.appendChild(fileInput);

        const actions = document.createElement('div');
        actions.className = 'picker-actions';
        box.appendChild(actions);
        const chooseBtn = document.createElement('button');
        chooseBtn.className = 'btn primary blue';
        chooseBtn.textContent = '🎬 Videos chuno';
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'btn ghost';
        cancelBtn.textContent = 'Cancel';
        actions.appendChild(chooseBtn);
        actions.appendChild(cancelBtn);
        cancelBtn.addEventListener('click', close);
        chooseBtn.addEventListener('click', () => {
          if (uploading) return;
          fileInput.value = '';
          fileInput.click();
        });

        function addRow(name) {
          const rowEl = document.createElement('div');
          rowEl.className = 'upload-row';
          const nm = document.createElement('div');
          nm.className = 'upload-name';
          nm.textContent = name;
          const barWrap = document.createElement('div');
          barWrap.className = 'upload-bar-wrap';
          const bar = document.createElement('div');
          bar.className = 'upload-bar';
          bar.style.width = '0%';
          barWrap.appendChild(bar);
          const st = document.createElement('div');
          st.className = 'upload-state';
          st.textContent = '0%';
          rowEl.appendChild(nm);
          rowEl.appendChild(barWrap);
          rowEl.appendChild(st);
          listEl.appendChild(rowEl);
          return { rowEl, bar, st };
        }

        fileInput.addEventListener('change', async () => {
          const files = Array.from(fileInput.files || []);
          if (!files.length || uploading) return;
          uploading = true;
          chooseBtn.disabled = true;
          cancelBtn.disabled = true;
          listEl.innerHTML = '';
          let mod = null;
          try {
            mod = await import('/vendor/blob-client.js');
          } catch (e) {
            msg('Upload client load nahi hua: ' + (e && e.message ? e.message : e));
            uploading = false;
            chooseBtn.disabled = false;
            cancelBtn.disabled = false;
            return;
          }
          const uploaded = [];
          const batch = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
          for (const f of files) {
            const rowRef = addRow(f.name + '  (' + Math.max(1, Math.round(f.size / (1024 * 1024))) + ' MB)');
            try {
              const pathname = 'reelpost/library/' + batch + '/' + safeUploadName(f.name);
              const blob = await mod.upload(pathname, f, {
                access: 'private',
                handleUploadUrl: '/api/upload',
                multipart: f.size > 5 * 1024 * 1024,
                onUploadProgress: (ev) => {
                  const pct = ev && typeof ev.percentage === 'number' ? Math.max(0, Math.min(100, ev.percentage)) : 0;
                  rowRef.bar.style.width = pct + '%';
                  rowRef.st.textContent = Math.round(pct) + '%';
                },
              });
              rowRef.bar.style.width = '100%';
              rowRef.st.textContent = '✓ ho gaya';
              rowRef.rowEl.classList.add('done');
              uploaded.push({ pathname: (blob && blob.pathname) || pathname, name: f.name });
            } catch (e) {
              rowRef.st.textContent = '✗ fail: ' + (e && e.message ? e.message : String(e));
              rowRef.rowEl.classList.add('fail');
            }
          }
          if (!uploaded.length) {
            toast('Koi video upload nahi hui — dobara try karo', true);
            uploading = false;
            chooseBtn.disabled = false;
            cancelBtn.disabled = false;
            return;
          }
          const r = await api('/api/library/add', { method: 'POST', body: { mode, files: uploaded } });
          if (r && r.state) applyState(r.state);
          uploading = false;
          close();
          if (r && r.toast) toast(r.toast, true);
          else if (r && r.ok === false) toast(r.error || 'Library me add nahi hua', true);
          else toast(uploaded.length + ' video upload ho gayi', true);
        });
      },
    });
  }

  // ============================================================ folder picker

  function openFolderPicker(mode) {
    if (isCloud) {
      openCloudUpload(mode);
      return;
    }
    let cur = '';
    let parent = null;
    let loading = false;

    openDialog({
      render(box, close) {
        box.classList.add('picker-dialog');
        const t = document.createElement('div');
        t.className = 'dialog-title';
        t.textContent = 'Folder chuno';
        box.appendChild(t);
        const sub = document.createElement('div');
        sub.className = 'picker-sub';
        sub.textContent = 'Videos wale folder pe jao, phir "Ye folder chuno" dabao.';
        box.appendChild(sub);
        const pathEl = document.createElement('div');
        pathEl.className = 'picker-path';
        box.appendChild(pathEl);
        const listEl = document.createElement('div');
        listEl.className = 'picker-list';
        box.appendChild(listEl);
        const actions = document.createElement('div');
        actions.className = 'picker-actions';
        box.appendChild(actions);

        const upBtn = document.createElement('button');
        upBtn.className = 'btn ghost';
        upBtn.textContent = '⬆ Upar';
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'btn ghost';
        cancelBtn.textContent = 'Cancel';
        const chooseBtn = document.createElement('button');
        chooseBtn.className = 'btn primary blue';
        chooseBtn.textContent = '📁 Ye folder chuno';
        actions.appendChild(upBtn);
        actions.appendChild(cancelBtn);
        actions.appendChild(chooseBtn);
        cancelBtn.addEventListener('click', close);

        function msg(text) {
          listEl.innerHTML = '';
          const d = document.createElement('div');
          d.className = 'picker-msg';
          d.textContent = text;
          listEl.appendChild(d);
        }

        function row(icon, name, isVideo, onClick) {
          const b = document.createElement('button');
          b.className = 'picker-row' + (isVideo ? ' video' : '');
          const ic = document.createElement('span');
          ic.className = 'ico';
          ic.textContent = icon;
          const nm = document.createElement('span');
          nm.className = 'nm';
          nm.textContent = name;
          b.appendChild(ic);
          b.appendChild(nm);
          if (onClick) b.addEventListener('click', onClick);
          listEl.appendChild(b);
        }

        async function load(path) {
          if (loading) return;
          loading = true;
          msg('Loading…');
          chooseBtn.disabled = true;
          const r = await api('/api/fs/list?path=' + encodeURIComponent(path));
          loading = false;
          if (!r || !r.ok) {
            msg((r && r.error) ? r.error : 'Folder read nahi hua');
            chooseBtn.disabled = true;
            return;
          }
          cur = r.path || '';
          parent = r.parent == null ? null : r.parent;
          pathEl.textContent = cur || 'Drives';
          upBtn.disabled = parent === null;
          chooseBtn.disabled = cur === '';
          listEl.innerHTML = '';
          if (r.dirs && r.dirs.length) {
            for (const d of r.dirs) {
              row('📁', d.name, false, () => load(d.path));
            }
          }
          if (r.videos && r.videos.length) {
            for (const v of r.videos) row('🎬', v, true, null);
          }
          if ((!r.dirs || !r.dirs.length) && (!r.videos || !r.videos.length)) {
            msg('Is folder me koi subfolder ya video nahi.');
          }
        }

        upBtn.addEventListener('click', () => {
          if (parent !== null) load(parent);
        });

        chooseBtn.addEventListener('click', async () => {
          if (cur === '') return;
          const chosen = cur;
          chooseBtn.disabled = true;
          chooseBtn.textContent = 'Scan ho raha hai…';
          const endpoint = mode === 'yt' ? '/api/yt/folder' : '/api/fb/folder';
          const r = await api(endpoint, { method: 'POST', body: { path: chosen } });
          close();
          if (r.state) applyState(r.state);
          if (r.toast) toast(r.toast, true);
        });

        load('');
      },
    });
  }

  // ============================================================ URL source

  function openUrlDialog(mode) {
    const label = mode === 'yt' ? 'YouTube Auto Post' : 'Facebook Auto Post';
    const saved = state ? (mode === 'yt' ? state.ytUrlSource : state.fbUrlSource) : '';
    let scanning = false;
    openDialog({
      render(box, close) {
        box.classList.add('picker-dialog', 'upload-dialog');
        const t = document.createElement('div');
        t.className = 'dialog-title';
        t.textContent = '🔗 URL Video Source';
        box.appendChild(t);
        const sub = document.createElement('div');
        sub.className = 'picker-sub';
        sub.textContent = 'YouTube channel link, Facebook page link ya Facebook profile link paste karo. '
          + 'Source ke saare public videos auto-detect honge (oldest/first video se shuru) aur '
          + label + ' me timer par ek-ek karke upload honge. Source permanently save rahega jab tak tum khud change na karo. '
          + 'YouTube link FB ke liye aur FB link YT ke liye bhi chalega (cross-post).';
        box.appendChild(sub);
        const input = document.createElement('input');
        input.className = 'input';
        input.placeholder = 'https://youtube.com/@channel  ya  https://facebook.com/page';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.value = saved || '';
        box.appendChild(input);
        let cookieEl = null;
        if (mode === 'fb') {
          const ckLabel = document.createElement('div');
          ckLabel.className = 'picker-sub';
          ckLabel.style.cssText = 'padding:10px 2px 4px;text-align:left;font-weight:600;';
          ckLabel.textContent = 'Facebook cookies (poori list ke liye zaroori)';
          box.appendChild(ckLabel);
          cookieEl = document.createElement('textarea');
          cookieEl.className = 'input';
          cookieEl.rows = 3;
          cookieEl.style.cssText = 'width:100%;min-height:64px;resize:vertical;font-size:12px;line-height:1.35;';
          cookieEl.placeholder = 'c_user=...; xs=...; datr=...';
          cookieEl.spellcheck = false;
          cookieEl.autocomplete = 'off';
          try { cookieEl.value = localStorage.getItem('rp_fb_cookie') || ''; } catch {}
          box.appendChild(cookieEl);
          const ckHelp = document.createElement('div');
          ckHelp.className = 'picker-msg';
          ckHelp.style.cssText = 'padding:4px 2px 0;text-align:left;font-size:11px;line-height:1.4;';
          ckHelp.textContent = 'Bina cookie Facebook server IP se sirf pehle ~20-30 videos deta hai. Poori list ke liye: computer browser me facebook.com login karo → F12 (DevTools) → Network → koi bhi facebook.com request kholo → Request Headers me Cookie copy karo (c_user=...; xs=...; datr=...). Yahan paste karke scan karo. Cookie sirf tumhare browser me save hoti hai, server state me nahi. Khali chhodne par bhi jitne videos milenge wo queue me add ho jayenge.';
          box.appendChild(ckHelp);
        }
        const msgEl = document.createElement('div');
        msgEl.className = 'picker-msg';
        msgEl.style.cssText = 'padding:8px 2px 4px;text-align:left;';
        msgEl.textContent = 'Public source hona chahiye. Scan me thoda time lag sakta hai (channel/page me jitne videos hain).';
        box.appendChild(msgEl);
        const actions = document.createElement('div');
        actions.className = 'picker-actions';
        box.appendChild(actions);
        const scanBtn = document.createElement('button');
        scanBtn.className = 'btn primary blue';
        scanBtn.textContent = '🔍 Detect & Add videos';
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'btn ghost';
        cancelBtn.textContent = 'Cancel';
        actions.appendChild(scanBtn);
        actions.appendChild(cancelBtn);
        cancelBtn.addEventListener('click', () => {
          if (!scanning) close();
        });

        async function doScan() {
          if (scanning) return;
          const url = input.value.trim();
          if (!url) {
            msgEl.style.color = '#DC2626';
            msgEl.textContent = 'Pehle YouTube channel ya Facebook page/profile ka link daalo.';
            return;
          }
          scanning = true;
          scanBtn.disabled = true;
          cancelBtn.disabled = true;
          scanBtn.textContent = '⏳ Detect ho raha hai…';
          msgEl.style.color = '';
          msgEl.textContent = 'Source ke saare videos dhundh rahe hain… thoda time lag sakta hai.';
          let r = null;
          try {
            const fbCookie = mode === 'fb' && cookieEl ? cookieEl.value.trim() : '';
            if (mode === 'fb') {
              try {
                if (fbCookie) localStorage.setItem('rp_fb_cookie', fbCookie);
                else localStorage.removeItem('rp_fb_cookie');
              } catch {}
            }
            r = await api('/api/url/scan', { method: 'POST', body: { mode, url, fbCookie } });
          } catch (e) {
            r = { ok: false, toast: e && e.message ? e.message : String(e) };
          }
          scanning = false;
          scanBtn.disabled = false;
          cancelBtn.disabled = false;
          scanBtn.textContent = '🔍 Detect & Add videos';
          if (!r || r.ok === false) {
            msgEl.style.color = '#DC2626';
            msgEl.textContent = (r && (r.toast || r.error)) || 'Scan fail — link check karke dobara try karo';
            return;
          }
          if (r.state) applyState(r.state);
          close();
          if (r.toast) toast(r.toast, true);
        }
        scanBtn.addEventListener('click', doScan);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') doScan();
        });
        setTimeout(() => {
          try { input.focus(); } catch {}
        }, 60);
      },
    });
  }

  // ============================================================ clip studio

  let selectedSec = 30;
  let selectedCount = 1;
  let clipBusy = false;
  let clipClips = [];
  let clipLastToastSeq = null;
  let clipPollGen = 0;

  function paintClipOptions() {
    for (const b of document.querySelectorAll('#clipSecRow .opt')) {
      b.classList.toggle('selected', parseInt(b.dataset.sec, 10) === selectedSec);
    }
    for (const b of document.querySelectorAll('#clipCntRow .opt')) {
      b.classList.toggle('selected', parseInt(b.dataset.cnt, 10) === selectedCount);
    }
  }

  function setClipStatus(text, color) {
    const el = $('clipStatus');
    el.textContent = text == null ? '' : String(text);
    el.className = 'clip-status ' + (color || 'muted');
  }

  function setClipBusy(b) {
    clipBusy = !!b;
    const btn = $('clipStart');
    btn.disabled = !!b;
    btn.style.opacity = b ? '0.55' : '1';
    btn.textContent = b ? '⏳ Kaam chal raha hai…' : '▶  START';
  }

  function renderClipClips() {
    const list = $('clipList');
    list.innerHTML = '';
    if (!clipClips || clipClips.length === 0) {
      const e = document.createElement('div');
      e.className = 'clip-empty';
      e.textContent = 'Abhi kuch nahi.';
      list.appendChild(e);
      return;
    }
    for (const cl of clipClips) {
      const rowEl = document.createElement('div');
      rowEl.className = 'clip-row';
      const title = document.createElement('div');
      title.className = 'clip-title';
      title.textContent = cl.label;
      rowEl.appendChild(title);
      const sub = document.createElement('div');
      sub.className = 'clip-sub';
      sub.textContent = cl.range + '  ·  ' + (cl.vertical ? 'vertical ✓' : 'horizontal')
        + (cl.saved ? '  ·  saved ✓' : '');
      rowEl.appendChild(sub);
      const btns = document.createElement('div');
      btns.className = 'clip-btns';
      const play = document.createElement('button');
      play.className = 'btn play';
      play.textContent = '▶ Play';
      play.addEventListener('click', () => openPlayDialog(cl));
      const save = document.createElement('button');
      save.className = 'btn save';
      save.textContent = cl.saved ? '💾 Saved' : '💾 Save';
      save.addEventListener('click', () => saveClipAction(cl));
      btns.appendChild(play);
      btns.appendChild(save);
      rowEl.appendChild(btns);
      list.appendChild(rowEl);
    }
  }

  function handleClipToastEvent(st) {
    if (!st || typeof st.toastSeq !== 'number') return;
    if (clipLastToastSeq === null) {
      clipLastToastSeq = st.toastSeq;
      return;
    }
    if (st.toastSeq !== clipLastToastSeq) {
      clipLastToastSeq = st.toastSeq;
      if (st.toast) toast(st.toast, true);
    }
  }

  function applyClipStatus(st, useToastEvent = true) {
    if (!st) return;
    if (st.cloud) {
      isCloud = true;
      paintCloudUi();
    }
    if (typeof st.status === 'string') setClipStatus(st.status, st.statusColor);
    if (Array.isArray(st.clips)) {
      clipClips = st.clips;
      renderClipClips();
    }
    if (useToastEvent) handleClipToastEvent(st);
    if (typeof st.running === 'boolean') setClipBusy(st.running);
  }

  function startClipPolling() {
    const gen = ++clipPollGen;
    const tick = async () => {
      if (gen !== clipPollGen) return;
      const st = await api('/api/clip/status');
      if (gen !== clipPollGen) return;
      if (st && st.status !== undefined) {
        applyClipStatus(st, true);
        if (st.running) {
          setTimeout(tick, 350);
          return;
        }
        refreshState(false);
        return;
      }
      setTimeout(tick, 900);
    };
    setTimeout(tick, 150);
  }

  async function startClipAction() {
    if (clipBusy) return;
    const raw = $('clipUrl').value.trim();
    if (!raw) {
      toast('Pehle YouTube link paste karo', true);
      return;
    }
    const sec = selectedSec;
    const cnt = selectedCount;
    const r = await api('/api/clip/start', {
      method: 'POST',
      body: { url: raw, sec, count: cnt },
    });
    if (!r || !r.ok) {
      toast((r && r.toast) || 'Clip nahi bana — Logs dekho', true);
      return;
    }
    clipLastToastSeq = 0;
    clipClips = [];
    renderClipClips();
    setClipStatus('Shuru ho rahe hain… (' + sec + 's × ' + cnt + ')', 'muted');
    setClipBusy(true);
    startClipPolling();
  }

  async function saveClipAction(cl) {
    if (!cl || !cl.exists) {
      toast('File nahi mili', true);
      return;
    }
    const r = await api('/api/clip/save', { method: 'POST', body: { index: cl.index } });
    if (!r) {
      toast('Save fail', true);
      return;
    }
    if (r.status !== undefined) applyClipStatus(r, false);
    if (r.toast) toast(r.toast, true);
    if (r.ok && r.downloadUrl) {
      try {
        const a = document.createElement('a');
        a.href = r.downloadUrl;
        if (r.name) a.download = r.name;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          try {
            a.remove();
          } catch {}
        }, 1500);
      } catch {}
    }
    refreshState(false);
  }

  async function initClipStatus() {
    const st = await api('/api/clip/status');
    if (!st || st.status === undefined) return;
    clipLastToastSeq = st.toastSeq;
    if (st.jobId > 0) {
      applyClipStatus(st, false);
      if (st.running) startClipPolling();
    }
  }

  // ============================================================ facebook actions

  let fbConnecting = false;
  let ytConnecting = false;

  async function fbToggleAction() {
    const r = await api('/api/fb/toggle', { method: 'POST' });
    if (r.state) applyState(r.state);
    if (r.toast) toast(r.toast, true);
  }

  async function fbResetAction() {
    const r = await api('/api/fb/reset', { method: 'POST' });
    if (r.state) applyState(r.state);
  }

  async function fbChangeAction() {
    const r = await api('/api/fb/disconnect', { method: 'POST' });
    if (r.state) applyState(r.state);
  }

  async function fbSaveAction() {
    const r = await api('/api/fb/settings', {
      method: 'POST',
      body: {
        hours: $('fbHours').value,
        maxCaption: $('fbMax').value,
        reelMode: $('fbReel').checked,
      },
    });
    if (r.state) applyState(r.state);
    if (r.toast) toast(r.toast, false);
  }

  async function fbConnectAction() {
    if (fbConnecting) return;
    const appId = $('fbAppId').value.trim();
    const appSecret = $('fbAppSecret').value.trim();
    const userToken = $('fbUserToken').value.trim();
    if (!appId || !appSecret || !userToken) {
      toast('Teeno fields bharo', true);
      return;
    }
    fbConnecting = true;
    toast('Connecting…', false);
    try {
      const r = await api('/api/fb/connect', { method: 'POST', body: { appId, appSecret, userToken } });
      if (!r || !r.ok) {
        toast((r && r.toast) || 'Exchange fail', true);
        return;
      }
      if (Array.isArray(r.missing) && r.missing.length) {
        fbPermissionDialog(r.missing);
      }
      if (r.pages === null || r.pages === undefined) {
        toast('Parse fail', true);
        return;
      }
      if (!r.pages.length) {
        toast('Koi Page nahi mila: ' + (r.pagesRaw || ''), true);
        return;
      }
      showPagePicker(r.pages);
    } finally {
      fbConnecting = false;
    }
  }

  // ============================================================ youtube auto actions

  async function ytToggleAction() {
    const r = await api('/api/yt/toggle', { method: 'POST' });
    if (r.state) applyState(r.state);
    if (r.toast) toast(r.toast, true);
  }

  async function ytResetAction() {
    const r = await api('/api/yt/reset', { method: 'POST' });
    if (r.state) applyState(r.state);
  }

  async function ytChangeAction() {
    const r = await api('/api/yt/disconnect', { method: 'POST' });
    if (r.state) applyState(r.state);
  }

  async function ytSaveAction() {
    const r = await api('/api/yt/settings', {
      method: 'POST',
      body: { hours: $('ytHours').value, shortsMode: $('ytShorts').checked },
    });
    if (r.state) applyState(r.state);
    if (r.toast) toast(r.toast, false);
  }

  async function ytPrivacyAction(privacy) {
    if (state) {
      state.ytPrivacy = privacy;
      paintPrivacy();
    }
    const r = await api('/api/yt/privacy', { method: 'POST', body: { privacy } });
    if (r && r.state) applyState(r.state);
  }

  async function ytConnectAction() {
    if (ytConnecting) return;
    const clientId = $('ytClientId').value.trim();
    const clientSecret = $('ytClientSecret').value.trim();
    const refreshToken = $('ytRefreshToken').value.trim();
    if (!clientId || !clientSecret || !refreshToken) {
      toast('Teeno fields bharo', true);
      return;
    }
    ytConnecting = true;
    toast('Verifying…', false);
    try {
      const r = await api('/api/yt/connect', {
        method: 'POST',
        body: { clientId, clientSecret, refreshToken },
      });
      if (!r) {
        showMessageDialog(
          '⚠️ Connect fail',
          'Network error\n\nCheck karo: Client ID, Secret, Refresh Token sahi hai aur YouTube Data API v3 enabled hai.',
        );
        return;
      }
      if (r.state) applyState(r.state);
      if (r.ok) {
        if (r.toast) toast(r.toast, true);
      } else if (r.dialog) {
        showMessageDialog(r.dialog.title, r.dialog.message);
      } else {
        toast(r.toast || 'Connect fail', true);
      }
    } finally {
      ytConnecting = false;
    }
  }

  // ============================================================ events

  function bindEvents() {
    // top bar / drawer
    $('burger').addEventListener('click', openDrawer);
    $('drawerScrim').addEventListener('click', closeDrawer);
    for (const id of ['menuFb', 'menuYt', 'menuYtAuto']) {
      $(id).addEventListener('click', () => {
        const target = $(id).dataset.target;
        selectSection(target);
        closeDrawer();
      });
    }
    $('menuLogs').addEventListener('click', () => {
      closeDrawer();
      setTimeout(showLogs, 220);
    });
    $('supportBtn').addEventListener('click', openWhatsApp);

    // logs overlay
    $('logsClose').addEventListener('click', hideLogs);
    $('logsCopy').addEventListener('click', copyLogs);
    $('logsClear').addEventListener('click', clearLogs);

    // facebook
    $('fbStart').addEventListener('click', fbToggleAction);
    $('fbFolder').addEventListener('click', () => openFolderPicker('fb'));
    $('fbUrl').addEventListener('click', () => openUrlDialog('fb'));
    $('fbReset').addEventListener('click', fbResetAction);
    $('fbConnect').addEventListener('click', fbConnectAction);
    $('fbChange').addEventListener('click', fbChangeAction);
    $('fbSave').addEventListener('click', fbSaveAction);
    $('fbFullLogs').addEventListener('click', showLogs);

    // clip studio
    for (const b of document.querySelectorAll('#clipSecRow .opt')) {
      b.addEventListener('click', () => {
        selectedSec = parseInt(b.dataset.sec, 10);
        paintClipOptions();
      });
    }
    for (const b of document.querySelectorAll('#clipCntRow .opt')) {
      b.addEventListener('click', () => {
        selectedCount = parseInt(b.dataset.cnt, 10);
        paintClipOptions();
      });
    }
    $('clipStart').addEventListener('click', startClipAction);
    $('clipUrl').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') startClipAction();
    });

    // youtube auto
    $('ytStart').addEventListener('click', ytToggleAction);
    $('ytFolder').addEventListener('click', () => openFolderPicker('yt'));
    $('ytUrl').addEventListener('click', () => openUrlDialog('yt'));
    $('ytReset').addEventListener('click', ytResetAction);
    $('ytConnect').addEventListener('click', ytConnectAction);
    $('ytChange').addEventListener('click', ytChangeAction);
    $('ytSave').addEventListener('click', ytSaveAction);
    for (const b of document.querySelectorAll('#ytPrivacyRow .opt')) {
      b.addEventListener('click', () => ytPrivacyAction(b.dataset.privacy));
    }

    // escape / back behaviour
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (logsOpen) {
        hideLogs();
        return;
      }
      if (drawerOpen) {
        closeDrawer();
        return;
      }
      if (dialogs.length) {
        dialogs[dialogs.length - 1].close();
        return;
      }
      if (section !== 'fb') selectSection('fb');
    });
  }

  // ============================================================ boot

  function boot() {
    paintClipOptions();
    bindEvents();
    refreshState(true);
    initClipStatus();
    setInterval(() => refreshState(false), 2000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshState(true);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
