// Little web pages with Framecast's page script (page/) on them, in a hidden Chrome. Not a test itself.
const fs = require('fs');
const path = require('path');
const { skip, startChrome, waitOnTimer } = require('./chrome');
const pageScript = require('../../page')();

// Little pages served from this PC; the app folder too, for start.html.
const PAGES = {
  '/blank': '<title>Test</title><body></body>',
  // Like YouTube: a player, and a recommended video whose title says VR (not a VR button).
  '/vrlink':
    '<body><div style="position:relative;width:640px;height:360px"><video style="width:640px;height:360px"></video></div>' +
    '<a href="/watch?v=2" title="Alps 8K VR180" style="display:block;width:168px;height:94px">Alps 8K VR180</a></body>',
  // A player whose VR button is in its control bar, just below the picture.
  '/vrbar':
    '<body><div class="video-player" style="width:640px"><video style="display:block;width:640px;height:360px"></video>' +
    '<div style="height:40px"><button aria-label="Enter VR" style="width:40px;height:30px">VR</button></div></div></body>',
  // DeoVR: no video until you press its own button, which says "Play in VR" only in its text
  '/vrtext':
    '<title>A film</title><body><div class="_playInVrWrapper_gk64r" style="display:inline-block;width:128px;height:48px">Play in VR</div></body>',
  // A player with its own VR button on the video.
  '/vrbutton':
    '<body><div style="position:relative;width:640px;height:360px"><video style="width:640px;height:360px"></video>' +
    '<button aria-label="Enter VR" style="position:absolute;right:8px;bottom:8px;width:40px;height:30px">VR</button></div></body>',
  // Like YouTube during an ad: its Skip button, hidden until the countdown ends. Only a real click
  // skips the ad (the button goes away); a click from page code is ignored.
  '/ytad':
    '<body><div class="html5-video-player"><video></video>' +
    '<button class="ytp-skip-ad-button" style="display:none" onclick="window.skipped = event.isTrusted ? &quot;real&quot; : &quot;from code&quot;; if (event.isTrusted) this.style.display = &quot;none&quot;">Skip</button></div></body>',
  // Like YouTube with subtitles: its caption lines and CC button (pressing it flips aria-pressed).
  '/subs':
    '<body><div id="movie_player"><video></video>' +
    '<div class="ytp-caption-window-container"><div class="caption-visual-line"><span>Hello there</span></div>' +
    '<div class="caption-visual-line"><span> General Kenobi </span></div></div>' +
    '<button class="ytp-subtitles-button" aria-pressed="false" onclick="this.setAttribute(&quot;aria-pressed&quot;, this.getAttribute(&quot;aria-pressed&quot;) === &quot;true&quot; ? &quot;false&quot; : &quot;true&quot;)">CC</button></div></body>',
  '/novideo': '<title>Hello</title><body><p>Nothing to watch here.</p></body>',
  '/embed':
    '<title>Blog</title><body><iframe src="https://player.invalid/embed/1" width="640" height="360" allow="autoplay; fullscreen"></iframe></body>',
  '/robot': '<title>Just a moment...</title><body>Checking your browser</body>',
  '/robot-es': '<title>Un momento</title><body>Verificando que eres humano. Marca: No soy un robot</body>',
  // A real check box on screen; and an ordinary page with Google's invisible reCAPTCHA frame and one
  // in a comment form far below (DeoVR, AirPano), which is no robot check.
  '/robot-box':
    '<title>Hold on</title><body><iframe src="/recaptcha/api2/anchor" width="304" height="78"></iframe></body>',
  '/quiet-captcha':
    '<title>A film</title><body><p>Watch the film.</p><iframe src="/recaptcha/api2/aframe" width="0" height="0" style="display:none"></iframe>' +
    '<div style="height:3000px"></div><div class="g-recaptcha" style="width:304px;height:78px"></div></body>',
  '/login': '<title>Mi cuenta</title><body><form><input name="u"><input type="password" name="p"></form></body>',
  '/video':
    '<title>A video</title><body><video src="/clip.webm" muted autoplay loop playsinline width="1280" height="720"></video></body>',
  // A site that adds its video only when you press its play button
  '/clicktoplay':
    '<title>A film</title><body><button aria-label="Play" id="p">▶</button><script>p.onclick = () => { const v = document.createElement(`video`); ' +
    'Object.assign(v, { src: `/clip.webm`, muted: true, loop: true, width: 1280, height: 720 }); p.replaceWith(v); };</script></body>',
  // A player like astalavr's: its video never goes on the page; the site draws it on a canvas itself.
  '/canvasplayer':
    '<title>A VR film</title><body><canvas id="c" width="1280" height="720"></canvas><button aria-label="Play" id="p">▶</button>' +
    '<script>const v = document.createElement(`video`); Object.assign(v, { src: `/clip.webm`, muted: true, loop: true }); const g = c.getContext(`2d`);' +
    'p.onclick = () => { v.play(); (function draw() { g.drawImage(v, 0, 0, 1280, 720); requestAnimationFrame(draw); })(); };</script></body>',
  '/twovideos':
    '<title>A film</title><body><div id="movie_player"><video id="main" src="/clip.webm" autoplay muted playsinline width="1280" height="720"></video></div>' +
    '<video id="ghost" src="/clip.webm" autoplay muted playsinline style="width:0;height:0"></video></body>',
  // Its picture is stored in a way Chrome can't show (MPEG-4 Part 2), so Chrome plays the sound alone.
  '/soundonly':
    '<title>A film</title><body><video src="/sound-only.mp4" playsinline width="1280" height="720"></video></body>',
  '/preview':
    '<title>Previews</title><body><video src="/clip.webm" muted autoplay loop playsinline width="300" height="250"></video></body>',
};
// Like YouTube when its player broke: the error stays after a reload, as it can on the real site.
PAGES['/broken'] =
  '<title>Broken</title><body><div class="ytp-error" style="width:400px;height:200px">Something went wrong. Refresh or try again later.</div></body>';
