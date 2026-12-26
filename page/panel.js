// page/panel.js: the "Cast in VR" panel on the page: puts it there, and once a second looks at the page and says how it is
// doing. All of it lives in a shadow root, so the page can't restyle it. Its other parts, each with a job of its own:
//   panel-look.js    how it looks                        panel-cast.js   Cast in VR is pressed
//   panel-video.js   which video, in which format        panel-wait.js   waiting for the headset and your click
//   panel-page.js    what it finds out about the page    panel-auto.js   VR that starts by itself
// One part of the page script: page/index.js joins the parts, in order, into one function.

// SteamVR and the headset (app/actions.js vrstatus): the colour of the dot, and the words.
const VR_STATES = {
  'on.on': ['ok', 'Headset connected'],
  'on.off': ['warn', 'SteamVR is on · headset not connected'],
  'on.': ['ok', 'SteamVR is on'], // a headset SteamVR's log says nothing about (wired)
  'off.': ['', 'SteamVR is off · Cast in VR starts it'],
  'missing.': ['warn', 'SteamVR isn’t installed'],
};
const APP_ONLY = 'Only works in the Framecast app.';

// `panel`: what its parts share. Cast here (the extension put this script in a tab of your Computer Browser, which has its
// own toolbar): no browser bar. Otherwise the bar across the top of the Framecast Browser (page/bar.js).
function newPanel() {
  const castHere = !!window.__xrvpCastHere;
  const bar = castHere ? { status() {} } : buildBar();
  const host = document.createElement('div');
  host.style.cssText = `all:initial;position:fixed;top:${castHere ? 16 : BAR_HEIGHT + 16}px;right:16px;z-index:2147483647;`; // under the browser bar
  host.setAttribute('data-xrvp', '');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = html(panelLook());
  const $ = selector => root.querySelector(selector);
  const panel = {
    castHere,
    bar,
    host,
    root,
    $,
    go: $('.go'),
    videos: [], // on the page
    chosen: null, // the one Cast in VR casts
    embed: null, // else: the address of a player from another site
    waitingForAd: false, // Settings → Skip ads is off, and Cast in VR was pressed during one
    preparing: false, // getting ready for your press: Cast in VR says Loading, and can't be pressed yet
    // The app's settings the panel uses: Go straight to VR and its countdown.
    prefs: {},
    // What the words under the button are about, when they must stay: 'headset' (waiting for it), 'click' (your one
    // click to VR), 'question' (Chrome's VR question is open), 'ad' (waiting for one to end). '': they can make way for a hint.
    saying: '',
    open() {
      $('.full').style.display = '';
      $('.mini').style.display = 'none';
    },
    say(words) {
      $('.msg').textContent = words;
      $('.msg').style.display = words ? '' : 'none';
    },
    sayAbout(what, words) {
      panel.saying = what;
      $('.msg').dataset.err = '';
      panel.say(words);
    },
    // An error stays until the next try. restart: also offers to restart the browser.
    sayErr(words, restart = false) {
      $('.msg').dataset.err = words ? '1' : '';
      panel.say(words);
      $('.restart').style.display = restart ? '' : 'none';
    },
    note(words) {
      $('.msg').dataset.err = '1';
      panel.say(words);
      setTimeout(() => {
        $('.msg').dataset.err = '';
        panel.say('');
      }, 3000);
    },
  };
  panel.prefsLoaded = askApp('settings')
    .then(s => {
      panel.prefs = s || {};
    })
    .catch(() => {});
  return panel;
}

