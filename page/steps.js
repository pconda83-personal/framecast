// page/steps.js: what to do when a page can't be cast (design/prototype: the error steps panel). The
// panel shows the next fix big, what was already tried, and the other ways small, each saying where it
// happens: here in the Framecast Browser, or in your Computer Browser. A fix is never offered twice.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// What can go wrong on a page, and the fixes to offer, best first.
// why: the reason, shown under the title. alone: the same for Framecast Go, where there is no Computer Browser.
const PROBLEMS = {
  broken: {
    chip: 'Video error',
    title: 'The video says “Something went wrong”',
    why: 'The site’s player stopped. Reloading usually fixes it.',
    fixes: ['reload', 'chrome', 'plain', 'back'],
  },
  novideo: {
    chip: 'No video found',
    title: 'No video found on this page',
    why: 'This page may list videos instead of playing one.',
    fixes: ['pick', 'reload', 'chrome', 'back'],
  },
  nopicture: {
    chip: 'No picture',
    title: 'This video has sound, but no picture',
    why: 'It’s stored in a format this browser can’t show. Another quality in the site’s player, or another video, may work.',
    fixes: ['pick', 'chrome', 'back'],
  },
  signin: {
    chip: 'Sign-in needed',
    title: 'This video wants you to sign in',
    why: 'You’re probably signed in already in your Computer Browser.',
    alone: 'Sign in on this page, then play the video. Not every site lets you watch without an account.',
    fixes: ['chrome', 'here', 'back'],
  },
  age: {
    chip: 'Age check',
    title: 'This site wants to confirm your age',
    why: 'Your Computer Browser may have done that already.',
    alone: 'Answer it on this page, then play the video.',
    fixes: ['chrome', 'here', 'back'],
  },
  // A robot check loops in Framecast's window (the site can tell a program drives it), so the one way
  // out is your own browser; Framecast then plays the video your browser loaded (the owner's call, 2026-12-06).
  robot: {
    chip: 'Robot check',
    title: 'This site is checking you’re human',
    why: 'It won’t pass in the Framecast Browser. Open it in your Computer Browser, play the video there, then press the Framecast button.',
    alone: 'Do the check on this page. If it keeps coming back, try another site.',
    fixes: ['mine'],
  },
  drm: {
    chip: 'Protected video',
    title: 'This video is protected',
    why: 'Framecast’s player can’t draw protected videos, but you can watch it full screen on SteamVR’s desktop view.',
    alone: 'Framecast Go can’t show protected videos. Try another video.',
    fixes: ['bigscreen', 'chrome', 'back'],
  },
};

// The YouTube video on this page, for its plain player (youtube.com/embed), or ''.
const youTubeId = () =>
  /(^|\.)youtube\.com$/.test(location.hostname) ? (location.search.match(/[?&]v=([\w-]{11})/) || [])[1] || '' : '';

// Each fix: its button, where it happens, a line under it, its line under "tried", and what it does.
// quiet: the fix is yours to do on the page, so the steps go away for this problem.
const FIXES = {
  reload: { label: '↻ Reload', where: 'here', done: 'You reloaded the page', run: () => location.reload() },
  chrome: {
    label: 'Open in Computer Browser',
    where: 'chrome',
    sub: 'You’re signed in there. Then press the Framecast button to cast.',
    done: 'Opened in your Computer Browser',
    // robot, sign-in, age and protected pages go back through the extension, whose card says what to do
    run: p =>
      window.__xrvpApp &&
      (['robot', 'signin', 'age', 'drm'].includes(p)
        ? window.__xrvpApp('backtochrome', { url: location.href, why: p })
        : window.__xrvpApp('openinchrome', location.href)),
  },
  // Your own Chrome to the front (the tab you cast from is still there), and Framecast goes home.
  mine: {
    label: 'Open in Computer Browser',
    where: 'chrome',
    sub: 'Play the video there, then press the Framecast button.',
    done: 'Opened in your Computer Browser',
    run: () => window.__xrvpApp && window.__xrvpApp('backtomine', location.href),
  },
  // A protected video in your Computer Browser: full screen there, seen on SteamVR's desktop view.
  bigscreen: {
    label: '⛶ Watch on the big screen',
    where: 'here',
    sub: 'Full screen, in your headset on SteamVR’s desktop view.',
    done: 'Watching on the big screen',
    when: () => window.__xrvpCastHere && !window.__xrvpAlone,
    run: () => watchBigScreen(),
  },
  plain: {
    label: 'Use the site’s plain player',
    where: 'here',
    done: 'Tried the plain player',
    when: youTubeId,
    run: () => {
      location.href = 'https://www.youtube.com/embed/' + youTubeId() + '?autoplay=1';
    },
  },
  pick: { label: 'Pick a video on this page', where: 'here', done: '', quiet: true },
  here: {
    label: 'I’ll do it here',
    where: 'here',
    sub: 'Sort it out on the page; Framecast waits.',
    done: '',
    quiet: true,
  },
  back: { label: '← Go back', where: 'here', done: '', run: () => history.back() },
  // In your Computer Browser the extension opens the email (background.js report); it's told which problem showed.
  report: {
    label: 'Report this problem',
    sub: 'Opens an email to our support, for you to check and send',
    done: '',
    run: p => window.__xrvpApp && (window.__xrvpCastHere ? window.__xrvpApp('report', p) : window.__xrvpApp('report')),
  },
};