// A player that draws its video itself, like DeoVR: the <video> is never on the page.
PAGES['/drawn'] =
  '<title>A film · VR180 3D</title><body><canvas width="640" height="360"></canvas><script>' +
  'const v = document.createElement("video"); v.muted = true; v.loop = true; v.src = "/clip.webm"; v.play();</script></body>';
// Like AirPano: the video is a YouTube player in the page.
PAGES['/ytembed'] =
  '<title>Lupins</title><body><iframe src="https://www.youtube.com/embed/9xiHPKzYSgo?autoplay=1" width="640" height="360" allow="autoplay; fullscreen"></iframe></body>';

const chrome = startChrome((req, res) => {
  const u = new URL(req.url, 'http://x');
  // /strict: a page that, like YouTube, lets scripts write HTML only through a named policy (Trusted Types).
  if (u.pathname === '/strict') {
    res.writeHead(200, {
      'Content-Type': 'text/html',
      'Content-Security-Policy': "require-trusted-types-for 'script'",
    });
    return res.end(PAGES['/video']);
  }
  if (PAGES[u.pathname]) {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(PAGES[u.pathname]);
  }
  if (u.pathname === '/sound-only.mp4') {
    res.writeHead(200, { 'Content-Type': 'video/mp4' });
    return res.end(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'sound-only.mp4')));
  }
  if (u.pathname === '/clip.webm') {
    res.writeHead(200, { 'Content-Type': 'video/webm' });
    return res.end(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'flat-62s.webm')));
  }
  const file = path.join(__dirname, '..', '..', 'app', path.basename(u.pathname));
  if (u.pathname.startsWith('/app/') && fs.existsSync(file)) {
    res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html' });
    return res.end(fs.readFileSync(file));
  }
  res.writeHead(404);
  res.end();
});

// A page with the page script added, like the app does. panel: show the Cast in VR panel.
async function open(pathName, { panel = false } = {}) {
  const page = waitOnTimer(await chrome.browser.newPage());
  page.on('pageerror', e => {
    throw e;
  });
  if (!panel)
    await page.evaluateOnNewDocument(() => {
      window.__xrvpNoPanel = true;
    });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(chrome.base + pathName);
  return page;
}

const waitPanel = (page, check) => page.waitForFunction(check, { timeout: 20000 }).catch(() => {});

// The error steps on the panel (page/steps.js): the next fix and its "where" line, or null when none show.
const stepsShown = page =>
  page.evaluate(() => {
    const box = document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps');
    return box && box.style.display !== 'none'
      ? {
          next: box.querySelector('.sp-next').textContent,
          where: box.querySelector('.sp-where').textContent,
          tried: box.querySelector('.sp-tried').innerText,
          other: [...box.querySelectorAll('[data-fix]')].map(b => b.dataset.fix),
        }
      : null;
  });

module.exports = { chrome, skip, PAGES, pageScript, open, waitPanel, stepsShown };