function buildPanel() {
  loadInter();
  const panel = newPanel(),
    { $, host } = panel;
  panelButtons(panel);
  videoSwitches(panel);
  const { chooseVideo, listChoices, keepFormatRight } = makeVideoChoice(panel);
  const { showState, showCastButton, showHint } = makePanelState(panel);
  const noVideoHere = makeNoVideoCheck(),
    takeThumb = makeThumbs(host),
    steps = makeSteps($('.steps')); // page/steps.js
  makeCastButton(panel);
  makeWaiting(panel);
  makeAutoStart(panel);
  panel.setPreparing = on => {
    panel.preparing = on;
    showCastButton();
  };

  // Once a second: what is on the page now, and what the panel says about it.
  panel.refresh = () => {
    chooseVideo();
    const v = panel.chosen;
    listChoices();
    // A player embedded from another site (a YouTube player in a blog, say): with browser security
    // on, the app can't reach inside it, but it can open that player on its own page.
    panel.embed = v || active ? null : findEmbeddedPlayer();
    if (!v && !active && useSitePlayer(panel.embed)) return;
    showCastButton();
    resumeWhereYouWere(v);

    const need = active ? null : pageNeeds(v),
      lasting = lastingNeed(need);
    tellAppOfNeed(lasting);
    // The site's player broke (YouTube: "Something went wrong"): reload once by ourselves first.
    const broken = !active && !!siteError();
    if (broken && steps.reloadOnce()) return;
    if (broken) moveToYourChrome();
    const problem = broken
      ? 'broken'
      : lasting || (lacksPicture(v) && 'nopicture') || (noVideoHere(panel) ? 'novideo' : null);
    showState(problem, active ? steps.show(null) : steps.show(problem));
    if (need && need !== 'drm') return;

    takeThumb(v);
    showHint(pointOutSiteVR());
    keepFormatRight(v);
  };
  setInterval(panel.refresh, 1000);
  addEventListener('load', panel.refresh, { once: true }); // no more "Loading the page"
  showVRState(panel);
  setInterval(showVRState, 5000, panel);
  panel.refresh();

  if (panel.castHere) {
    const pressed = sessionStorage.getItem('xrvpShowFor') === location.href; // pressed, then the page reloaded
    sessionStorage.removeItem('xrvpShowFor');
    if (window.__xrvpShown || pressed) window.__xrvp.show();
    else host.style.display = 'none';
  }
  const onceLoaded = job =>
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', job) : job();
  onceLoaded(reportAdult);
  watchAgeLimits();
  const addHost = () => (document.body || document.documentElement).appendChild(host);
  if (document.body) addHost();
  else document.addEventListener('DOMContentLoaded', addHost);
}

function panelButtons(panel) {
  const { $, say, note } = panel;
  const press = (selector, does) => $(selector).addEventListener('click', does);
  press('.x', () => {
    $('.full').style.display = 'none';
    $('.mini').style.display = '';
  });
  press('.mini', panel.open);
  press('.back', () => history.back());
  press('.apphome', () => (window.__xrvpApp ? window.__xrvpApp('home') : note(APP_ONLY)));
  press('.inchrome', () => (window.__xrvpApp ? window.__xrvpApp('openinchrome', location.href) : note(APP_ONLY)));
  // Cast here: your browser couldn't start VR (it lost SteamVR); a restart fixes it. The extension asks first.
  // The app closes Chrome and opens it again; if it can't (null: you said no, or the app isn't open), say how.
  press('.restart', async () => {
    // Counted by the app once it restarts (this page closes with Chrome): not if you say no.
    const r = window.__xrvpApp && (await window.__xrvpApp('restartbrowser', 'lostlink').catch(() => null));
    if (r && r !== 'ok')
      say('Couldn’t restart your browser. Close Chrome yourself and open it again, then press Cast in VR.');
  });
  // Casting couldn't finish by itself (app/browser.js autoStartVR): open the panel with what went
  // wrong, so you can fix it here (pick the video, the format) and press Cast in VR. If the page has
  // a problem, its steps say what to do instead.
  window.__xrvp.needsYou = words => {
    panel.open();
    if ($('.steps').style.display !== 'none') return;
    $('.msg').dataset.err = '1';
    say(words);
  };
}

// This video's switches (app/library.js), asked when the panel opens: Favourite and Like ('saved'),
// Private (its 18+ mark). Each press switches it and the app answers whether it's now on.
function videoSwitches({ $, note }) {
  const app = window.__xrvpApp;
  const showOn = (name, on) => $('.' + name).classList.toggle('on', !!on);
  const thisVideo = () => ({ name: document.title, url: location.href });
  const onPress = (name, does) => $('.' + name).addEventListener('click', () => (app ? does() : note(APP_ONLY)));
  for (const name of ['fav', 'like'])
    onPress(name, async () => {
      const on = await app(name, thisVideo());
      showOn(name, on === true);
      if (on === 'adult') note(NO_ADULT_LIKES);
    });
  onPress('adult18', async () => {
    const on = !$('.adult18').classList.contains('on');
    await app('markadultvideo', { ...thisVideo(), on });
    vlog(on ? 'made this video private' : 'this video is no longer private');
    showOn('adult18', on);
  });
  if (!app) return;
  app('saved', location.href)
    .then(s => {
      showOn('fav', s && s.fav);
      showOn('like', s && s.like);
    })
    .catch(() => {});
  app('isadult', location.href)
    .then(on => showOn('adult18', on))
    .catch(() => {});
}

