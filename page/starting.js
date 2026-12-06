// page/starting.js: the "Starting VR…" cover (design/prototype: Starting VR). The app shows it while it
// waits to start VR for a video you sent, so the page loading behind it (and its video stuttering
// while it buffers) stays out of sight. It goes when VR starts, or when the app stops waiting.
// One part of the page script: page/index.js joins the parts, in order, into one function.
  function showStarting({ mode, ownVR }) {
    const m = MODES.find(x => x.id === mode);
    loadInter();
    const cover = document.createElement('div');
    cover.setAttribute('data-xrvp-starting', '');
    cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647';
    const root = cover.attachShadow({ mode: 'open' });
    const pic = m ? formatPicture(m.id, 40) : '';   // extension/look.js
    root.innerHTML = `<style>
      .all { position: absolute; inset: 0; overflow: hidden; background: #202124; color: #F5F6F8; font: 16px/1.4 "Framecast Inter", "Segoe UI", system-ui, sans-serif;
             display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; }
      .bg { position: absolute; inset: -120px; filter: blur(70px) saturate(150%);
            background: radial-gradient(55% 60% at 22% 28%, #1E3A8A 0%, transparent 72%), radial-gradient(60% 65% at 78% 72%, #0F766E 0%, transparent 72%),
                        radial-gradient(40% 40% at 70% 15%, #1E3A8A99 0%, transparent 70%), #202124; }
      .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(8,9,14,.25), rgba(8,9,14,.45)); }
      .all > :not(.bg):not(.shade) { position: relative; }
      .tile { width: 84px; height: 84px; border-radius: 24px; background: #111318; display: flex; align-items: center; justify-content: center;
              box-shadow: 0 0 50px rgba(37,99,235,.6); }
      .title { font-size: 24px; font-weight: 700; }
      .muted { color: rgba(245,246,248,.72); }
      .fmt { display: flex; align-items: center; gap: 10px; font-weight: 600; padding: 8px 14px; border-radius: 999px; background: rgba(255,255,255,.08); }
      .bar { width: 260px; height: 6px; border-radius: 999px; background: rgba(255,255,255,.12); overflow: hidden; }
      .bar div { width: 0; height: 6px; background: #2563EB; transition: width 12s cubic-bezier(.1,.7,.3,1); }
      .own { display: none; flex-direction: column; align-items: center; gap: 12px; margin-top: 10px; padding: 18px 24px; max-width: 460px;
             text-align: center; border-radius: 20px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); }
      .own.on { display: flex; }
      .own button { font: inherit; font-weight: 600; color: #fff; background: #2563EB; border: 0; border-radius: 999px; padding: 10px 22px; cursor: pointer; }
    </style>
    <div class="all"><div class="bg"></div><div class="shade"></div>
      <div class="tile"><svg width="72" viewBox="150 150 1445 810"><defs><linearGradient id="c" x1="170" x2="1580" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#22d3ee"/><stop offset=".5" stop-color="#6366f1"/><stop offset="1" stop-color="#d946ef"/></linearGradient></defs>
        <path d="${LOGO_PATHS.lines}" fill="none" stroke="url(#c)" stroke-width="68"/><path d="${LOGO_PATHS.shapes}" fill="url(#c)"/></svg></div>
      <div class="title">Starting VR…</div>
      <div class="muted">The video opens around you in a moment.</div>
      <div class="fmt">${m ? pic + m.short : 'Finding the format'}</div>
      <div class="bar"><div></div></div>
      <div class="own"><span>This site has its own VR player. Open it in your Computer Browser, then press its VR button.</span>
        <button type="button">Open in Computer Browser</button></div>
    </div>`;
    // The site's own VR mode: known in advance (ownVR, from the app), or spotted once its player loads.
    const own = root.querySelector('.own');
    own.querySelector('button').addEventListener('click', () => {
      window.__xrvpApp('stopstarting').catch(() => {});
      window.__xrvpApp('openinchrome', location.href).catch(() => {});
      if (window.__xrvp.hideStarting) window.__xrvp.hideStarting();
    });
    const offer = () => own.classList.add('on');
    // ownVR: the site's address; not once the page went elsewhere (AirPano → YouTube), nor for a site
    // whose player Framecast takes over (page/videos.js)
    if (ownVR && location.hostname === ownVR && !takeOver()) offer();
    else {
      const look = setInterval(() => {
        if (!cover.isConnected) return clearInterval(look);
        try { if (document.body && findSiteVRButton()) { offer(); clearInterval(look); } } catch {}
      }, 1000);
    }
    // Very early in a page's load there is no document yet to add it to: try again shortly.
    const add = () => document.documentElement ? document.documentElement.appendChild(cover) : setTimeout(add, 10);
    add();
    // The bar fills most of the way while we wait; the cover goes before it would need to finish.
    requestAnimationFrame(() => requestAnimationFrame(() => { root.querySelector('.bar div').style.width = '90%'; }));
    window.__xrvp.hideStarting = () => { cover.remove(); window.__xrvp.hideStarting = null; };
  }
  // The app answers 'starting' with { mode } while it is about to start VR for this page, else null.
  if (window.__xrvpApp) window.__xrvpApp('starting').then(info => info && showStarting(info)).catch(() => {});
