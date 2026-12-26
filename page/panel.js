// page/panel.js: the "Cast in VR" panel on the page, plus site helpers (robot check, embedded players).
// One part of the page script: page/index.js joins the parts, in order, into one function.
// ---------- page panel ----------
// A card on the right of the page (design/prototype: the in-app page panel), in the app's dark glass:
//   Cast in VR (big), then Favourite / Like / Private for this video, any message about this page, the
//   video (if there are several), the format, and a row of Back / Home / Hide. The VR controls are in VR.
// It collapses to a small "VR" pill. All of it lives in a shadow root, so the page can't restyle it.
// Did this page come from your own Chrome (the extension)? Then a page that needs you goes back there.
let fromChrome = false;
if (window.__xrvpApp)
  window
    .__xrvpApp('fromchrome')
    .then(v => {
      fromChrome = v === true;
    })
    .catch(() => {});

// A page with no video this long after it loaded says "No video found" (sites may add theirs late).
const NO_VIDEO_MS = 10000;
// Seconds counted down before a video casts by itself (Go straight to VR), so you can stop it:
// Settings → Go straight to VR → Countdown (3-30), this until the app has answered.
const CAST_COUNTDOWN = 5;

function buildPanel() {
  loadInter();
  // Cast here (the extension put this script in a tab of your Computer Browser, which has its own
  // toolbar): no browser bar. Otherwise the bar across the top of the Framecast Browser (page/bar.js).
  const castHere = !!window.__xrvpCastHere;
  // The switches' icons: the VR player's own (page/vr-menu.js). body fills when on; top (the lock's shackle) never does.
  const tgIcon = (body, top = '') =>
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="b" d="${body}"/>${top ? `<path d="${top}"/>` : ''}</svg>`;
  // The app's settings the panel uses: Go straight to VR and its countdown.
  let prefs = {};
  const prefsLoaded = (window.__xrvpApp ? window.__xrvpApp('settings') : Promise.resolve(null))
    .then(s => {
      prefs = s || {};
    })
    .catch(() => {});
  const bar = castHere ? { status() {} } : buildBar();
  const host = document.createElement('div');
  host.style.cssText = `all:initial;position:fixed;top:${castHere ? 16 : BAR_HEIGHT + 16}px;right:16px;z-index:2147483647;`; // under the browser bar
  host.setAttribute('data-xrvp', '');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = html(`
      <style>
        .p { box-sizing: border-box; width: 300px; padding: 14px; border-radius: 18px; display: flex; flex-direction: column; gap: 10px;
             font: 13px/1.35 "Framecast Inter", "Segoe UI", system-ui, sans-serif; color: #F5F6F8;
             background: rgba(18,20,26,.88); -webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px);
             border: 1px solid rgba(255,255,255,.14); box-shadow: 0 24px 60px rgba(0,0,0,.45); }
        button, select { font: inherit; color: inherit; cursor: pointer; margin: 0; }
        .go, .sp-next { height: 48px; border: 0; border-radius: 12px; background: #3E7BFA; font-size: 15px; font-weight: 600;
              box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 1px 2px rgba(0,0,0,.3); }
        .go:hover, .sp-next:hover { background: #5A8FFB; }
        /* Cast in VR lights up when the video is ready */
        .go.ready { animation: pulse 1.6s ease-in-out infinite; }
        @keyframes pulse { 50% { box-shadow: 0 0 0 6px rgba(62,123,250,.35); } }
        .countdown { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; background: rgba(62,123,250,.18); font-weight: 600; }
        .countdown span { flex: 1; }
        /* The steps when a page can't be cast (page/steps.js) */
        .p.wide { width: 340px; }   /* room for the steps' "where" tags */
        .steps { display: flex; flex-direction: column; gap: 8px; }
        .sp-head { display: flex; gap: 10px; } .sp-head b { font-size: 14px; }
        .warnicon { flex: none; width: 28px; height: 28px; border-radius: 8px; background: rgba(245,158,11,.2); color: #FCD34D; font-weight: 800;
                    display: flex; align-items: center; justify-content: center; }
        .sp-why, .sp-sub { color: rgba(245,246,248,.7); font-size: 12px; }
        .sp-where { font-size: 10.5px; font-weight: 700; letter-spacing: .04em; color: rgba(245,246,248,.6); display: flex; align-items: center; gap: 6px; }
        .sp-tried { color: rgba(245,246,248,.6); font-size: 12px; } .sp-tried:empty { display: none; }
        .where { display: inline-flex; align-items: center; gap: 5px; font-size: 10.5px; font-weight: 600; color: rgba(245,246,248,.6); white-space: nowrap; }
        .wt { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
        .wt.here { background: #3E7BFA; } .wt.chrome { box-sizing: border-box; border: 2px solid #C9CDD3; border-top-width: 4px; border-radius: 3px; }
        .go:disabled { background: rgba(255,255,255,.08); color: rgba(245,246,248,.6); box-shadow: none; cursor: default; }
        .go.loading::before { content: ''; display: inline-block; width: 13px; height: 13px; margin-right: 9px; vertical-align: -2px; border-radius: 50%;
                              border: 2px solid rgba(245,246,248,.35); border-top-color: #fff; animation: turn .9s linear infinite; }
        @keyframes turn { to { transform: rotate(360deg); } }
        /* A message about this page sits in the card, under Cast in VR */
        .msg { border-radius: 12px; padding: 9px 11px; background: rgba(245,158,11,.14); border: 1px solid rgba(245,158,11,.45); font-size: 12px; }
        .label { font-size: 11px; color: rgba(245,246,248,.6); margin-bottom: -6px; }
        /* SteamVR and the headset, under Cast in VR: green connected, amber needs you, grey off */
        .vrstate { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 11.5px; color: rgba(245,246,248,.7); margin-top: -4px; }
        .vrstate i { width: 8px; height: 8px; border-radius: 50%; background: #6B7280; }
        .vrstate.ok i { background: #22C55E; } .vrstate.warn i { background: #F59E0B; }
        select { width: 100%; height: 36px; padding: 0 10px; border-radius: 10px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.12); }
        select option { background: #1C1F26; }
        .sb { height: 36px; border-radius: 10px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.12); padding: 0 10px; }
        .sb:hover { background: rgba(255,255,255,.16); }
        .row { display: flex; gap: 6px; } .row .sb { flex: 1; padding: 0 6px; white-space: nowrap; }
        .wide { width: 100%; }
        /* Favourite, Like, Private: this video's three switches, blue when on */
        .tg { flex: 1; height: 54px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
              border-radius: 12px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.12); font-size: 12px; font-weight: 600; }
        .tg svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
        .tg.on svg .b { fill: currentColor; }   /* filled when on, as in VR and on App home */
        .tg:hover { background: rgba(255,255,255,.16); }
        .tg.on { background: rgba(62,123,250,.28); border-color: #3E7BFA; }
        .mini { width: auto; padding: 10px 16px; border-radius: 999px; font-weight: 700; cursor: pointer; }
      </style>
      <div class="p full">
        <div class="steps" style="display:none"></div>
        <button class="go">▶ Cast in VR</button>
        <div class="vrstate" style="display:none"><i></i><span></span></div>
        <div class="countdown" style="display:none"><span>Casting in 3…</span><button class="sb stopcast">Cancel</button></div>
        <div class="row saverow">
          <button class="tg fav" title="Save to your favourites (App home)">${tgIcon(ICONS.fav)}Favourite</button>
          <button class="tg like" title="Like this video">${tgIcon(SOLID.likeon)}Like</button>
          <button class="tg adult18" title="Hide this video until private videos are turned on (with your PIN)">${tgIcon('M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4')}Private</button>
        </div>
        <div class="msg" style="display:none"></div>
        <button class="sb wide inchrome" style="display:none" title="Open this page in your Computer Browser, where you're signed in">Open in Computer Browser</button>
        <button class="sb wide restart" style="display:none" title="Chrome closes and opens again with your tabs">Restart my browser</button>
        <div class="label vidlabel" style="display:none">Video</div>
        <select class="vid" title="Which video on the page to show in VR" style="display:none"></select>
        <div class="label fmtlabel">Format in VR</div>
        <select class="mode">${MODES.map(m => `<option value="${m.id}">${m.label}</option>`).join('')}</select>
        <div class="row">
          <button class="sb back" title="Back to the previous page">← Back</button>
          <button class="sb apphome" title="App home: your VR sites and favourites">⌂ Home</button>
          <button class="sb x" title="Hide this panel">Hide</button>
        </div>
      </div>
      <div class="p mini" style="display:none" title="Show the Framecast panel">▶ Framecast: Cast in VR</div>`);
  const $ = s => root.querySelector(s);
  const full = $('.full'),
    mini = $('.mini'),
    msg = $('.msg'),
    sel = $('.mode'),
    go = $('.go'),
    vsel = $('.vid');
  let userPicked = false,
    lastPlaying = '', // page/formats.js playingNow
    settled = false; // the format was put right once for this one
  let chosen = null,
    chosenByUser = false,
    videos = [],
    lastVrBtn = null,
    tookOver = '';
  const steps = makeSteps($('.steps')); // page/steps.js

  // Outline a video on the page for a moment so you can see which one is selected.
  function flash(v) {
    if (!v) return;
    const old = v.style.outline,
      oldOff = v.style.outlineOffset;
    v.style.outline = '5px solid #1a73e8';
    v.style.outlineOffset = '-5px';
    try {
      v.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch {}
    setTimeout(() => {
      v.style.outline = old;
      v.style.outlineOffset = oldOff;
    }, 2000);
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
    chosen = videos[+vsel.value] || null;
    chosenByUser = true;
    flash(chosen);
  });
  vsel.addEventListener('focus', () => flash(videos[+vsel.value]));
  sel.addEventListener('change', () => {
    userPicked = true;
    rememberMode(sel.value);
    if (active) {
      active.auto = false;
      active.setMode(sel.value);
    }
  });
  $('.x').addEventListener('click', () => {
    full.style.display = 'none';
    mini.style.display = '';
  });
  mini.addEventListener('click', () => {
    full.style.display = '';
    mini.style.display = 'none';
  });
  window.__xrvp.onModeChange = id => {
    sel.value = id;
  };

  const say = t => {
    msg.textContent = t;
    msg.style.display = t ? '' : 'none';
  };
  let armed = null; // waiting for your one click to VR (armClick, below): its words stay on the panel
  let waiting = false; // waiting for SteamVR and the headset (headsetReady, below): its words stay too
  let preparing = false; // getting ready for your press (show, below): Cast in VR says Loading, and can't be pressed yet
  let asking = false; // Chrome's VR question is open: the "choose Allow" words above it stay too
  const note = t => {
    msg.dataset.err = '1';
    say(t);
    setTimeout(() => {
      msg.dataset.err = '';
      say('');
    }, 3000);
  };
  const openPanel = () => {
    full.style.display = '';
    mini.style.display = 'none';
  };
  // Casting couldn't finish by itself (app/browser.js autoStartVR): open the panel with what went
  // wrong, so you can fix it here (pick the video, the format) and press Cast in VR. If the page has
  // a problem, its steps say what to do instead.
  window.__xrvp.needsYou = t => {
    openPanel();
    if ($('.steps').style.display === 'none') {
      msg.dataset.err = '1';
      say(t);
    }
  };

  // Go straight to VR: a short countdown on the page first, which you can cancel.
  // The app asks, then presses Cast in VR itself (a real click, which Chrome needs to start VR).
  // Answers true to go ahead, false if you cancelled.
  window.__xrvp.castSoon = () =>
    new Promise(done => {
      const box = $('.countdown'),
        label = box.querySelector('span');
      let n = prefs.countdown || CAST_COUNTDOWN;
      const tick = () => {
        label.textContent = `Casting in ${n}…`;
      };
      const finish = ok => {
        clearInterval(timer);
        box.style.display = 'none';
        done(ok);
      };
      openPanel();
      tick();
      box.style.display = '';
      const timer = setInterval(() => {
        if (--n > 0) tick();
        else finish(true);
      }, 1000);
      $('.stopcast').onclick = () => {
        vlog('countdown cancelled');
        finish(false);
      };
    });

  $('.back').addEventListener('click', () => history.back());
  $('.inchrome').addEventListener('click', () =>
    window.__xrvpApp ? window.__xrvpApp('openinchrome', location.href) : note('Only works in the Framecast app.'),
  );
  // Cast here: your browser couldn't start VR (it lost SteamVR); a restart fixes it. The extension asks first.
  // The app closes Chrome and opens it again; if it can't (null: you said no, or the app isn't open), say how.
  $('.restart').addEventListener('click', async () => {
    // Counted by the app once it restarts (this page closes with Chrome): not if you say no.
    const r = window.__xrvpApp && (await window.__xrvpApp('restartbrowser', 'lostlink').catch(() => null));
    if (r && r !== 'ok')
      say('Couldn’t restart your browser. Close Chrome yourself and open it again, then press Cast in VR.');
  });
  $('.apphome').addEventListener('click', () =>
    window.__xrvpApp ? window.__xrvpApp('home') : note('Only works in the Framecast app.'),
  );
  // This video's switches (app/library.js), asked when the panel opens: Favourite and Like ('saved'),
  // Private (its 18+ mark). Each press switches it and the app answers whether it's now on.
  const showOn = (cls, on) => $('.' + cls).classList.toggle('on', !!on);
  const thisVideo = () => ({ name: document.title, url: location.href });
  if (window.__xrvpApp) {
    window
      .__xrvpApp('saved', location.href)
      .then(s => {
        showOn('fav', s && s.fav);
        showOn('like', s && s.like);
      })
      .catch(() => {});
    window
      .__xrvpApp('isadult', location.href)
      .then(on => showOn('adult18', on))
      .catch(() => {});
  }
  for (const [cls, ask] of [
    ['fav', 'fav'],
    ['like', 'like'],
  ]) {
    $('.' + cls).addEventListener('click', async () => {
      if (!window.__xrvpApp) return note('Only works in the Framecast app.');
      const on = await window.__xrvpApp(ask, thisVideo());
      showOn(cls, on === true);
      if (on === 'adult') note(NO_ADULT_LIKES);
    });
  }
  $('.adult18').addEventListener('click', async () => {
    if (!window.__xrvpApp) return note('Only works in the Framecast app.');
    const on = !$('.adult18').classList.contains('on');
    await window.__xrvpApp('markadultvideo', { ...thisVideo(), on });
    vlog(on ? 'made this video private' : 'this video is no longer private');
    showOn('adult18', on);
  });

  // The biggest visible player frame from another site, as an http(s) address, or null.
  let embed = null;
  function findEmbeddedPlayer() {
    let best = null,
      bestArea = 0;
    for (const f of document.querySelectorAll('iframe[src]')) {
      let u;
      try {
        u = new URL(f.src, location.href);
      } catch {
        continue;
      }
      if (!/^https?:$/.test(u.protocol) || u.origin === location.origin) continue;
      if (
        /challenges\.cloudflare|recaptcha|hcaptcha|doubleclick|googlesyndication|facebook\.com\/plugins|platform\.twitter/i.test(
          u.href,
        )
      )
        continue;
      const r = f.getBoundingClientRect(),
        area = r.width * r.height;
      if (r.width < 320 || r.height < 180 || getComputedStyle(f).visibility === 'hidden') continue;
      const playerish =
        /youtube(-nocookie)?\.com\/embed|player\.vimeo\.com|dailymotion\.com\/embed|player\.twitch\.tv|deovr\.com|\/embed\b|player/i.test(
          u.href,
        ) ||
        /autoplay|fullscreen/.test(f.allow || '') ||
        f.allowFullscreen;
      if (playerish && area > bestArea) {
        best = u.href;
        bestArea = area;
      }
    }
    return best;
  }

  // A picture of this page for its tile on the home screen (app/thumbs.js): once its video has played
  // a couple of seconds, or 4 seconds after a page with no video opens. The panel hides for that
  // moment so it isn't in the picture. Once per address.
  let pageUrl = '',
    pageSince = 0,
    thumbDone = '';
  function takeThumb(v) {
    if (location.href !== pageUrl) {
      pageUrl = location.href;
      pageSince = Date.now();
    }
    if (!window.__xrvpApp || thumbDone === pageUrl || document.hidden) return;
    if (v ? v.paused || v.currentTime < 2 || !v.videoWidth : Date.now() - pageSince < 4000) return;
    thumbDone = pageUrl;
    const r = v && v.isConnected && v.getBoundingClientRect(); // a video drawn off the page (DeoVR): the whole page
    host.style.visibility = 'hidden';
    window
      .__xrvpApp('thumb', { url: pageUrl, rect: r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null })
      .catch(() => {})
      .finally(() => {
        host.style.visibility = '';
      });
  }

  // The bar and the panel say how the page is doing: the steps when it has a problem (p), else
  // Loading page → Finding video → Video ready, when Cast in VR lights up.
  let loadedUrl = location.href,
    loadedAt = Date.now(),
    lastShown = null;
  function showState(p, v) {
    const shown = steps.show(active ? null : p);
    if (shown && shown !== lastShown) {
      openPanel();
      vlog('steps shown:', shown);
      countProblem(shown);
    } // once per problem, even if you hid the panel
    lastShown = shown;
    full.classList.toggle('wide', !!shown);
    go.style.display = sel.style.display = $('.fmtlabel').style.display = shown ? 'none' : '';
    // A protected video (it usually needs your sign-in): no Favourite, Like or Private for it.
    $('.saverow').style.display = p === 'drm' || (v && v.mediaKeys) ? 'none' : '';
    $('.inchrome').style.display = !shown && window.__xrvpWantChrome ? '' : 'none'; // WantChrome: the site kept stopping the video (page/recover.js)
    const ready = !!v && v.readyState >= 2;
    go.classList.toggle('ready', ready && !active && $('.countdown').style.display === 'none');
    if (active) bar.status(3, 'In VR', 'ok');
    else if (shown) bar.status(2, PROBLEMS[shown].chip, 'warn');
    else if (p)
      bar.status(1, 'Waiting for you…', 'busy'); // you chose to sort it out on the page
    else if (!v && !embed && document.readyState !== 'complete') bar.status(0, 'Loading page…', 'busy');
    else if (!ready && !embed) bar.status(1, 'Finding video…', 'busy');
    else bar.status(3, ready ? 'Video ready' : 'Video in a frame', 'ok');
  }

  // Your own choice wins; a video you just pressed play on replaces an automatic pick.
  function chooseVideo() {
    videos = listVideos();
    if (chosen && !videos.includes(chosen)) {
      chosen = null;
      chosenByUser = false;
    }
    const justPlayed =
      userPlayed && userPlayed !== chosen && Date.now() - userPlayedAt < 3000 && videos.includes(userPlayed);
    if (chosenByUser && !justPlayed) return;
    const auto = pickVideo(videos);
    if (auto !== chosen) chosenByUser = false;
    chosen = auto;
  }

  function listChoices(v) {
    vsel.style.display = $('.vidlabel').style.display = videos.length > 1 ? '' : 'none';
    if (vsel === root.activeElement) return; // you're choosing from it now
    vsel.innerHTML = html(videos.map((x, i) => `<option value="${i}">${describe(x, i)}</option>`).join(''));
    if (v) vsel.value = String(videos.indexOf(v));
  }

  // A site whose player Framecast takes over (page/videos.js): start its player so its video can be
  // caught, or open its YouTube player on YouTube. Once per page. True: another page is opening.
  function useSitePlayer() {
    const site = takeOver();
    if (!site || tookOver === location.href) return false;
    const play = site.play && document.querySelector(site.play),
      yt = site.embedded && embed && youTubeWatch(embed);
    if (!play && !yt) return false;
    tookOver = location.href;
    vlog('taking over the site’s player:', play ? 'pressing its play' : 'opening its YouTube video');
    if (play) play.click();
    if (yt) location.href = yt;
    return !!yt;
  }

  function castLabel(v) {
    if (active) return 'In VR…';
    if (preparing) return 'Loading the video…';
    if (v) return '▶ Cast in VR';
    if (!embed && document.readyState !== 'complete') return 'Loading the page…';
    return embed ? '▶ Open the embedded video' : 'Pick a video to cast in VR';
  }

  // Sent from the Chrome extension with a time: jump there once the video can seek.
  function resumeWhereYouWere(v) {
    const to = window.__xrvpResumeAt;
    if (!to || !v || v.readyState < 1) return;
    const { duration, seekable } = v,
      end = isFinite(duration) ? duration : seekable.length ? seekable.end(seekable.length - 1) : 0;
    if (!(end > to)) return;
    v.currentTime = to;
    vlog('resumed at', to.toFixed(1));
    window.__xrvpResumeAt = 0;
  }

  // What only your own Chrome can sort out (page/needs.js), once it has lasted 5 seconds: sign-in and age pages
  // settle first. A protected video or a robot check never passes in Framecast's window, so those show at once.
  function lastingNeed(need) {
    if (!need) {
      window.__xrvpNeedSince = 0;
      return null;
    }
    const atOnce = need === 'drm' || need === 'robot';
    window.__xrvpNeedSince ||= Date.now() - (atOnce ? 5000 : 0);
    if (!window.__xrvpNeedLogged) {
      window.__xrvpNeedLogged = true;
      vlog('needs your own Chrome (' + need + '):', location.hostname);
    }
    return atOnce || Date.now() - window.__xrvpNeedSince > 5000 ? need : null;
  }

  // Tells the app about it, once per page.
  function tellAppOfNeed(need) {
    if (!need || !window.__xrvpApp) return;
    if (need === 'robot') {
      // The app remembers the site (next time you send it from your Chrome, it plays the video file straight
      // away), and plays the file now if this page came with one. Else the step shows, and waits for you to
      // press Open in Computer Browser (page/steps.js).
      if (window.__xrvpFileAsked) return;
      window.__xrvpFileAsked = true;
      window.__xrvpApp('robotfile', location.href).catch(() => {});
    } else if (fromChrome && !window.__xrvpNeedSent) {
      // Sent from your own Chrome (the extension): the page goes back there for you to do it.
      window.__xrvpNeedSent = true;
      window.__xrvpApp('backtochrome', { url: location.href, why: need }).catch(() => {});
    }
  }

  // Still broken after a reload: some sites stop playing in a browser a program runs (YouTube did).
  // The app goes to App home and opens the page in your Computer Browser, and the extension remembers
  // the site, so from then on its button casts it from there (Cast here).
  function moveToYourChrome() {
    if (!window.__xrvpApp || window.__xrvpCastHere || window.__xrvpStopsSent) return;
    window.__xrvpStopsSent = true;
    vlog('the site keeps stopping its video here: opening it in the Computer Browser');
    window.__xrvpApp('backtomine', { url: location.href, why: 'stops' }).catch(() => {});
  }

  // No video at all a while after the page loaded, and nothing else to use (a player in a frame,
  // the site's own VR button).
  function noVideoHere(v) {
    if (location.href !== loadedUrl) {
      loadedUrl = location.href;
      loadedAt = Date.now();
    }
    if (active || v || embed || document.readyState !== 'complete') return false;
    return Date.now() - loadedAt > NO_VIDEO_MS && !findSiteVRButton();
  }

  // The site's own VR button: outlined for a moment, once per page.
  function pointOutSiteVR() {
    const button = active ? null : findSiteVRButton();
    if (button && button !== lastVrBtn) {
      const old = button.style.outline;
      button.style.outline = '3px solid #ffb74d';
      setTimeout(() => {
        button.style.outline = old;
      }, 6000);
      vlog('site VR button found'); // (not its label: that can name the video)
    }
    lastVrBtn = button || null;
    return button;
  }

  // The panel's hint, unless it is saying something more important.
  function showHint(v, siteVR) {
    go.title = v && v.videoWidth ? `Video found: ${v.videoWidth}×${v.videoHeight}` : '';
    if (active || msg.dataset.err || armed || asking || waiting) return;
    if (siteVR)
      return say(
        "⚠ This player has its own VR button (outlined in orange). Click it before playing: it starts the site's own VR mode in SteamVR. " +
          "If that doesn't work, use ▶ Cast in VR instead, but not both at once.",
      );
    if (!v || !v.videoHeight || v.videoHeight >= 720) return say('');
    const size = `${v.videoWidth}×${v.videoHeight}`;
    say(
      videos.length > 1
        ? `The selected video is only ${size}. Press play on the main video, or pick it in the first list.`
        : `Only a small ${size} video is on this page (probably a preview or ad). Start the main video first.`,
    );
  }

  function keepFormatRight(v) {
    if (v && playingNow(v) !== lastPlaying) {
      lastPlaying = playingNow(v);
      userPicked = settled = false;
      // In VR the ad ended, or the next video began: that one has its own format.
      if (active && active.video === v) switchFormat(v);
    }
    sampleLooks(v);
    if (!v || userPicked) return;
    if (!active) sel.value = guessMode(v);
    // VR started before the picture could be checked: switch to the right format once, as soon as it's clear.
    else if (active.auto && !settled && active.video === v && pictureLayout(v).sure) {
      settled = true;
      switchFormat(v);
    }
  }
  function switchFormat(v) {
    const format = guessMode(v);
    if (format === active.modeId()) return;
    vlog('format corrected to', format);
    active.setMode(format);
    sel.value = format;
  }

  function showCastButton(v) {
    go.disabled = !(v || embed) || !!active || preparing;
    go.textContent = castLabel(v);
    go.classList.toggle('loading', go.textContent.startsWith('Loading'));
  }
  const setPreparing = on => {
    preparing = on;
    showCastButton(chosen);
  };

  // Once a second: what is on the page now, and what the panel says about it.
  function refresh() {
    chooseVideo();
    const v = chosen;
    listChoices(v);
    // A player embedded from another site (a YouTube player in a blog, say): with browser security
    // on, the app can't reach inside it, but it can open that player on its own page.
    embed = v || active ? null : findEmbeddedPlayer();
    if (!v && !active && useSitePlayer()) return;
    showCastButton(v);
    resumeWhereYouWere(v);

    const need = active ? null : pageNeeds(v),
      lasting = lastingNeed(need);
    tellAppOfNeed(lasting);
    // The site's player broke (YouTube: "Something went wrong"): reload once by ourselves first.
    const broken = !active && !!siteError();
    if (broken && steps.reloadOnce()) return;
    if (broken) moveToYourChrome();
    const novideo = noVideoHere(v);
    showState(broken ? 'broken' : lasting || (novideo ? 'novideo' : null), v);
    if (need && need !== 'drm') return;

    takeThumb(v);
    showHint(v, pointOutSiteVR());
    keepFormatRight(v);
  }
  setInterval(refresh, 1000);
  addEventListener('load', refresh, { once: true }); // no more "Loading the page"

  // Is SteamVR on, and the headset connected (app/actions.js vrstatus)? Asked every 5 s while the panel
  // shows. Hidden when the app can't answer (it isn't open).
  const VR_STATES = {
    'on.on': ['ok', 'Headset connected'],
    'on.off': ['warn', 'SteamVR is on · headset not connected'],
    'on.': ['ok', 'SteamVR is on'], // a headset SteamVR's log says nothing about (wired)
    'off.': ['', 'SteamVR is off · Cast in VR starts it'],
    'missing.': ['warn', 'SteamVR isn’t installed'],
  };
  async function showVRState() {
    if (
      !window.__xrvpApp ||
      document.hidden ||
      active ||
      host.style.display === 'none' ||
      full.style.display === 'none'
    )
      return;
    const s = await window.__xrvpApp('vrstatus').catch(() => null);
    const [cls, words] = (s && VR_STATES[s.steamvr + '.' + (s.headset || '')]) || [];
    const el = $('.vrstate');
    el.style.display = words ? '' : 'none';
    el.className = 'vrstate ' + (cls || '');
    el.querySelector('span').textContent = words || '';
  }
  showVRState();
  setInterval(showVRState, 5000);

  refresh();

  // The words under the button. restart: also offers to restart the browser.
  const sayErr = (words, restart = false) => {
    msg.dataset.err = words ? '1' : '';
    say(words);
    $('.restart').style.display = restart ? '' : 'none';
  };

  function logChoice(v) {
    vlog('chosen video', describe(v, videos.indexOf(v)), 'score', score(v).toFixed(1), 'of', videos.length);
    const { layout, sbs, tb, wrap = {} } = pictureLayout(v),
      alike = n => n && n.toFixed(2);
    vlog('format', sel.value, 'picture', layout, 'sbs', alike(sbs), 'tb', alike(tb), 'wrap', JSON.stringify(wrap));
  }

  // A protected video in your Computer Browser: Framecast's player can't draw it, so the big screen.
  function castToBigScreen(v) {
    countProblem('drm');
    countProblem('drm', 'bigscreen');
    say('Put on your headset: the video is on SteamVR’s desktop view. Esc leaves full screen.');
    watchBigScreen(v).then(r => r === 'missing' && say('SteamVR isn’t installed. Install it from Steam (it’s free).'));
  }

  // VR started, then stopped with an error.
  async function vrStopped(err, v) {
    if (err.wantChrome) window.__xrvpWantChrome = true; // shows Open in my Chrome
    const blocked = err.name === 'SecurityError';
    // Cast here (your Computer Browser) and the site won't let the browser read its video: the
    // Framecast Browser can, so the page opens there at this moment and casts from there.
    if (
      blocked &&
      window.__xrvpCastHere &&
      (await window.__xrvpApp('framecast', { url: location.href, t: v.currentTime || 0 })) === 'ok'
    ) {
      countProblem('blocked');
      countProblem('blocked', 'framecast');
      return sayErr('This site won’t let your browser show its video in VR. Opening it in the Framecast Browser…');
    }
    countProblem(blocked ? 'blocked' : 'other');
    sayErr(
      blocked
        ? 'This site blocks other code from reading its video (or it is DRM-protected), so it cannot be shown in VR.'
        : 'VR stopped: ' + err.message,
    );
  }

  // The Framecast Browser lost its link to SteamVR: the app restarts its own window and reopens this page,
  // at this moment, once in a while. True: it is doing that now.
  async function restartWindow(v) {
    const r = await window.__xrvpApp('restartwindow', { url: location.href, t: v.currentTime || 0 }).catch(() => null);
    countProblem('lostlinkapp');
    if (r !== 'restarting') return false;
    countProblem('lostlinkapp', 'restart');
    sayErr('Framecast’s window lost its link to SteamVR. Restarting it, then back to this video…');
    return true;
  }

  // VR didn't start at all.
  async function vrDidNotStart(e, v) {
    asking = false; // Chrome's question (if any) is over
    vlog('enter VR failed:', e.name, e.message);
    vfail(e); // every failed start is logged (page/vr-session.js)
    const castHere = !!window.__xrvpCastHere,
      { problem, lostLink, words } = whyNoVR(e, castHere, !!localStorage.getItem('xrvpPlainAllowed')),
      ownWindow = lostLink && !castHere && !!window.__xrvpApp; // one the app can restart
    if (ownWindow && (await restartWindow(v))) return;
    // SteamVR off or missing, or the headset off: already counted by the app (app/actions.js, startsteamvr).
    if (!e.counted && !ownWindow) countProblem(problem);
    sayErr(words, lostLink && castHere);
    const click = castHere && wordsForNextClick(e);
    if (click) armClick(false, click);
  }

  go.addEventListener('click', async () => {
    // Still waiting for the headset: VR can't start, and a try would end the wait. Its words stay on the panel.
    if (waiting && !(await navigator.xr.isSessionSupported('immersive-vr').catch(() => false)))
      return vlog('Cast in VR pressed before the headset is ready: still waiting');
    waitRun++;
    waiting = false; // pressed: this try says how it went, not the wait for the headset
    if (armed) {
      removeEventListener('click', armed, true);
      armed = null;
    } // pressed: no click waits to cast again later
    const v = chosen;
    if (!v && embed) {
      vlog('opening embedded player from', new URL(embed).hostname);
      location.href = youTubeWatch(embed) || embed;
    }
    if (!v) return;
    if (v.mediaKeys && window.__xrvpCastHere) return castToBigScreen(v);
    logChoice(v);
    sayErr('');
    go.disabled = true;
    go.textContent = 'Starting VR…';
    try {
      const err = await enterVR(v, sel.value, words => {
        asking = !!words;
        say(words);
      });
      if (err) await vrStopped(err, v);
    } catch (e) {
      await vrDidNotStart(e, v);
    }
    refresh();
  });

  // When a video is sent from the extension, the app asks: is the main video ready? then: start VR.
  const autoSince = Date.now();
  // Why VR can't start by itself yet ('' = it can). Each new reason is logged once, so launcher.log
  // shows what a page waited for (an ad, a small picture, a site error...).
  let lastWhy = null;
  const autoWhy = () => {
    const v = chosen,
      err = siteError();
    if (err) return 'the site shows an error: ' + err;
    if (!v) return 'no main video yet';
    if (active) return 'already in VR';
    if (go.disabled) return 'Cast in VR is unavailable';
    if (v.readyState < 2) return 'the video is loading';
    if (v.videoHeight < 480) return `the picture is small (${v.videoHeight}p)`;
    if (v.mediaKeys) return 'the video is protected (DRM)'; // it goes back to Chrome instead
    if (findSiteVRButton()) return 'the site has its own VR button'; // let the user choose
    if (isFinite(v.duration) && v.duration < 90) return 'a short video (probably an ad)';
    if (!pictureLayout(v).sure && Date.now() - autoSince <= 8000) return 'working out the format';
    return '';
  };
  // Many sites load their video only once you press play. While VR waits to start by itself, the
  // page presses it for you, once each: after 3 s the video itself, after 5 s the site's play button
  // (when there's no video yet). VR then starts once the video has loaded.
  const nudged = { video: false, button: false };
  const PLAY_BUTTONS =
    'button[aria-label*="play" i], [role="button"][aria-label*="play" i], .vjs-big-play-button, .jw-display-icon-display, .plyr__control--overlaid, .ytp-large-play-button, [class*="play-button" i], [class*="playButton" i], [class*="big-play" i]';
  const nudgePlay = why => {
    const waited = Date.now() - autoSince;
    if (why === 'the video is loading' && !nudged.video && waited > 3000 && chosen && chosen.paused) {
      nudged.video = true;
      vlog('pressing play on the video so it loads');
      chosen.play().catch(e => vlog('play refused:', e.message));
    }
    if (why === 'no main video yet' && !nudged.button && waited > 5000) {
      const b = [...document.querySelectorAll(PLAY_BUTTONS)].find(x => x.offsetParent && !host.contains(x));
      if (b) {
        nudged.button = true;
        vlog('pressing the site’s play button so the video loads');
        b.click();
      }
    }
  };
  window.__xrvp.autoReady = () => {
    const why = autoWhy();
    nudgePlay(why);
    if (why !== lastWhy) {
      lastWhy = why;
      if (why) vlog('auto VR waiting:', why);
    }
    return !why;
  };
  window.__xrvp.autoGo = () => {
    if (window.__xrvp.autoReady()) {
      vlog('starting VR automatically');
      go.click();
      return true;
    }
    return false;
  };
  // One click to VR (Cast here): Chrome starts VR only within a few seconds of a click on the page
  // (the toolbar button counts too, when all is ready: show, below), so your next click on a video does it all: picks that video,
  // plays it and casts it, in the format the panel worked out. anywhere: any click on the page counts
  // (after Go straight to VR's countdown). A click elsewhere stays yours (links, menus).
  const onVideoAt = (x, y) =>
    videos.find(v => {
      const r = v.getBoundingClientRect();
      return r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
  function armClick(anywhere, words) {
    if (armed) removeEventListener('click', armed, true);
    msg.dataset.err = '';
    say(words || (anywhere ? 'Click anywhere on the page to start VR' : 'Ready! Click the video to watch it in VR'));
    armed = e => {
      if (e.composedPath().includes(host) || active) return; // the panel's own buttons do their own thing
      const v = onVideoAt(e.clientX, e.clientY);
      if (!anywhere && !v) return;
      e.preventDefault();
      e.stopPropagation(); // the site's player doesn't get it too (it would pause)
      if (v && v !== chosen) {
        chosen = v;
        chosenByUser = true;
      }
      say('');
      if (chosen && chosen.paused) chosen.play().catch(() => {});
      go.click();
    };
    addEventListener('click', armed, true);
  }
  // Before the panel asks for your click: wait until Chrome sees the headset, saying what it waits for.
  // SteamVR can take a minute to start, and a click before it's ready fails after 4 s (enterVR).
  // Answers true when it's time to click, false if you pressed Cast in VR meanwhile. True too when the
  // app doesn't answer or after 5 minutes: the click then says what's wrong.
  const HEADSET_WAIT_MS = 5 * 60000;
  const RECONNECT_MS = 4000; // connected this long, not seen: Chrome opened before SteamVR; the app reconnects it (once)
  const LINK_WAIT_MS = 15000; // headset connected this long, still not seen by Chrome: its link to SteamVR is broken
  let waitRun = 0;
  async function headsetReady() {
    const run = ++waitRun,
      began = Date.now();
    let connectedAt = 0,
      said = '',
      reconnected = false;
    const done = ok => {
      if (run !== waitRun) return false;
      waiting = false;
      if (said) {
        say('');
        $('.restart').style.display = 'none';
      }
      return ok;
    };
    while (run === waitRun && Date.now() - began < HEADSET_WAIT_MS) {
      if (!navigator.xr || (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false)))
        return done(true);
      const s = window.__xrvpApp && (await window.__xrvpApp('vrstatus').catch(() => null));
      if (!s) return done(true);
      if (run !== waitRun) return false;
      connectedAt = s.headset === 'on' ? connectedAt || Date.now() : 0;
      if (connectedAt && !reconnected && window.__xrvpCastHere && Date.now() - connectedAt >= RECONNECT_MS) {
        reconnected = true;
        said = 'Connecting your browser to VR…';
        waiting = true;
        msg.dataset.err = '';
        say(said);
        vlog('before your click:', said);
        if ((await window.__xrvpApp('reconnectvr').catch(() => null)) === 'ok') connectedAt = Date.now(); // give it time again
        await new Promise(r => setTimeout(r, 1000));
        continue;
      }
      const lostLink = connectedAt && Date.now() - connectedAt >= LINK_WAIT_MS;
      const words =
        s.steamvr === 'missing'
          ? 'SteamVR isn’t installed. Install it from Steam (it’s free).'
          : s.steam === 'off' && s.headset !== 'on'
            ? 'Steam is closed, and your headset connects through it. Starting Steam…'
            : s.steam === 'signin' && s.headset !== 'on'
              ? 'Waiting for Steam. If it asks, sign in on your PC. This says when to click.'
              : s.steamvr === 'off'
                ? 'Starting SteamVR… Put on your headset. This says when to click.'
                : lostLink
                  ? 'Your headset is connected, but your browser can’t see it. Restart your browser (keep SteamVR running). Your tabs open again.'
                  : s.headset === 'on'
                    ? reconnected
                      ? 'Connecting your browser to VR…'
                      : 'Headset connected. Getting VR ready…'
                    : 'SteamVR is on. Turn on your headset and put it on (it may be asleep). This says when to click.';
      if (words !== said) {
        said = words;
        waiting = true;
        msg.dataset.err = '';
        say(words);
        vlog('before your click:', words);
      }
      $('.restart').style.display = lostLink && window.__xrvpCastHere ? '' : 'none';
      await new Promise(r => setTimeout(r, 1000));
    }
    return done(true);
  }
  // A video you picked in Framecast and that opened here (app/youtube.js): the app presses Cast in VR for you,
  // through Windows, as Chrome wants a click on this page. The app knows whether you did pick one, and does it
  // once. The button gets a random id first, so nothing else on the page can be pressed. false: click it yourself.
  async function castPicked() {
    if (!window.__xrvpCastHere || !chosen || chosen.mediaKeys) return false;
    const id = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
    go.id = 'xrvp-cast-' + id;
    const r = await window.__xrvpApp('presscast', go.id).catch(() => null);
    go.removeAttribute('id');
    if (r === 'pressed') vlog('picked in Framecast: starting VR by itself');
    return r === 'pressed';
  }
  // Cast here (your Computer Browser): the panel shows only once you press the Framecast button (the
  // extension calls show(), or leaves a note for after the page reloads). SteamVR starts now if it's
  // off, so it's ready by your click; then one click on the video casts. With Go straight to VR on,
  // a countdown first, then any click.
  window.__xrvp.show = async () => {
    window.__xrvp.loading(true);
    try {
      await askForClick();
    } finally {
      setPreparing(false);
    }
  };
  // The panel, saying that the video is loading (Framecast Go: from the moment the page starts loading one).
  window.__xrvp.loading = on => {
    host.style.display = on ? '' : 'none';
    if (on) openPanel();
    setPreparing(on);
  };
  // A playing video that has no picture yet: a press now would only show you a black screen in VR.
  const LOADING_MOST_MS = 10000;
  async function videoLoaded() {
    const began = Date.now(),
      loading = () => chosen && !chosen.paused && chosen.readyState < 2;
    while (loading() && Date.now() - began < LOADING_MOST_MS) await new Promise(r => setTimeout(r, 200));
  }
  async function askForClick() {
    // Your Chrome was open across a SteamVR restart, after using VR: its link to SteamVR is broken (only
    // a restart mends it), so restart it now rather than after a failed try. You're asked first (relay.js);
    // the panel shows again on this page once your tabs are back (xrvpShowFor, below).
    // Chrome sees the headset now: nothing to mend or wait for, so your press can start VR itself (below).
    const sees = !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false));
    if (window.__xrvpCastHere && !sees && (await window.__xrvpApp('stalechrome').catch(() => false))) {
      countProblem('stalelink');
      sessionStorage.setItem('xrvpShowFor', location.href);
      say(
        'Your browser was open when SteamVR last closed, so it needs a restart to reach SteamVR. Your tabs open again.',
      );
      if ((await window.__xrvpApp('restartbrowser', 'stalelink').catch(() => null)) === 'ok') return; // the app counts the restart
      sessionStorage.removeItem('xrvpShowFor'); // you said no (or it failed): carry on; Restart my browser shows if VR fails
      say('');
    }
    if (window.__xrvpApp) window.__xrvpApp('startsteamvr', 'early').catch(() => {});
    await prefsLoaded;
    for (let i = 0; i < 40 && !chosen; i++) await new Promise(r => setTimeout(r, 250)); // the video, up to 10 s
    if (active) return;
    if (!chosen) return vlog('no video found on this page'); // the panel's steps say what to do (page/steps.js)
    // One click: the press on the Framecast button counts as a click on this page for about 5 s (the extension
    // calls this straight from it), so VR starts now. Not after a reload, or a wait: Chrome then wants a new click.
    if (sees && navigator.userActivation && navigator.userActivation.isActive) {
      vlog('Framecast button: starting VR from your press');
      setPreparing(false);
      if (chosen.paused && !chosen.mediaKeys) chosen.play().catch(() => {});
      return go.click();
    }
    if (sees) await videoLoaded();
    setPreparing(false); // from here on the words under the button say what it waits for
    // A protected video goes to the big screen instead, which needs no VR from Chrome.
    if (!chosen.mediaKeys && (!(await headsetReady()) || active)) return;
    if (await castPicked()) return;
    if (prefs.straight) {
      vlog('Framecast button: casting after the countdown');
      if (!(await window.__xrvp.castSoon()) || active) return;
      if (navigator.userActivation && navigator.userActivation.isActive) return go.click();
    }
    vlog(
      'a click is needed:',
      sees
        ? 'Chrome no longer counts the press (a page that just loaded, or a slow one)'
        : 'VR was not ready at the press',
    );
    armClick(prefs.straight);
  }
  if (castHere) {
    const pressed = sessionStorage.getItem('xrvpShowFor') === location.href; // pressed, then the page reloaded
    sessionStorage.removeItem('xrvpShowFor');
    if (window.__xrvpShown || pressed) window.__xrvp.show();
    else host.style.display = 'none';
  }

  // A site that labels itself adult (the RTA label, or a rating of adult/mature) is reported to the
  // app, which marks it 18+ so it stays hidden unless adult sites are on (app/library.js).
  const reportAdult = () => {
    const m = document.querySelector('meta[name="rating" i]');
    if (m && /RTA-5042-1996-1400-1577-RTA|^(adult|mature)$/i.test((m.content || '').trim()) && window.__xrvpApp)
      window.__xrvpApp('detected', { name: location.hostname.replace(/^www\./, ''), url: location.href });
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', reportAdult) : reportAdult();
  // YouTube's player says which videos have an age limit: those can't be liked. Once for each video.
  let ageChecked = '';
  setInterval(() => {
    const { microformat, videoDetails } = youTubeResponse() || {},
      id = videoDetails?.videoId;
    if (!id || id === ageChecked || !window.__xrvpApp) return;
    ageChecked = id;
    if (microformat?.playerMicroformatRenderer?.isFamilySafe === false)
      window.__xrvpApp('detected', { name: 'YouTube', url: 'https://www.youtube.com/watch?v=' + id, video: true });
  }, 1000);

  const addHost = () => (document.body || document.documentElement).appendChild(host);
  document.body ? addHost() : document.addEventListener('DOMContentLoaded', addHost);
}
