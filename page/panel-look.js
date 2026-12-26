// page/panel-look.js: what the "Cast in VR" panel looks like: a card on the right of the page (design/prototype: the
// in-app page panel), in the app's dark glass. What it does is in page/panel.js and the other panel-*.js parts.
// One part of the page script: page/index.js joins the parts, in order, into one function.
// From the top: Cast in VR (big), Favourite / Like / Private for this video, any message about this page, the video
// (if there are several), the format, and a row of Back / Home / Hide. It collapses to a small "VR" pill.

// The switches' icons: the VR player's own (page/vr-menu.js). body fills when on; top (the lock's shackle) never does.
const tgIcon = (body, top = '') =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="b" d="${body}"/>${top ? `<path d="${top}"/>` : ''}</svg>`;

const panelLook = () => `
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
      <div class="p mini" style="display:none" title="Show the Framecast panel">▶ Framecast: Cast in VR</div>`;
