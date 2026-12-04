// The extension's card (design/prototype: the "toast" in Your Chrome). background.js puts this file
// into the page when you click the extension, so the card floats over the page as see-through glass
// with rounded corners (a Chrome popup can't be see-through). It asks background.js about the page, then:
//   - a video: shows the format it will open as and casts it after 4 seconds ("Cast in 4…"), unless you
//     change something first. The wrench opens it in the app instead, to adjust before VR.
//   - something to do here first (a robot check, sign-in, age check, or a protected video): says what.
//   - no video: opens the page in the app, which can often find it. Not a web page: opens App home.
// Click the button again, press Esc or click away to close it.
(() => {
  const old = document.querySelector('[data-framecast-card]');
  if (old) return old.remove();   // a second click closes the card

  const COUNTDOWN_MS = 4000;
  // The player's formats (ids from page/formats.js): short name, long name, and why it was picked
  // from the title, and from the picture (background.js works it out with look.js, as the app does).
  const FORMATS = {
    auto:      ['Auto', 'Framecast looks at the picture', 'Framecast checks the picture once it plays', ''],
    flat:      ['Flat 2D', 'Flat screen (2D)', 'A normal video on a big screen', 'A normal picture, one view'],
    sbs3d:     ['3D SBS', '3D screen, side by side', 'Found “SBS” in the title', 'The left and right halves match'],
    tb3d:      ['3D TB', '3D screen, top/bottom', 'Found “top/bottom” in the title', 'The top and bottom halves match'],
    '180sbs':  ['180° 3D', '180° 3D, side by side', 'Found “VR180” in the title', 'The left and right halves match, each one square'],
    '180mono': ['180° 2D', '180° 2D', 'Found “180” in the title', 'Found “180” in the title'],
    '360mono': ['360° 2D', '360° 2D', 'Found “360” in the title', 'The picture’s left and right edges join up'],
    '360tb':   ['360° 3D TB', '360° 3D, top/bottom', 'Found “360” and “top/bottom” in the title', 'The top and bottom halves match and wrap around'],
    '360sbs':  ['360° 3D SBS', '360° 3D, side by side', 'Found “360” and “3D” in the title', 'The left and right halves match and wrap around'],
  };

  // Something to do on this page before it can play in VR (background.js findForCard): [title, what to do].
  const NOTICES = {
    robot:  ['This site is checking you’re human', 'So we brought it back to your Chrome. Pass the check, then press the Framecast button again.'],
    signin: ['This site wants you to sign in', 'So we brought it back to your Chrome. Sign in here, then press the Framecast button again.'],
    age:    ['This site wants to confirm your age', 'So we brought it back to your Chrome. Confirm it here, then press the Framecast button again.'],
    drm:    ['This video is protected', 'The site locks its picture, so it can’t play in VR. You can keep watching it here.'],
  };

  // A small picture of a format: the frame (round for 180°/360°, with the number), split for the two eyes.
  function pic(id, w) {
    const deg = (id.match(/^(180|360)/) || [])[1], tb = /tb/.test(id), sbs = /sbs/.test(id);
    return `<svg width="${w}" height="${w * 0.6}" viewBox="0 0 44 26" style="flex:none">
      <rect x="1" y="1" width="42" height="24" rx="${deg ? 12 : 3}" fill="rgba(255,255,255,.12)" stroke="currentColor" stroke-width="1.6"/>
      ${sbs ? '<path d="M22 1v24" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/>' : ''}
      ${tb ? '<path d="M1 13h42" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/>' : ''}
      ${deg ? `<text x="22" y="${tb ? 10 : 17}" text-anchor="middle" font-size="8" font-weight="700" fill="currentColor">${deg}</text>` : ''}</svg>`;
  }

  // Inter, from the extension (manifest: web_accessible_resources). Falls back to Segoe UI.
  new FontFace('Inter', `url(${chrome.runtime.getURL('fonts/InterVariable.woff2')})`, { weight: '100 900' })
    .load().then(f => document.fonts.add(f)).catch(() => {});

  // The card lives in a shadow root, so the page's styles can't change it (and ours can't leak out).
  const host = document.createElement('div');
  host.setAttribute('data-framecast-card', '');
  host.style.cssText = 'all:initial;position:fixed;top:12px;right:14px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    /* The prototype's dark glass: the page shows through, blurred */
    .card { position: relative; box-sizing: border-box; width: 320px; padding: 14px; border-radius: 20px;
            display: flex; flex-direction: column; gap: 8px; color: #F5F6F8; text-align: left;
            font: 14px/1.4 Inter, "Segoe UI", system-ui, sans-serif;
            background: rgba(22,24,32,.74); -webkit-backdrop-filter: blur(24px) saturate(170%); backdrop-filter: blur(24px) saturate(170%);
            border: 1px solid rgba(255,255,255,.16); box-shadow: inset 0 1px 0 rgba(255,255,255,.22), 0 18px 48px rgba(0,0,0,.35);
            animation: in .18s ease-out; }
    @keyframes in { from { opacity: 0; transform: translateY(-6px); } }
    .muted { color: rgba(245,246,248,.62); font-size: 13px; }
    button { font: inherit; color: #fff; cursor: pointer; border: 0; margin: 0; }
    /* App home, top right; the first line of text keeps clear of it */
    #home { position: absolute; top: 10px; right: 10px; width: 32px; height: 32px; border-radius: 10px; background: rgba(255,255,255,.1);
            display: flex; align-items: center; justify-content: center; padding: 0; }
    #home:hover { background: rgba(255,255,255,.2); }
    .card > #home + * { margin-right: 38px; }
    svg.i { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .fmtrow { display: flex; align-items: center; gap: 12px; }
    .why { font-size: 12px; border-radius: 10px; padding: 7px 9px; background: rgba(255,255,255,.08); }
    .bar { height: 4px; border-radius: 999px; background: rgba(255,255,255,.15); overflow: hidden; }
    .bar div { height: 4px; width: 100%; background: #2563EB; transition: width ${COUNTDOWN_MS}ms linear; }
    .row { display: flex; gap: 8px; }
    .pill, .btn { flex: 1; height: 36px; border-radius: 999px; font-size: 14px; font-weight: 600; }
    .pill { background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.22); }
    .btn { background: #2563EB; box-shadow: inset 0 1px 0 rgba(255,255,255,.35); }
    .pill:hover { background: rgba(255,255,255,.2); } .btn:hover { background: #3B76F0; }
    .btn { display: flex; align-items: center; justify-content: center; gap: 8px; }
    .btn .logo { width: 32px; height: 18px; flex: none; }
    .sq { flex: none; width: 36px; padding: 0; display: flex; align-items: center; justify-content: center; }
    /* Change format: every format with its picture */
    #picks { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    #picks button { height: 40px; border-radius: 12px; border: 1px solid rgba(255,255,255,.15); background: rgba(255,255,255,.06);
                    display: flex; align-items: center; gap: 6px; padding: 0 6px; font-size: 12px; font-weight: 600; }
    #picks button.on { border: 2px solid #8AB4FF; background: rgba(255,255,255,.18); }
    /* Sending / opening: a spinner and a line */
    .spin { display: flex; gap: 10px; align-items: center; }
    .spin i { width: 22px; height: 22px; box-sizing: border-box; border-radius: 999px; border: 3px solid rgba(255,255,255,.25);
              border-top-color: #fff; animation: sp .9s linear infinite; flex: none; }
    @keyframes sp { to { transform: rotate(360deg); } }
    .warn { width: 34px; height: 34px; border-radius: 10px; background: rgba(245,158,11,.22); color: #FCD34D; font-weight: 700;
            display: flex; align-items: center; justify-content: center; flex: none; }
    [hidden] { display: none !important; }
  </style>
  <div class="card">
    <button id="home" title="Open the Framecast app" aria-label="Open the Framecast app"><svg class="i" viewBox="0 0 24 24"><path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg></button>
    <div id="busy"><div class="spin"><i></i><b id="busytitle">Looking for a video</b></div><div class="muted" id="busytext" style="margin-top:8px"></div></div>
    <div id="notice" hidden style="display:flex;flex-direction:column;gap:12px">
      <div style="display:flex;gap:10px;margin-right:38px"><div class="warn">!</div><div><b id="noticetitle"></b>
        <div class="muted" id="noticetext" style="margin-top:4px"></div></div></div>
      <button class="btn" id="gotit" style="flex:none">Got it</button>
    </div>
    <div id="found" hidden style="display:flex;flex-direction:column;gap:8px">
      <div class="muted">Opening in your headset as</div>
      <div class="fmtrow"><span id="pic"></span><div><div style="font-size:20px;font-weight:700" id="fmt"></div><div class="muted" id="long" style="font-size:12px"></div></div></div>
      <div class="why" id="why"></div>
      <div class="bar" id="bar"><div id="count"></div></div>
      <div class="row">
        <button class="pill" id="change">Change format</button>
        <button class="pill sq" id="tune" title="Open it in the Framecast app to adjust before VR" aria-label="Adjust in the app">
          <svg class="i" viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/></svg></button>
        <button class="btn" id="send"><!-- the Framecast logo (extension/logo.svg), in white --><svg class="logo" viewBox="150 150 1445 810" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="70" stroke-linecap="round" d="M846 642C930 610 960 690 1010 780C1035 820 1050 824 1080 824H1310Q1474 824 1474 660V370Q1474 201 1310 201H434Q270 201 270 370V660Q270 710 292 742M354 653A205 205 0 0 1 559 858M354 528A330 330 0 0 1 684 858M354 403A455 455 0 0 1 809 858"/><path fill="currentColor" d="M477 843A95 95 0 1 1 287 843A95 95 0 1 1 477 843ZM226 373H270V660H226A58 58 0 0 1 168 602V431A58 58 0 0 1 226 373ZM1474 373H1518A58 58 0 0 1 1576 431V602A58 58 0 0 1 1518 660H1474Z"/></svg><span id="castlabel">Cast</span></button>
      </div>
      <div id="picks" hidden></div>
    </div>
  </div>`;
  const $ = id => root.getElementById(id);
  document.documentElement.appendChild(host);

  let mode = 'auto', auto = true, by = 'title', timer, tick;
  const ask = msg => chrome.runtime.sendMessage(msg);   // background.js answers for this tab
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
    $('pic').innerHTML = pic(mode, 52);
    $('fmt').textContent = FORMATS[mode][0];
    $('long').textContent = FORMATS[mode][1];
    $('why').replaceChildren(Object.assign(document.createElement('b'), { textContent: auto ? 'Auto: ' : 'Your choice: ' }),
      !auto ? 'remembered for this video next time' : by === 'picture' && mode !== 'auto' ? FORMATS[mode][3] : FORMATS[mode][2]);
  }
  // Cast: hands the video to the app, which starts VR straight away. The wrench (tune) opens it in
  // the app instead, to adjust before VR. The card goes once Chrome has passed it on.
  async function send(tune = false, why = '') {
    busy(tune ? 'Opening in Framecast' : 'Casting to your headset', why || `As ${FORMATS[mode][0]} · pausing the video here…`);
    await ask({ type: 'send', mode: mode === 'auto' ? undefined : mode, tune });   // the format shown is the one it opens in
    close(900);
  }
  async function openHome(title, text) {
    busy(title, text);
    await ask({ type: 'home' });
    close(1400);
  }
  function showNotice(why) {
    const [title, text] = NOTICES[why] || NOTICES.robot;
    $('noticetitle').textContent = title; $('noticetext').textContent = text;
    $('busy').hidden = true; $('notice').hidden = false;
  }
  // The countdown stops as soon as you point at the card (you're reading it).
  function stopCountdown() { clearTimeout(timer); clearInterval(tick); $('bar').hidden = true; $('castlabel').textContent = 'Cast'; }
  // The bar empties and the button counts down (Cast in 4, 3, 2, 1), then it casts.
  function startCountdown() {
    let left = COUNTDOWN_MS / 1000;
    const show = () => { $('castlabel').textContent = `Cast in ${left}`; };
    show();
    tick = setInterval(() => { left--; if (left > 0) show(); }, 1000);
    timer = setTimeout(() => { clearInterval(tick); send(); }, COUNTDOWN_MS);
    requestAnimationFrame(() => requestAnimationFrame(() => { $('count').style.width = '0'; }));
  }

  // Change format: every format as a button; picking one shows it (the countdown stays stopped).
  function togglePicks() {
    stopCountdown();
    const box = $('picks');
    box.hidden = !box.hidden;
    $('change').textContent = box.hidden ? 'Change format' : 'Close';
    box.replaceChildren(...Object.keys(FORMATS).map(id => {
      const b = Object.assign(document.createElement('button'), { className: id === mode ? 'on' : '' });
      b.innerHTML = pic(id, 30);
      b.append(FORMATS[id][0]);
      b.addEventListener('click', () => { mode = id; auto = false; showFormat(); togglePicks(); });
      return b;
    }));
  }

  $('home').addEventListener('click', () => openHome('Opening Framecast home'));
  $('send').addEventListener('click', () => send());
  $('tune').addEventListener('click', () => send(true));
  $('change').addEventListener('click', togglePicks);
  $('gotit').addEventListener('click', () => close());
  root.querySelector('.card').addEventListener('mouseenter', stopCountdown);

  (async () => {
    const found = await ask({ type: 'find' });
    if (found && found.notice) return showNotice(found.notice);
    // No video found: the page opens in the app, which can often find it (a player from another site, say).
    if (!found || !found.video) return location.protocol.startsWith('http') ? send(true, 'No video found here, so you can pick one in the app.')
      : openHome('Opening Framecast home');
    mode = FORMATS[found.video.mode] ? found.video.mode : 'auto';
    by = found.video.by;
    showFormat();
    $('busy').hidden = true; $('found').hidden = false;
    startCountdown();
  })();
})();
