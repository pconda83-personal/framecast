// page/steps.js: what to do when a page can't be cast (design/prototype: the error steps panel). The
// panel shows the next fix big, what was already tried, and the other ways small, each saying where it
// happens: here in the Framecast Browser, or in your Computer Browser. A fix is never offered twice.
// One part of the page script: page/index.js joins the parts, in order, into one function.

  // What can go wrong on a page, and the fixes to offer, best first.
  const PROBLEMS = {
    broken:  { chip: 'Video error', title: 'The video says “Something went wrong”', why: 'The site’s player stopped. Reloading usually fixes it.', fixes: ['reload', 'chrome', 'plain', 'back'] },
    novideo: { chip: 'No video found', title: 'No video found on this page', why: 'This page may list videos instead of playing one.', fixes: ['pick', 'reload', 'chrome', 'back'] },
    signin:  { chip: 'Sign-in needed', title: 'This video wants you to sign in', why: 'You’re probably signed in already in your Computer Browser.', fixes: ['chrome', 'here', 'back'] },
    age:     { chip: 'Age check', title: 'This site wants to confirm your age', why: 'Your Computer Browser may have done that already.', fixes: ['chrome', 'here', 'back'] },
    // A robot check loops in Framecast's window (the site can tell a program drives it), so the one way
    // out is your own browser; Framecast then plays the video your browser loaded (the owner's call, 2026-12-06).
    robot:   { chip: 'Robot check', title: 'This site is checking you’re human', why: 'It won’t pass in the Framecast Browser. Open it in your Computer Browser, play the video there, then press the Framecast button.', fixes: ['mine'] },
    drm:     { chip: 'Protected video', title: 'This video is protected', why: 'Protected videos can’t be shown in VR, but you can watch it in your Computer Browser.', fixes: ['chrome', 'back'] },
  };

  // The YouTube video on this page, for its plain player (youtube.com/embed), or ''.
  const youTubeId = () => /(^|\.)youtube\.com$/.test(location.hostname) ? (location.search.match(/[?&]v=([\w-]{11})/) || [])[1] || '' : '';

  // Each fix: its button, where it happens, a line under it, its line under "tried", and what it does.
  // quiet: the fix is yours to do on the page, so the steps go away for this problem.
  const FIXES = {
    reload: { label: '↻ Reload', where: 'here', done: 'You reloaded the page', run: () => location.reload() },
    chrome: { label: 'Open in Computer Browser', where: 'chrome', sub: 'You’re signed in there. Then press the Framecast button to cast.', done: 'Opened in your Computer Browser',
      // robot, sign-in, age and protected pages go back through the extension, whose card says what to do
      run: p => window.__xrvpApp && (['robot', 'signin', 'age', 'drm'].includes(p)
        ? window.__xrvpApp('backtochrome', { url: location.href, why: p }) : window.__xrvpApp('openinchrome', location.href)) },
    // Your own Chrome to the front (the tab you cast from is still there), and Framecast goes home.
    mine:   { label: 'Open in Computer Browser', where: 'chrome', sub: 'Play the video there, then press the Framecast button.', done: 'Opened in your Computer Browser',
      run: () => window.__xrvpApp && window.__xrvpApp('backtomine', location.href) },
    plain:  { label: 'Use the site’s plain player', where: 'here', done: 'Tried the plain player', when: youTubeId,
      run: () => { location.href = 'https://www.youtube.com/embed/' + youTubeId() + '?autoplay=1'; } },
    pick:   { label: 'Pick a video on this page', where: 'here', done: '', quiet: true },
    here:   { label: 'I’ll do it here', where: 'here', sub: 'Sort it out on the page; Framecast waits.', done: '', quiet: true },
    back:   { label: '← Go back', where: 'here', done: '', run: () => history.back() },
    report: { label: 'Report this problem', sub: 'A GitHub issue opens with the details', done: '', run: () => window.__xrvpApp && window.__xrvpApp('report') },
  };

  // Where a fix happens, as a small tag: a blue square for here, a window for your Computer Browser.
  const whereTag = (w, short) => !w ? '' : `<span class="where"><span class="wt ${w}"></span>${w === 'chrome'
    ? (short ? 'Computer Browser' : 'In Computer Browser') : (short ? 'Framecast Browser' : 'In Framecast Browser')}</span>`;

  // The steps, drawn into box (in the panel). Kept per address in sessionStorage, so what was tried
  // is still known after a reload.
  function makeSteps(box) {
    const key = () => 'xrvpSteps:' + location.href;
    const load = () => JSON.parse(sessionStorage.getItem(key()) || '{"tried":[],"said":[],"quiet":[]}');
    const save = s => sessionStorage.setItem(key(), JSON.stringify(s));
    let showing = null;

    function tryFix(k, p) {
      const s = load(), F = FIXES[k];
      s.tried.push(k); if (F.done) s.said.push(F.done); if (F.quiet) s.quiet.push(p);
      save(s);
      vlog('steps: tried', k, 'for', p);
      if (F.run) F.run(p);
      draw(p);
    }

    function draw(p) {
      const s = load();
      showing = p && !s.quiet.includes(p) ? p : null;
      box.style.display = showing ? '' : 'none';
      if (!showing) return;
      const P = PROBLEMS[p], left = P.fixes.filter(k => !s.tried.includes(k) && (!FIXES[k].when || FIXES[k].when()));
      const next = left[0] || 'report', F = FIXES[next], step = s.tried.length + 1;
      box.innerHTML = html(`<div class="sp-head"><span class="warnicon">!</span><div><b>${P.title}</b><div class="sp-why">${P.why}</div></div></div>
        <div class="sp-where">${left.length ? 'STEP ' + step : 'LAST STEP'} · ${whereTag(F.where)}</div>
        <button class="sp-next">${F.label}</button>${F.sub ? `<div class="sp-sub">${F.sub}</div>` : ''}
        <div class="sp-tried">${s.said.map(t => `<div>✓ ${t}</div>`).join('')}</div>
        ${left.length > 1 ? '<div class="label">Other ways</div>' + left.slice(1).map(k => `<button class="sb wide sp-other" data-fix="${k}">${FIXES[k].label}${whereTag(FIXES[k].where, true)}</button>`).join('') : ''}`);
      box.querySelector('.sp-next').addEventListener('click', () => tryFix(next, p));
      box.querySelectorAll('[data-fix]').forEach(b => b.addEventListener('click', () => tryFix(b.dataset.fix, p)));
    }

    return {
      // Shows the steps for problem p (null: none). Redrawn only when the problem changes.
      show(p) { if (p !== showing) draw(p); return showing; },
      // The site's player broke: reload once by ourselves, before asking you anything. true if it did.
      reloadOnce() {
        const s = load();
        if (s.said.includes('Reloaded once by itself')) return false;
        s.said.push('Reloaded once by itself'); save(s);
        vlog('steps: the site player stopped, reloading once by itself');
        location.reload();
        return true;
      },
    };
  }
