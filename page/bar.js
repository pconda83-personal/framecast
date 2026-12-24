// page/bar.js: the browser bar across the top of every page in the Framecast Browser (design/prototype:
// the browser bar). The app window has no toolbar of its own, so this one gives Back, Forward, Reload,
// the address, App home, and how far the page has got: Loading page → Finding video → Ready.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// How long the bar stays after the video is ready, before it slides away (it comes back when the
// mouse touches the top of the window), so it never covers the site's own menu for long.
const BAR_STAYS_MS = 2500;
const BAR_HEIGHT = 44;

// Adds the bar and answers an object the panel uses to say how the page is doing.
function buildBar() {
  const host = document.createElement('div');
  host.style.cssText = `all:initial;position:fixed;top:0;left:0;right:0;height:${BAR_HEIGHT + 3}px;z-index:2147483647;transition:transform .25s`;
  host.setAttribute('data-xrvp-bar', '');
  const root = host.attachShadow({ mode: 'open' });
  const icon = d =>
    `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  root.innerHTML = html(`<style>
        .bar { height: ${BAR_HEIGHT}px; display: flex; align-items: center; gap: 6px; padding: 0 10px; box-sizing: border-box;
               background: #17191F; color: #F5F6F8; font: 13px/1 "Framecast Inter", "Segoe UI", system-ui, sans-serif; }
        button { font: inherit; color: inherit; border: 0; background: none; cursor: pointer; margin: 0; }
        .fb { width: 32px; height: 32px; border-radius: 8px; display: flex; align-items: center; justify-content: center; }
        .fb:hover { background: rgba(255,255,255,.1); } .fb:disabled { opacity: .35; cursor: default; background: none; }
        .mark { display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px 0 6px; border-radius: 8px; font-weight: 700;
                background: rgba(62,123,250,.18); }
        .mark:hover { background: rgba(62,123,250,.3); }
        .url { flex: 1; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: 999px; background: rgba(255,255,255,.08); }
        .url input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; }
        .chip { height: 26px; padding: 0 10px; border-radius: 999px; display: flex; align-items: center; gap: 6px; white-space: nowrap;
                font-size: 12px; font-weight: 600; background: rgba(255,255,255,.08); color: rgba(245,246,248,.8); }
        .chip.ok { background: rgba(34,197,94,.18); color: #86EFAC; } .chip.warn { background: rgba(245,158,11,.2); color: #FCD34D; }
        .spin { width: 10px; height: 10px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: s 1s linear infinite; }
        @keyframes s { to { transform: rotate(360deg); } }
        .prog { display: flex; gap: 3px; height: 3px; transition: opacity .4s; }
        .prog i { flex: 1; background: rgba(255,255,255,.12); } .prog i.on { background: #3E7BFA; }
        .prog i.now { background: linear-gradient(90deg, #3E7BFA, rgba(62,123,250,.2)); }
        .prog.bad i.on, .prog.bad i.now { background: #F59E0B; }
        /* The two browsers, explained once (and again from the Framecast mark) */
        .tip { position: absolute; top: ${BAR_HEIGHT + 10}px; left: 10px; width: 420px; padding: 16px; border-radius: 16px; display: none; flex-direction: column; gap: 12px;
               background: rgba(18,20,26,.96); border: 1px solid rgba(255,255,255,.14); box-shadow: 0 24px 60px rgba(0,0,0,.45);
               color: #F5F6F8; font: 13px/1.4 "Framecast Inter", "Segoe UI", system-ui, sans-serif; }
        .tip.on { display: flex; }
        .two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .two > div { padding: 10px; border-radius: 12px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1); }
        .two b { display: block; margin-bottom: 4px; } .no { color: #FCD34D; } .dim { color: rgba(245,246,248,.7); font-size: 12.5px; }
        .gotit { align-self: flex-end; height: 34px; padding: 0 16px; border-radius: 10px; background: #3E7BFA; font-weight: 600; }
      </style>
      <div class="bar">
        <button class="mark" title="You’re in the Framecast Browser. Click for the difference from your Computer Browser">
          <svg width="22" viewBox="150 150 1445 810"><defs><linearGradient id="g" x1="170" x2="1580" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#22d3ee"/><stop offset=".5" stop-color="#6366f1"/><stop offset="1" stop-color="#d946ef"/></linearGradient></defs>
            <path d="${LOGO_PATHS.lines}" fill="none" stroke="url(#g)" stroke-width="80"/><path d="${LOGO_PATHS.shapes}" fill="url(#g)"/></svg>Framecast</button>
        <button class="fb back" title="Back">${icon('M19 12H5M11 6l-6 6 6 6')}</button>
        <button class="fb fwd" title="Forward">${icon('M5 12h14M13 6l6 6-6 6')}</button>
        <button class="fb reload" title="Reload this page here, in the Framecast Browser">${icon('M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7')}</button>
        <label class="url">${icon('M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3')}<input spellcheck="false" aria-label="Address"></label>
        <span class="chip"></span>
        <button class="fb home" title="App home">${icon('M3 11l9-7 9 7M5 10v10h14V10')}</button>
      </div>
      <div class="prog"><i></i><i></i><i></i></div>
      <div class="tip" role="dialog">
        <b style="font-size:15px">You’re in the Framecast Browser</b>
        <div class="two">
          <div><b>Framecast Browser</b>✓ Casts to your headset<div class="no">✗ Not signed in to your sites</div></div>
          <div><b>Computer Browser</b>✓ Signed in to your sites<div>✓ Has the Framecast button to cast from</div></div>
        </div>
        <div class="dim">If a site wants you to sign in, open the video in your Computer Browser and press the Framecast button there.</div>
        <button class="gotit">Got it</button>
      </div>`);
  const $ = s => root.querySelector(s);
  const input = $('input'),
    chipEl = $('.chip'),
    prog = $('.prog');
  input.value = location.href;
  $('.back').addEventListener('click', () =>
    history.length > 1 ? history.back() : window.__xrvpApp && window.__xrvpApp('home'),
  );
  $('.fwd').addEventListener('click', () => history.forward());
  $('.reload').addEventListener('click', () => {
    vlog('bar: reload');
    location.reload();
  });
  $('.home').addEventListener('click', () => window.__xrvpApp && window.__xrvpApp('home'));
  // A typed address opens here; only web addresses (a word without a dot is not one).
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const t = input.value.trim(),
      url = /^https?:\/\//i.test(t) ? t : /^[^\s/]+\.[^\s]+$/.test(t) ? 'https://' + t : '';
    if (url) location.href = url;
    else input.select();
  });
  input.addEventListener('focus', () => input.select());
  // The tip: shown by itself once (until Got it, kept in the app's settings), and from the mark.
  const tip = $('.tip');
  $('.mark').addEventListener('click', () => {
    tip.classList.toggle('on');
    place();
  });
  $('.gotit').addEventListener('click', () => {
    tip.classList.remove('on');
    place();
    if (window.__xrvpApp) window.__xrvpApp('setsetting', { name: 'browsertip', value: true }).catch(() => {});
  });
  if (window.__xrvpApp)
    window
      .__xrvpApp('settings')
      .then(s => {
        if (s && s.browsertip === false) tip.classList.add('on');
      })
      .catch(() => {});

  // Slides away once the page is fine; comes back while the mouse is at the top of the window.
  let pinned = true,
    hover = false,
    hideTimer = null;
  const place = () => {
    host.style.transform =
      pinned || hover || tip.classList.contains('on') || input === root.activeElement
        ? ''
        : `translateY(-${BAR_HEIGHT + 3}px)`;
  };
  // Mouse at the very top shows it; it stays while the mouse is over it.
  document.addEventListener(
    'mousemove',
    e => {
      hover = e.clientY < (hover ? BAR_HEIGHT + 3 : 12);
      place();
    },
    { passive: true },
  );
  input.addEventListener('blur', place);
  // on: keep the bar shown (loading, a problem); off: let it slide away after a moment.
  const stay = on => {
    clearTimeout(hideTimer);
    pinned = true;
    place();
    if (!on)
      hideTimer = setTimeout(() => {
        pinned = false;
        place();
      }, BAR_STAYS_MS);
  };

  const add = () => (document.body || document.documentElement).appendChild(host);
  document.body ? add() : document.addEventListener('DOMContentLoaded', add);

  let shown = '';
  return {
    // step: 0 loading page, 1 finding video, 2 a problem, 3 ready. kind: 'busy', 'warn' or 'ok'.
    status(step, text, kind) {
      if (shown === step + text) return;
      shown = step + text;
      if (input !== root.activeElement) input.value = location.href;
      $('.fwd').disabled = false; // the browser doesn't say whether there is a page ahead
      chipEl.className = 'chip' + (kind === 'warn' || kind === 'ok' ? ' ' + kind : '');
      chipEl.innerHTML = html((kind === 'busy' ? '<span class="spin"></span>' : '') + text);
      root.querySelectorAll('.prog i').forEach((i, k) => {
        i.className = k < step ? 'on' : k === step ? 'now' : '';
      });
      prog.classList.toggle('bad', kind === 'warn');
      prog.style.opacity = step === 3 ? 0 : 1;
      stay(step !== 3);
    },
  };
}
