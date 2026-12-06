// page/panel.js: the "Cast in VR" panel on the page, plus site helpers (robot check, embedded players).
// One part of the page script: page/index.js joins the parts, in order, into one function.
  // ---------- page panel ----------
  // A card on the right of the page (design/prototype: the in-app page panel), in the app's dark glass:
  //   Cast in VR (big), then any message about this page, the video (if there are several), the format,
  //   and a row of Back / More / Home / Hide. More holds the rarer things (links, controls, closing).
  // It collapses to a small "VR" pill. All of it lives in a shadow root, so the page can't restyle it.
  // Words on a page that needs your own Chrome (lower case), in English, Spanish, French, German,
  // Portuguese, Italian, Japanese, Chinese and Russian. Only phrases that ask you to do something, so
  // an ordinary page that mentions "sign in" in its menu isn't caught.
  const NEEDS_WORDS = {
    robot: new RegExp(['just a moment', 'security verification', 'verify you are human', 'verifying you are human',
      'checking your browser', 'checking if the site connection is secure', 'are you a robot', 'not a robot',
      'human verification', 'unusual traffic', 'attention required', 'captcha', 'press (and|&) hold',
      'no soy un robot', 'eres humano', 'je ne suis pas un robot', 'êtes humain', 'ich bin kein roboter',
      'ein mensch sind', 'não sou um robô', 'você é humano', 'non sono un robot', 'ロボットではありません',
      '人間であることを確認', '人机验证', '我不是机器人', 'я не робот', 'что вы человек'].join('|')),
    signin: new RegExp(['sign in to (confirm|watch|continue|view)', 'log ?in to (watch|continue|view)',
      'you must (be )?(signed|logged) in', 'members only', 'inicia sesión para', 'connectez-vous pour',
      'melde dich an, um', 'faça login para', 'accedi per', 'ログインして', '登录后', 'войдите, чтобы'].join('|')),
    age: new RegExp(['confirm your age', 'age.?restricted', 'are you (over )?18', 'age verification', 'verify your age',
      'mayor de 18', 'mayor de edad', 'avez-vous 18 ans', 'plus de 18 ans', 'über 18', 'maior de 18', 'maggiorenne',
      '18歳以上', '已满18', 'старше 18'].join('|')),
  };

  function buildPanel() {
    loadInter();
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;top:16px;right:16px;z-index:2147483647;';
    host.setAttribute('data-xrvp', '');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        .p { box-sizing: border-box; width: 300px; padding: 14px; border-radius: 18px; display: flex; flex-direction: column; gap: 10px;
             font: 13px/1.35 "Framecast Inter", "Segoe UI", system-ui, sans-serif; color: #F5F6F8;
             background: rgba(18,20,26,.88); -webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px);
             border: 1px solid rgba(255,255,255,.14); box-shadow: 0 24px 60px rgba(0,0,0,.45); }
        button, select { font: inherit; color: inherit; cursor: pointer; margin: 0; }
        .go { height: 48px; border: 0; border-radius: 12px; background: #3E7BFA; font-size: 15px; font-weight: 600;
              box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 1px 2px rgba(0,0,0,.3); }
        .go:hover { background: #5A8FFB; }
        /* Shown first, in amber, when the site's player broke ("Something went wrong"): the fix */
        .reload { height: 52px; border: 0; border-radius: 12px; background: #F59E0B; color: #17130A; font-size: 16px; font-weight: 700; }
        .reload:hover { background: #FBB53C; }
        .go:disabled { background: rgba(255,255,255,.08); color: rgba(245,246,248,.6); box-shadow: none; cursor: default; }
        /* A message about this page sits in the card, under Cast in VR */
        .msg { border-radius: 12px; padding: 9px 11px; background: rgba(245,158,11,.14); border: 1px solid rgba(245,158,11,.45); font-size: 12px; }
        .label { font-size: 11px; color: rgba(245,246,248,.6); margin-bottom: -6px; }
        select { width: 100%; height: 36px; padding: 0 10px; border-radius: 10px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.12); }
        select option { background: #1C1F26; }
        .sb { height: 36px; border-radius: 10px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.12); padding: 0 10px; }
        .sb:hover { background: rgba(255,255,255,.16); }
        .row { display: flex; gap: 6px; } .row .sb { flex: 1; padding: 0 6px; white-space: nowrap; }
        .wide { width: 100%; }
        .more { display: flex; flex-direction: column; gap: 8px; }
        .helpbox { border-radius: 12px; padding: 8px 10px; background: rgba(255,255,255,.05); font-size: 12px; }
        .helpbox td { padding: 3px 10px 3px 0; vertical-align: top; } .helpbox b { color: #8AB4FF; white-space: nowrap; }
        .helpbtn.on { background: #3E7BFA; }
        .mini { width: auto; padding: 10px 16px; border-radius: 999px; font-weight: 700; cursor: pointer; }
      </style>
      <div class="p full">
        <button class="reload" style="display:none" title="Load this page again: the site's player stopped">↻ Refresh video</button>
        <button class="go">▶ Cast in VR</button>
        <div class="msg" style="display:none"></div>
        <button class="sb wide inchrome" style="display:none" title="Open this page in your normal Chrome">Open in my Chrome</button>
        <div class="label vidlabel" style="display:none">Video</div>
        <select class="vid" title="Which video on the page to show in VR" style="display:none"></select>
        <div class="label">Format in VR</div>
        <select class="mode">${MODES.map(m => `<option value="${m.id}">${m.label}</option>`).join('')}</select>
        <div class="more" style="display:none">
          <div class="row"><button class="sb helpbtn" title="Show the VR controls">Controls</button><button class="sb tochrome" title="Go back to your normal Chrome (this app stays open)">Back to Chrome</button></div>
          <div class="helpbox" style="display:none"><table>${HELP_ROWS.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${v}</td></tr>`).join('')}</table></div>
          <button class="sb wide straight" title="On: a video you pick opens in your headset right away. The same switch as App home → Settings">Go straight to VR: On</button>
          <button class="sb wide adult18" title="Hide this video until private videos are turned on (with your PIN)">Make this video private</button>
          <button class="sb wide quit" title="Close Framecast">Close Framecast</button>
        </div>
        <div class="row">
          <button class="sb back" title="Back to the previous page">← Back</button>
          <button class="sb moretoggle" title="Controls and more">More</button>
          <button class="sb apphome" title="App home: your VR sites and favourites">⌂ Home</button>
          <button class="sb x" title="Hide this panel">Hide</button>
        </div>
      </div>
      <div class="p mini" style="display:none" title="Show the Framecast panel">▶ Framecast: Cast in VR</div>`;
    const $ = s => root.querySelector(s);
    const full = $('.full'), mini = $('.mini'), msg = $('.msg'), sel = $('.mode'), go = $('.go'), vsel = $('.vid');
    let userPicked = false, lastVideo = null;
    let chosen = null, chosenByUser = false, videos = [], lastVrBtn = null, shownBroken = false;

    // Outline a video on the page for a moment so you can see which one is selected.
    function flash(v) {
      if (!v) return;
      const old = v.style.outline, oldOff = v.style.outlineOffset;
      v.style.outline = '5px solid #1a73e8'; v.style.outlineOffset = '-5px';
      try { v.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch {}
      setTimeout(() => { v.style.outline = old; v.style.outlineOffset = oldOff; }, 2000);
    }
    const describe = (v, i) => {
      const bits = [`#${i + 1}`, v.videoWidth ? `${v.videoWidth}×${v.videoHeight}` : 'loading'];
      if (isFinite(v.duration)) bits.push(fmt(v.duration));
      if (!v.paused) bits.push('▶ playing');
      if (v.muted) bits.push('muted');
      if (v === userPlayed) bits.push('(you started it)');
      return bits.join(' · ');
    };
    vsel.addEventListener('change', () => {
      chosen = videos[+vsel.value] || null; chosenByUser = true;
      flash(chosen);
    });
    vsel.addEventListener('focus', () => flash(videos[+vsel.value]));
    sel.addEventListener('change', () => { userPicked = true; rememberMode(sel.value); if (active) { active.auto = false; active.setMode(sel.value); } });
    $('.x').addEventListener('click', () => { full.style.display = 'none'; mini.style.display = ''; });
    mini.addEventListener('click', () => { full.style.display = ''; mini.style.display = 'none'; });
    window.__xrvp.onModeChange = id => { sel.value = id; };

    const say = t => { msg.textContent = t; msg.style.display = t ? '' : 'none'; };
    const note = t => { msg.dataset.err = '1'; say(t); setTimeout(() => { msg.dataset.err = ''; say(''); }, 3000); };
    // Casting couldn't finish by itself (app/browser.js autoStartVR): open the panel with what went
    // wrong, so you can fix it here (pick the video, the format) and press Cast in VR.
    // The site's player broke (YouTube: "Something went wrong"): then Refresh video is the answer.
    const playerBroken = () => { const e = document.querySelector('.ytp-error'); return !!(e && e.offsetParent); };
    const BROKEN_MSG = "The video didn't load (the site's player stopped). Press Refresh video.";
    window.__xrvp.needsYou = t => { full.style.display = ''; mini.style.display = 'none'; msg.dataset.err = '1'; say(playerBroken() ? BROKEN_MSG : t); };

    $('.back').addEventListener('click', () => history.back());
    $('.reload').addEventListener('click', () => { vlog('Refresh video pressed'); location.reload(); });
    $('.moretoggle').addEventListener('click', () => {
      const box = $('.more'), open = box.style.display === 'none';
      box.style.display = open ? '' : 'none';
      $('.moretoggle').textContent = open ? 'Less' : 'More';
    });
    $('.helpbtn').addEventListener('click', () => {
      const box = $('.helpbox'), open = box.style.display === 'none';
      box.style.display = open ? '' : 'none';
      $('.helpbtn').classList.toggle('on', open);
    });
    $('.inchrome').addEventListener('click', () => window.__xrvpApp ? window.__xrvpApp('openinchrome', location.href) : note('Only works in the Framecast app.'));
    $('.apphome').addEventListener('click', () => window.__xrvpApp ? window.__xrvpApp('home') : note('Only works in the Framecast app.'));
    $('.tochrome').addEventListener('click', () => window.__xrvpApp ? window.__xrvpApp('chrome') : note('Only works in the Framecast app.'));
    // Go straight to VR (app/library.js settings): the same switch as App home → Settings.
    const straightBtn = $('.straight');
    const showStraight = s => { if (s && 'straight' in s) { straightBtn.dataset.on = s.straight ? '1' : ''; straightBtn.textContent = 'Go straight to VR: ' + (s.straight ? 'On' : 'Off'); } };
    if (window.__xrvpApp) window.__xrvpApp('settings').then(showStraight).catch(() => {});
    straightBtn.addEventListener('click', async () => {
      if (!window.__xrvpApp) return note('Only works in the Framecast app.');
      showStraight(await window.__xrvpApp('setsetting', { name: 'straight', value: !straightBtn.dataset.on }));
    });
    // Is this video private (its 18+ mark in app/library.js): asked when the panel opens, then switched by the button.
    const adultBtn = $('.adult18');
    const showAdult = on => { adultBtn.dataset.on = on ? '1' : ''; adultBtn.textContent = on ? 'Private ✓ (press to undo)' : 'Make this video private'; };
    if (window.__xrvpApp) window.__xrvpApp('isadult', location.href).then(showAdult).catch(() => {});
    adultBtn.addEventListener('click', async () => {
      if (!window.__xrvpApp) return note('Only works in the Framecast app.');
      const on = !adultBtn.dataset.on;
      await window.__xrvpApp('markadultvideo', { name: document.title, url: location.href, on });
      vlog(on ? 'made this video private' : 'this video is no longer private');
      showAdult(on);
    });
    $('.quit').addEventListener('click', () => window.__xrvpApp ? window.__xrvpApp('close') : note('Only works in the Framecast app.'));

    // The biggest visible player frame from another site, as an http(s) address, or null.
    let embed = null;
    function findEmbeddedPlayer() {
      let best = null, bestArea = 0;
      for (const f of document.querySelectorAll('iframe[src]')) {
        let u; try { u = new URL(f.src, location.href); } catch { continue; }
        if (!/^https?:$/.test(u.protocol) || u.origin === location.origin) continue;
        if (/challenges\.cloudflare|recaptcha|hcaptcha|doubleclick|googlesyndication|facebook\.com\/plugins|platform\.twitter/i.test(u.href)) continue;
        const r = f.getBoundingClientRect(), area = r.width * r.height;
        if (r.width < 320 || r.height < 180 || getComputedStyle(f).visibility === 'hidden') continue;
        const playerish = /youtube(-nocookie)?\.com\/embed|player\.vimeo\.com|dailymotion\.com\/embed|player\.twitch\.tv|deovr\.com|\/embed\b|player/i.test(u.href) || /autoplay|fullscreen/.test(f.allow || '') || f.allowFullscreen;
        if (playerish && area > bestArea) { best = u.href; bestArea = area; }
      }
      return best;
    }

    // A picture of this page for its tile on the home screen (app/thumbs.js): once its video has played
    // a couple of seconds, or 4 seconds after a page with no video opens. Never while the Starting VR
    // cover is up; the panel hides for that moment so it isn't in the picture. Once per address.
    let pageUrl = '', pageSince = 0, thumbDone = '';
    function takeThumb(v) {
      if (location.href !== pageUrl) { pageUrl = location.href; pageSince = Date.now(); }
      if (!window.__xrvpApp || thumbDone === pageUrl || window.__xrvp.hideStarting || document.hidden) return;
      if (v ? v.paused || v.currentTime < 2 || !v.videoWidth : Date.now() - pageSince < 4000) return;
      thumbDone = pageUrl;
      const r = v && v.getBoundingClientRect();
      host.style.visibility = 'hidden';
      window.__xrvpApp('thumb', { url: pageUrl, rect: r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null })
        .catch(() => {}).finally(() => { host.style.visibility = ''; });
    }

    function refresh() {
      videos = listVideos();
      if (chosen && !videos.includes(chosen)) { chosen = null; chosenByUser = false; }
      // Your own choice wins; a video you just pressed play on replaces an automatic pick.
      if (!chosenByUser || (userPlayed && userPlayed !== chosen && Date.now() - userPlayedAt < 3000 && videos.includes(userPlayed))) {
        const auto = pickVideo(videos);
        if (auto !== chosen && chosenByUser) chosenByUser = false;
        chosen = auto;
      }
      const v = chosen;
      vsel.style.display = $('.vidlabel').style.display = videos.length > 1 ? '' : 'none';
      if (vsel !== root.activeElement) {
        vsel.innerHTML = videos.map((x, i) => `<option value="${i}">${describe(x, i)}</option>`).join('');
        if (v) vsel.value = String(videos.indexOf(v));
      }
      // A player embedded from another site (a YouTube player in a blog, say): with browser security
      // on, the app can't reach inside it, but it can open that player on its own page.
      embed = v || active ? null : findEmbeddedPlayer();
      go.disabled = !(v || embed) || !!active;
      // The site's player broke (YouTube: "Something went wrong. Refresh or try again later"): Refresh
      // video comes first, and the panel opens (once) so you see it, even if you had hidden it.
      const broken = !active && playerBroken();
      $('.reload').style.display = broken ? '' : 'none';
      if (broken && !shownBroken) {
        shownBroken = true;
        full.style.display = ''; mini.style.display = 'none';
        msg.dataset.err = '1'; say(BROKEN_MSG);
        vlog('site player error on the page: showing Refresh video');
      }
      go.textContent = active ? 'In VR…' : v ? '▶ Cast in VR' : embed ? '▶ Open the embedded video' : 'Pick a video to cast in VR';
      // Sent from the Chrome extension with a time: jump there once the video can seek.
      const seekEnd = v ? (isFinite(v.duration) ? v.duration : (v.seekable.length ? v.seekable.end(v.seekable.length - 1) : 0)) : 0;
      if (window.__xrvpResumeAt && v && v.readyState >= 1 && seekEnd > window.__xrvpResumeAt) {
        v.currentTime = window.__xrvpResumeAt;
        vlog('resumed at', window.__xrvpResumeAt.toFixed(1));
        window.__xrvpResumeAt = 0;
      }

      // Things only your own Chrome can sort out, where you're signed in (the extension says what to do):
      //   robot: a "checking you're human" page or check box   signin: the site wants you signed in
      //   age: it wants to confirm your age   drm: the video is protected, so VR can't show its picture
      // Spotted first by things that look the same in every language (the check box's frame, a password
      // box), then by the page's words (English, plus the most common other languages: NEEDS_WORDS).
      const head = (document.title + ' ' + (document.body ? document.body.innerText.slice(0, 1500) : '')).toLowerCase();
      // Only a check you can see on the first screen counts: many ordinary pages load Google's invisible
      // reCAPTCHA (a hidden frame) or have one in a comment form further down (DeoVR, AirPano: 2026-12-05).
      const onScreen = el => { const r = el.getBoundingClientRect(); return r.width >= 60 && r.height >= 40 && r.top < innerHeight && r.bottom > 0 && getComputedStyle(el).visibility !== 'hidden'; };
      const checkBox = [...document.querySelectorAll('iframe[src*="challenges.cloudflare.com"], iframe[src*="/recaptcha/"], iframe[src*="hcaptcha.com"], iframe[src*="captcha-delivery.com"], iframe[src*="arkoselabs.com"], #challenge-form, .cf-turnstile, .g-recaptcha, .h-captcha, #px-captcha')].some(onScreen);
      const passwordBox = [...document.querySelectorAll('input[type=password]')].some(i => i.offsetWidth > 0);
      const need = active ? null
        : checkBox || NEEDS_WORDS.robot.test(head) ? 'robot'
        : v && v.mediaKeys ? 'drm'
        : v ? null
        : passwordBox || NEEDS_WORDS.signin.test(head) ? 'signin'
        : NEEDS_WORDS.age.test(head) ? 'age' : null;
      $('.inchrome').style.display = need || window.__xrvpWantChrome ? '' : 'none';   // WantChrome: the site kept stopping the video (page/recover.js)
      if (!need) window.__xrvpNeedSince = 0;
      else {
        // Wait 5 seconds first (not for a protected video): many checks pass by themselves, and pages
        // settle. Then, if you were casting (the Starting VR cover is up), the page goes back to your Chrome.
        const since = window.__xrvpNeedSince || (window.__xrvpNeedSince = Date.now() - (need === 'drm' ? 5000 : 0));
        if (!window.__xrvpNeedLogged) { window.__xrvpNeedLogged = true; vlog('needs your own Chrome (' + need + '):', location.hostname); }
        if (Date.now() - since > 5000 && window.__xrvpApp && window.__xrvp.hideStarting && !window.__xrvpNeedSent) {
          window.__xrvpNeedSent = true;
          window.__xrvpApp('backtochrome', { url: location.href, why: need }).catch(() => {});
        } else if (!msg.dataset.err) say({ robot: 'This site is checking whether you are a person…', signin: 'This site wants you to sign in.',
          age: 'This site wants to confirm your age.', drm: 'This video is protected, so it can’t play in VR.' }[need]);
        if (need !== 'drm') return;
      }

      takeThumb(v);

      // The site's own VR button: point it out (once per page) and say to click it before playing.
      const vrBtn = active ? null : findSiteVRButton();
      if (vrBtn && vrBtn !== lastVrBtn) {
        lastVrBtn = vrBtn;
        const old = vrBtn.style.outline;
        vrBtn.style.outline = '3px solid #ffb74d';
        setTimeout(() => { vrBtn.style.outline = old; }, 6000);
        vlog('site VR button found');   // (not its label: that can name the video)
      }
      if (!vrBtn) lastVrBtn = null;

      const low = v && v.videoHeight && v.videoHeight < 720;
      go.title = v && v.videoWidth ? `Video found: ${v.videoWidth}×${v.videoHeight}` : '';
      if (!active && !msg.dataset.err && vrBtn) {
        say('⚠ This player has its own VR button (outlined in orange). Click it before playing: it starts the site\'s own VR mode in SteamVR. ' +
            'If that doesn\'t work, use ▶ Cast in VR instead, but not both at once.');
      } else if (!active && !msg.dataset.err) say(low
        ? (videos.length > 1
          ? `The selected video is only ${v.videoWidth}×${v.videoHeight}. Press play on the main video, or pick it in the first list.`
          : `Only a small ${v.videoWidth}×${v.videoHeight} video is on this page (probably a preview or ad). Start the main video first.`)
        : '');
      if (v && v !== lastVideo) { lastVideo = v; userPicked = false; }
      sampleLooks(v);
      if (v && !userPicked && !active) sel.value = guessMode(v);
      // VR started before the picture could be checked: switch to the right format once, as soon as it's clear.
      if (active && active.auto && active.video === v && !userPicked && pictureLayout(v).sure) {
        active.auto = false;
        const g = guessMode(v);
        if (g !== active.modeId()) { vlog('format corrected to', g); active.setMode(g); sel.value = g; }
      }
    }
    setInterval(refresh, 1000);
    refresh();

    go.addEventListener('click', async () => {
      const v = chosen;
      if (!v && embed) { vlog('opening embedded player from', new URL(embed).hostname); location.href = embed; return; }
      if (!v) return;
      vlog('chosen video', describe(v, videos.indexOf(v)), 'score', score(v).toFixed(1), 'of', videos.length);
      { const P = pictureLayout(v); vlog('format', sel.value, 'picture', P.layout, 'sbs', P.sbs && P.sbs.toFixed(2), 'tb', P.tb && P.tb.toFixed(2), 'wrap', JSON.stringify(P.wrap || {})); }
      const sayErr = t => { msg.dataset.err = t ? '1' : ''; say(t); if (t && window.__xrvp.hideStarting) window.__xrvp.hideStarting(); };   // show the error, not the cover
      sayErr('');
      try {
        go.disabled = true; go.textContent = 'Starting VR…';
        const err = await enterVR(v, sel.value);
        if (err && err.wantChrome) window.__xrvpWantChrome = true;   // shows Open in my Chrome
        if (err) sayErr(err.name === 'SecurityError'
          ? 'This site blocks other code from reading its video (or it is DRM-protected), so it cannot be shown in VR.'
          : 'VR stopped: ' + err.message);
      } catch (e) {
        vlog('enter VR failed:', e.name, e.message);
        const siteVR = e.name === 'InvalidStateError' && /already an active/i.test(e.message);
        // NotSupportedError: Chrome found no VR to start. SteamVR is closed, or stuck after it took
        // the view away from Chrome; restarting SteamVR fixes it.
        const noVR = e.name === 'NotSupportedError';
        vfail(e);   // every failed start is logged (page/vr-session.js)
        sayErr(siteVR ? 'The site\'s own VR mode is already running. Leave it first (or keep watching in it).'
          : noVR ? 'SteamVR isn\'t ready for VR. Restart SteamVR (close it and start it again), then press Cast in VR.'
          : e.message || String(e));
      }
      refresh();
    });

    // When a video is sent from the extension, the app asks: is the main video ready? then: start VR.
    const autoSince = Date.now();
    // Why VR can't start by itself yet ('' = it can). Each new reason is logged once, so launcher.log
    // shows what a page waited for (an ad, a small picture, a site error...).
    let lastWhy = null;
    const autoWhy = () => {
      const v = chosen, err = siteError();
      if (err) return 'the site shows an error: ' + err;
      if (!v) return 'no main video yet';
      if (active) return 'already in VR';
      if (go.disabled) return 'Cast in VR is unavailable';
      if (v.readyState < 2) return 'the video is loading';
      if (v.videoHeight < 480) return `the picture is small (${v.videoHeight}p)`;
      if (v.mediaKeys) return 'the video is protected (DRM)';                  // it goes back to Chrome instead
      if (findSiteVRButton()) return 'the site has its own VR button';         // let the user choose
      if (isFinite(v.duration) && v.duration < 90) return 'a short video (probably an ad)';
      if (!pictureLayout(v).sure && Date.now() - autoSince <= 8000) return 'working out the format';
      return '';
    };
    window.__xrvp.autoReady = () => {
      const why = autoWhy();
      if (why !== lastWhy) { lastWhy = why; if (why) vlog('auto VR waiting:', why); }
      return !why;
    };
    window.__xrvp.autoGo = () => { if (window.__xrvp.autoReady()) { vlog('starting VR automatically'); go.click(); return true; } return false; };

    // A site that labels itself adult (the RTA label, or a rating of adult/mature) is reported to the
    // app, which marks it 18+ so it stays hidden unless adult sites are on (app/library.js).
    const reportAdult = () => {
      const m = document.querySelector('meta[name="rating" i]');
      if (m && /RTA-5042-1996-1400-1577-RTA|^(adult|mature)$/i.test((m.content || '').trim()) && window.__xrvpApp)
        window.__xrvpApp('detected', { name: location.hostname.replace(/^www\./, ''), url: location.href });
    };
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', reportAdult) : reportAdult();

    const addHost = () => (document.body || document.documentElement).appendChild(host);
    document.body ? addHost() : document.addEventListener('DOMContentLoaded', addHost);
  }