// Counted for Help improve Framecast (app/usage.js): a problem showing (once per page, so a reload
// doesn't count it twice), or a fix for it (fix). Kinds and fixes only, never the page.
function countProblem(kind, fix) {
  if (!window.__xrvpApp) return;
  const once = 'xrvpCounted:' + kind + ':' + location.href;
  if (!fix) {
    if (sessionStorage.getItem(once)) return;
    sessionStorage.setItem(once, '1');
  }
  window.__xrvpApp('problem', { kind, fix }).catch(() => {});
}

// A protected (DRM) video can't be drawn in Framecast's player, but Windows can show it: the site's
// player full screen here, seen in the headset on SteamVR's desktop view (the app starts SteamVR if
// it's off, then opens that view). Call it straight from a click: full screen needs one.
function watchBigScreen(v) {
  const area = el => el.offsetWidth * el.offsetHeight;
  v = v || [...document.querySelectorAll('video')].sort((a, b) => area(b) - area(a))[0];
  // The site's player around the video (its subtitles and controls), not just the video: the
  // largest box around it that is still about its size.
  let box = v || document.documentElement;
  while (v && box.parentElement && box.parentElement !== document.body && area(box.parentElement) <= area(v) * 1.3)
    box = box.parentElement;
  vlog('protected video: watching on the big screen');
  box.requestFullscreen().catch(e => vlog('full screen refused:', e.message));
  if (v && v.paused) v.play().catch(() => {});
  return window.__xrvpApp ? window.__xrvpApp('bigscreen') : Promise.resolve(null);
}

// Where a fix happens, as a small tag: a blue square for here, a window for your Computer Browser.
// In Cast here, "here" is your Computer Browser.
const whereTag = w =>
  !w || window.__xrvpAlone
    ? ''
    : `<span class="where"><span class="wt ${w}"></span>${
        w === 'chrome' || window.__xrvpCastHere ? 'In Computer Browser' : 'In Framecast Browser'
      }</span>`;

// The steps, drawn into box (in the panel). Kept per address in sessionStorage, so what was tried
// is still known after a reload.
function makeSteps(box) {
  const key = () => 'xrvpSteps:' + location.href;
  const load = () => JSON.parse(sessionStorage.getItem(key()) || '{"tried":[],"said":[],"quiet":[]}');
  const save = s => sessionStorage.setItem(key(), JSON.stringify(s));
  let showing = null;

  function tryFix(k, p) {
    const s = load(),
      F = FIXES[k];
    s.tried.push(k);
    if (F.done) s.said.push(F.done);
    if (F.quiet) s.quiet.push(p);
    save(s);
    vlog('steps: tried', k, 'for', p);
    countProblem(p, k);
    if (F.run) F.run(p);
    draw(p);
  }

  function draw(p) {
    const s = load();
    showing = p && !s.quiet.includes(p) ? p : null;
    box.style.display = showing ? '' : 'none';
    if (!showing) return;
    // Fixes not tried yet, one at a time. In Cast here you're already in your Computer Browser: none sends you there.
    const P = PROBLEMS[p],
      fixes = window.__xrvpAlone ? [...new Set([...P.fixes, 'here', 'back'])] : P.fixes,
      left = fixes.filter(
        k =>
          !s.tried.includes(k) &&
          (!FIXES[k].when || FIXES[k].when()) &&
          !(window.__xrvpCastHere && FIXES[k].where === 'chrome'),
      );
    const next = left[0] || 'report',
      F = FIXES[next],
      where = whereTag(F.where),
      step = s.tried.length + 1;
    box.innerHTML =
      html(`<div class="sp-head"><span class="warnicon">!</span><div><b>${P.title}</b><div class="sp-why">${(window.__xrvpAlone && P.alone) || P.why}</div></div></div>
        <div class="sp-where">${left.length ? 'STEP ' + step : 'LAST STEP'}${where && ' · ' + where}</div>
        <button class="sp-next">${F.label}</button>${F.sub ? `<div class="sp-sub">${F.sub}</div>` : ''}
        <div class="sp-tried">${s.said.map(t => `<div>✓ ${t}</div>`).join('')}</div>`);
    box.querySelector('.sp-next').addEventListener('click', () => tryFix(next, p));
  }

  return {
    // Shows the steps for problem p (null: none). Redrawn only when the problem changes.
    show(p) {
      if (p !== showing) draw(p);
      return showing;
    },
    // The site's player broke: reload once by ourselves, before asking you anything. true if it did.
    reloadOnce() {
      const s = load();
      if (s.said.includes('Reloaded once by itself')) return false;
      s.said.push('Reloaded once by itself');
      save(s);
      vlog('steps: the site player stopped, reloading once by itself');
      location.reload();
      return true;
    },
  };
}
