// The extension's card (design/prototype: the "toast" in Your Chrome). background.js puts this file
// into the page when you click the extension, so the card floats over the page as see-through glass
// with rounded corners (a Chrome popup can't be see-through). It asks background.js about the page, then:
//   - a video: shows the format it will open as and casts it after 4 seconds ("Cast in 4…"), unless you
//     change something first. Under Change format you can also choose to open videos in the app first,
//     to adjust before VR (remembered for next time).
//   - something to do here first (a robot check, sign-in, age check, or a protected video): says what.
//   - no video: opens the page in the app, which can often find it. Not a web page: opens App home.
// Click the button again, press Esc or click away to close it.
(() => {
  const old = document.querySelector('[data-framecast-card]');
  if (old) return old.remove();   // a second click closes the card

  const COUNTDOWN_MS = 4000;
  // How Cast opens a video (chosen under Change format, remembered in chrome.storage.local 'castWay'):
  //   vr:  straight into VR      app: the website in the Framecast app first, to adjust before VR
  const WAYS = [
    { id: 'vr',  label: 'Cast in VR',        cast: 'Cast',        title: 'Play it in your headset right away' },
    { id: 'app', label: 'Open in app first', cast: 'Open in app', title: 'Open the website in the Framecast app, to adjust before VR' },
  ];
  const WRENCH = '<svg class="i" viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/></svg>';
  // Format names and pictures come from look.js (put in the page just before this file, and shared
  // with the app). Here: 'auto' (no guess), and why each format was picked, from the title or the picture.
  const AUTO = { id: 'auto', short: 'Auto', label: 'Framecast looks at the picture' };
  const ALL = [AUTO, ...FORMATS];
  const formatOf = id => ALL.find(f => f.id === id) || AUTO;
  const WHY = {
    auto:      ['Framecast checks the picture once it plays', ''],
    flat:      ['A normal video on a big screen', 'A normal picture, one view'],
    sbs3d:     ['Found “SBS” in the title', 'The left and right halves match'],
    tb3d:      ['Found “top/bottom” in the title', 'The top and bottom halves match'],
    '180sbs':  ['Found “VR180” in the title', 'The left and right halves match, each one square'],
    '180mono': ['Found “180” in the title', 'Found “180” in the title'],
    '360mono': ['Found “360” in the title', 'The picture’s left and right edges join up'],
    '360tb':   ['Found “360” and “top/bottom” in the title', 'The top and bottom halves match and wrap around'],
    '360sbs':  ['Found “360” and “3D” in the title', 'The left and right halves match and wrap around'],
  };

  // Something to do on this page before it can play in VR (background.js findForCard): [title, what to do, link?].
  const DOWNLOADS = 'https://github.com/pconda83-personal/framecast/releases';
  const NOTICES = {
    robot:  ['This site is checking you’re human', 'So we brought it back to your Chrome. Pass the check, then press the Framecast button again.'],
    signin: ['This site wants you to sign in', 'So we brought it back to your Chrome. Sign in here, then press the Framecast button again.'],
    age:    ['This site wants to confirm your age', 'So we brought it back to your Chrome. Confirm it here, then press the Framecast button again.'],
    drm:    ['This video is protected', 'The site locks its picture, so it can’t play in VR. You can keep watching it here.'],
    broken: ['Framecast didn’t answer', 'It may have just updated. Reload this page, then press the Framecast button again.'],
    appold: ['The Framecast app needs an update', 'This extension is newer than the app on your PC. Get the newest app, then try again.', DOWNLOADS],
    extold: ['The extension needs an update', 'The app on your PC is newer than this extension. Get the newest extension (or press Update on chrome://extensions), then try again.', DOWNLOADS],
  };


  // Inter, from the extension (manifest: web_accessible_resources). Falls back to Segoe UI. Fonts
  // belong to the whole page, so it gets a name of its own: the site's own "Inter" stays as it was.
  new FontFace('Framecast Inter', `url(${chrome.runtime.getURL('fonts/InterVariable.woff2')})`, { weight: '100 900' })
    .load().then(f => document.fonts.add(f)).catch(() => {});

  // The card lives in a shadow root, so the page's styles can't change it (and ours can't leak out).
  const host = document.createElement('div');
  host.setAttribute('data-framecast-card', '');
  host.style.cssText = 'all:initial;position:fixed;top:12px;right:14px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  // The look is card.css (manifest: web_accessible_resources). The card shows once it has loaded,
  // so it never appears unstyled.
  host.style.visibility = 'hidden';
  root.innerHTML = `<link rel="stylesheet" href="${chrome.runtime.getURL('card.css')}">
  <div class="card" role="dialog" aria-label="Framecast">
    <button id="home" title="Open the Framecast app" aria-label="Open the Framecast app"><svg class="i" viewBox="0 0 24 24"><path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg></button>
    <a id="update" target="_blank" rel="noopener" hidden></a>
    <div id="busy" aria-live="polite"><div class="spin"><i></i><b id="busytitle">Looking for a video</b></div><div class="muted" id="busytext"></div></div>
    <div id="notice" hidden role="alert">
      <div class="noticehead"><div class="warn">!</div><div><b id="noticetitle"></b>
        <div class="muted" id="noticetext"></div>
        <a id="noticelink" target="_blank" rel="noopener" hidden>Get the newest version</a></div></div>
      <button class="btn" id="gotit">Got it</button>
    </div>
    <div id="found" hidden>
      <div class="muted">Opening in your headset as</div>
      <div class="fmtrow"><span id="pic"></span><div><div id="fmt"></div><div class="muted" id="long"></div></div></div>
      <div class="why" id="why"></div>
      <div class="bar" id="bar"><div id="count"></div></div>
      <div class="muted tip" id="tip" hidden>Heads up: it casts by itself when the bar runs out. Point at this card to stop it.</div>
      <div class="row">
        <button class="pill" id="change">Change format</button>
        <button class="btn" id="send"><!-- the Framecast logo (extension/logo.svg), in white --><svg class="logo" viewBox="150 150 1445 810" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="70" stroke-linecap="round" d="M846 642C930 610 960 690 1010 780C1035 820 1050 824 1080 824H1310Q1474 824 1474 660V370Q1474 201 1310 201H434Q270 201 270 370V660Q270 710 292 742M354 653A205 205 0 0 1 559 858M354 528A330 330 0 0 1 684 858M354 403A455 455 0 0 1 809 858"/><path fill="currentColor" d="M477 843A95 95 0 1 1 287 843A95 95 0 1 1 477 843ZM226 373H270V660H226A58 58 0 0 1 168 602V431A58 58 0 0 1 226 373ZM1474 373H1518A58 58 0 0 1 1576 431V602A58 58 0 0 1 1518 660H1474Z"/></svg><span id="castlabel">Cast</span></button>
      </div>
      <div id="picks" hidden></div>
    </div>
  </div>`;
  const $ = id => root.getElementById(id);
  const show = () => { host.style.visibility = ''; };
  root.querySelector('link').addEventListener('load', show);
  root.querySelector('link').addEventListener('error', show);   // still usable without its look
  document.documentElement.appendChild(host);

  let mode = 'auto', auto = true, by = 'title', way = 'vr', timer, tick;
  const castLabel = () => WAYS.find(w => w.id === way).cast;
  // background.js answers for this tab. Every message carries this click's reference (logs).
  // If background.js doesn't answer (the extension was updated or reloaded while this page was open,
  // or something hung), the card says so instead of spinning forever. Callers stop on FAILED.
  const ref = window.framecastRef, FAILED = Symbol('no answer'), WAIT_MS = 20000;
  async function ask(msg) {
    try {
      return await Promise.race([chrome.runtime.sendMessage({ ...msg, ref }),
        new Promise((_, no) => setTimeout(() => no(new Error('no answer in ' + WAIT_MS / 1000 + ' s')), WAIT_MS))]);
    } catch (e) {
      console.warn(`[Framecast] #${ref || '----'} the card got no answer to "${msg.type}":`, e.message);
      $('found').hidden = true; showNotice('broken');
      return FAILED;
    }
  }
  const close = (after = 0) => setTimeout(() => {
    host.remove(); clearTimeout(timer); clearInterval(tick);
    removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true);
  }, after);
  // Clicking anywhere else on the page, or Esc, closes the card.
  const away = e => { if (!e.composedPath().includes(host)) close(); };
  const esc = e => { if (e.key === 'Escape') close(); };
  addEventListener('pointerdown', away, true);
  addEventListener('keydown', esc, true);

  // One state at a time: busy (spinner) or found (the format card).
  function busy(title, text = '') {
    clearTimeout(timer); clearInterval(tick);
    $('found').hidden = true; $('busy').hidden = false;
    $('busytitle').textContent = title; $('busytext').textContent = text;
  }
  function showFormat() {
    $('pic').innerHTML = formatPicture(mode, 52);
    $('fmt').textContent = formatOf(mode).short;
    $('long').textContent = formatOf(mode).label;
    $('why').replaceChildren(Object.assign(document.createElement('b'), { textContent: auto ? 'Auto: ' : 'Your choice: ' }),
      !auto ? 'remembered for this video next time' : by === 'picture' && mode !== 'auto' ? WHY[mode][1] : WHY[mode][0]);
  }
  // Cast: hands the video to the app, which starts VR straight away; or, with "Open in app first"
  // (tune), opens the website in the app to adjust before VR. The card goes once Chrome has passed it on.
  async function send(tune = way === 'app', why = '') {
    busy(tune ? 'Opening in Framecast' : 'Casting to your headset', why || `As ${formatOf(mode).short} · pausing the video here…`);
    // The format shown is the one it opens in. picked: you chose it (remembered for next time);
    // otherwise it's our guess, used this once.
    if (await ask({ type: 'send', mode: mode === 'auto' ? undefined : mode, picked: !auto, tune }) === FAILED) return;
    close(900);
  }
  async function openHome(title, text) {
    busy(title, text);
    if (await ask({ type: 'home' }) === FAILED) return;
    close(1400);
  }
  function showNotice(why) {
    const [title, text, link] = NOTICES[why] || NOTICES.robot;
    $('noticetitle').textContent = title; $('noticetext').textContent = text;
    $('noticelink').hidden = !link; if (link) $('noticelink').href = link;
    $('busy').hidden = true; $('notice').hidden = false;
  }
  // The countdown stops as soon as you point at the card (you're reading it).
  function stopCountdown() { clearTimeout(timer); clearInterval(tick); $('bar').hidden = true; $('tip').hidden = true; $('castlabel').textContent = castLabel(); }
  // The bar empties and the button counts down (Cast in 4, 3, 2, 1), then it casts.
  function startCountdown() {
    let left = COUNTDOWN_MS / 1000;
    const show = () => { $('castlabel').textContent = `${castLabel()} in ${left}`; };
    show();
    tick = setInterval(() => { left--; if (left > 0) show(); }, 1000);
    timer = setTimeout(() => { clearInterval(tick); send(); }, COUNTDOWN_MS);
    requestAnimationFrame(() => requestAnimationFrame(() => { $('count').style.width = '0'; }));
  }

  // Change format: every format as a button, then how Cast opens it (Cast in VR / Open in app first).
  // Picking a format shows it and closes the list; picking a way is remembered. The countdown stays stopped.
  function togglePicks() {
    stopCountdown();
    const box = $('picks');
    box.hidden = !box.hidden;
    $('change').textContent = box.hidden ? 'Change format' : 'Close';
    drawPicks();
  }
  function drawPicks() {
    const button = (on, html, text, pick) => {
      const b = Object.assign(document.createElement('button'), { className: on ? 'on' : '' });
      b.innerHTML = html; b.append(text);
      b.addEventListener('click', pick);
      return b;
    };
    $('picks').replaceChildren(
      ...ALL.map(({ id, short }) => button(id === mode, formatPicture(id, 30), short,
        () => { mode = id; auto = false; showFormat(); togglePicks(); })),
      Object.assign(document.createElement('div'), { className: 'sub', textContent: 'When you Cast' }),
      ...WAYS.map(w => Object.assign(button(w.id === way, w.id === 'app' ? WRENCH : '', w.label, () => {
        way = w.id; chrome.storage.local.set({ castWay: way });
        console.info(`[Framecast] #${ref || '----'} Cast choice: ${w.label} (remembered)`);
        $('castlabel').textContent = castLabel();
        drawPicks();   // shows the new choice marked
      }), { id: 'way-' + w.id, title: w.title })));
  }

  $('home').addEventListener('click', () => openHome('Opening Framecast home'));
  $('send').addEventListener('click', () => send());
  $('change').addEventListener('click', togglePicks);
  $('gotit').addEventListener('click', () => close());
  root.querySelector('.card').addEventListener('mouseenter', stopCountdown);

  (async () => {
    const found = await ask({ type: 'find' });
    if (found === FAILED) return;
    // A newer Framecast app is out (the app checks GitHub): say so, whatever else the card shows.
    if (found && found.update) {
      $('update').textContent = `⬆ Framecast ${found.update.version} is out · Get it`;
      $('update').href = found.update.url; $('update').hidden = false;
    }
    if (found && found.notice) return showNotice(found.notice);
    // No video found: the page opens in the app, which can often find it (a player from another site, say).
    if (!found || !found.video) return location.protocol.startsWith('http') ? send(true, 'No video found here, so you can pick one in the app.')
      : openHome('Opening Framecast home');
    // Your last Cast choice, and whether you've seen the countdown before (the tip shows only the first time).
    const saved = await chrome.storage.local.get(['castWay', 'seenCountdown']);
    way = saved.castWay === 'app' ? 'app' : 'vr';
    if (!saved.seenCountdown) { $('tip').hidden = false; chrome.storage.local.set({ seenCountdown: true }); console.info(`[Framecast] #${ref || '----'} first countdown: showing the tip`); }
    mode = formatOf(found.video.mode).id;
    by = found.video.by;
    showFormat();
    $('busy').hidden = true; $('found').hidden = false;
    startCountdown();
  })();
})();