// What the bar and the panel say about how the page is doing: the steps when it has a problem, else
// Loading page → Finding video → Video ready, when Cast in VR lights up.
function makePanelState(panel) {
  const { $, host, go, say, bar } = panel;
  const showIf = (selector, on) => {
    $(selector).style.display = on ? '' : 'none';
  };
  let lastShown = null;

  // problem: what is wrong with the page. shown: the steps on the panel for it, if any (you can put them away).
  function showState(problem, shown) {
    const v = panel.chosen;
    if (shown && shown !== lastShown) {
      panel.open();
      // Framecast Go keeps the panel away until there is a video, so say it when the page waits for you.
      if (window.__xrvpAlone && shown !== 'novideo') host.style.display = '';
      vlog('steps shown:', shown);
      countProblem(shown);
    } // once per problem, even if you hid the panel
    lastShown = shown;
    $('.full').classList.toggle('wide', !!shown);
    for (const selector of ['.go', '.mode', '.fmtlabel']) showIf(selector, !shown);
    // A protected video (it usually needs your sign-in): no Favourite, Like or Private for it.
    showIf('.saverow', problem !== 'drm' && !(v && v.mediaKeys));
    showIf('.inchrome', !shown && window.__xrvpWantChrome); // WantChrome: the site kept stopping the video (page/recover.js)
    const ready = !!v && v.readyState >= 2;
    go.classList.toggle('ready', ready && !active && $('.countdown').style.display === 'none');
    bar.status(...progress(problem, shown, ready));
  }
  function progress(problem, shown, ready) {
    const { chosen, embed } = panel;
    if (active) return [3, 'In VR', 'ok'];
    if (shown) return [2, PROBLEMS[shown].chip, 'warn'];
    if (problem) return [1, 'Waiting for you…', 'busy']; // you chose to sort it out on the page
    if (!chosen && !embed && document.readyState !== 'complete') return [0, 'Loading page…', 'busy'];
    if (!ready && !embed) return [1, 'Finding video…', 'busy'];
    return [3, ready ? 'Video ready' : 'Video in a frame', 'ok'];
  }

  function castLabel() {
    const { chosen, embed } = panel;
    if (active) return 'In VR…';
    if (panel.waitingForAd) return 'Waiting for the ad…';
    if (panel.preparing) return 'Loading the video…';
    if (chosen) return '▶ Cast in VR';
    if (!embed && document.readyState !== 'complete') return 'Loading the page…';
    return embed ? '▶ Open the embedded video' : 'Pick a video to cast in VR';
  }
  function showCastButton() {
    go.disabled = !(panel.chosen || panel.embed) || !!active || panel.preparing || panel.waitingForAd;
    go.textContent = castLabel();
    go.classList.toggle('loading', panel.waitingForAd || go.textContent.startsWith('Loading'));
  }

  // The panel's hint, unless it is saying something more important.
  function showHint(siteVR) {
    const v = panel.chosen;
    go.title = v && v.videoWidth ? `Video found: ${v.videoWidth}×${v.videoHeight}` : '';
    if (active || $('.msg').dataset.err || panel.saying) return;
    if (siteVR)
      return say(
        "⚠ This player has its own VR button (outlined in orange). Click it before playing: it starts the site's own VR mode in SteamVR. " +
          "If that doesn't work, use ▶ Cast in VR instead, but not both at once.",
      );
    if (!v || !v.videoHeight || v.videoHeight >= 720) return say('');
    const size = `${v.videoWidth}×${v.videoHeight}`;
    say(
      panel.videos.length > 1
        ? `The selected video is only ${size}. Press play on the main video, or pick it in the first list.`
        : `Only a small ${size} video is on this page (probably a preview or ad). Start the main video first.`,
    );
  }

  return { showState, showCastButton, showHint };
}

// SteamVR and the headset, under Cast in VR. Asked every 5 s while the panel shows. Hidden when the app can't answer
// (it isn't open).
async function showVRState({ $, host }) {
  const hidden = document.hidden || host.style.display === 'none' || $('.full').style.display === 'none';
  if (!window.__xrvpApp || active || hidden) return;
  const s = await window.__xrvpApp('vrstatus').catch(() => null);
  const [colour, words] = (s && VR_STATES[s.steamvr + '.' + (s.headset || '')]) || ['', ''];
  const line = $('.vrstate');
  line.style.display = words ? '' : 'none';
  line.className = 'vrstate ' + colour;
  line.querySelector('span').textContent = words;
}
