// Site check: tries every site and video Framecast recommends (app/vr-videos.js) and records what
// doesn't work, so each problem can be looked at and fixed. Dev tool only (scripts/ is never in the
// release ZIP). Needs no headset: it checks the page side, the part that must work before VR can.
//
//   node scripts/site-check/run.js [--only <text>] [--failed] [--show]
//
// It runs its own Chrome with a fresh profile (like a new user: not signed in), muted, with the
// page script added the way the app adds it. --show opens that Chrome on screen; --only checks just
// the entries whose name or address contains the text; --failed only what failed last time.
//
// For each entry:
//   video      (Recommended): it plays (moves 5 s in 8 s), its size and best quality, the format
//              Framecast guesses, and no site error, sign-in, age check or robot check
//   listing    (a video site's page): finds a video on it (tries up to 3 links), then checks that video
//   experience (360° photos, tours): the page loads and has its own VR button for Framecast to press
//   directory  (a list of other sites): the page loads
// Writes docs/SITE-CHECK.md (the report) and site-check.json beside it (every detail).
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { findBrowser } = require('../../app/paths');
const pageScript = require('../../page')();
const { VR_SITES, VR_TOP } = require('../../app/vr-videos');

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].toLowerCase() : '';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Every entry, with the kind of check it gets.
function entries() {
  const list = [];
  for (const g of VR_TOP)
    for (const [name, url] of g.items) list.push({ list: 'Recommended', group: g.group, name, url, kind: 'video' });
  for (const g of VR_SITES)
    for (const [name, url] of g.items) {
      const kind = /360° photos/.test(g.group) ? 'experience' : /goxr\.io/.test(url) ? 'directory' : 'listing';
      list.push({ list: 'Sites', group: g.group, name, url, kind });
    }
  let last = [];
  if (args.includes('--failed'))
    try {
      last = require('./site-check.json')
        .filter(r => !r.ok)
        .map(r => r.url);
    } catch {}
  return list.filter(
    e => (!only || (e.name + ' ' + e.url).toLowerCase().includes(only)) && (!last.length || last.includes(e.url)),
  );
}

// Plays the page's main video, muted, and reports how it went. Runs in the page.
function playCheck() {
  return (async () => {
    const x = window.__xrvp,
      wait = ms => new Promise(r => setTimeout(r, ms));
    const r = { title: document.title.slice(0, 90) };
    const panelMsg = () => {
      const m = document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.msg');
      return m && m.style.display !== 'none' ? m.textContent : '';
    };
    const ytError = () => {
      const e = document.querySelector('.ytp-error');
      return e && e.offsetParent ? e.innerText.split('\n')[0] : '';
    };
    let v = null;
    for (let i = 0; i < 100 && !(v = x.pickVideo()); i++) await wait(250); // up to 25 s for a video
    if (!v) {
      r.panel = panelMsg();
      // No video of its own: the site's own VR button (DeoVR) or an embedded player (AirPano: YouTube)
      // is still something Framecast can use.
      const own = x.findSiteVRButton(),
        embed = document.querySelector('iframe[src*="youtube.com/embed"], iframe[src*="player.vimeo.com"]');
      if (own) r.vrButton = (own.getAttribute('aria-label') || own.textContent || '').trim().slice(0, 30) || 'yes';
      else if (embed) r.embed = embed.src.split('?')[0];
      else r.problem = 'no video found on the page';
      return r;
    }
    v.muted = true;
    v.play().catch(() => {});
    // YouTube ads first: wait them out (up to 40 s), muted.
    for (let i = 0; i < 160 && document.querySelector('.ad-showing'); i++) await wait(250);
    for (let i = 0; i < 60 && (v = x.pickVideo() || v) && v.readyState < 2; i++) await wait(250);
    v.muted = true;
    v.play().catch(() => {});
    await wait(1500);
    // Moving? 8 s at a time, up to 3 tries: an ad ending or the player swapping videos makes the
    // time jump, which isn't a failure.
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 120 && document.querySelector('.ad-showing'); j++) await wait(250);
      v = x.pickVideo() || v;
      v.muted = true;
      if (v.paused) v.play().catch(() => {});
      const t0 = v.currentTime;
      await wait(8000);
      r.moved = +(v.currentTime - t0).toFixed(1);
      if (r.moved >= 5) break;
    }
    Object.assign(r, {
      size: v.videoWidth + 'x' + v.videoHeight,
      paused: v.paused,
      format: x.guessMode(v),
      drm: !!v.mediaKeys,
    });
    const yt = document.getElementById('movie_player');
    if (yt && yt.getAvailableQualityLevels)
      Object.assign(r, { best: yt.getAvailableQualityLevels()[0] || '', quality: yt.getPlaybackQuality() });
    r.panel = panelMsg();
    r.problem = ytError()
      ? 'site error: ' + ytError()
      : r.drm
        ? "protected (DRM): VR can't show its picture"
        : /sign in|age|person|robot/i.test(r.panel)
          ? 'needs you: ' + r.panel
          : r.moved < 5
            ? `didn't play (moved ${r.moved} s in 8 s${v.error ? ', video error ' + v.error.code : ''})`
            : '';
    return r;
  })();
}

// A page's links that may lead to a video page (same site, or a YouTube video), best first.
function videoLinks() {
  const here = location.href.split('#')[0],
    host = location.hostname;
  const seen = new Set(),
    out = [];
  for (const a of document.querySelectorAll('a[href]')) {
    const u = a.href.split('#')[0];
    if (seen.has(u) || u === here || !/^https?:/.test(u)) continue;
    let h;
    try {
      h = new URL(u).hostname;
    } catch {
      continue;
    }
    const watch = /youtube\.com\/watch\?v=/.test(u);
    if (/youtube\.com/.test(host) ? !watch : h !== host) continue;
    if (!watch && !a.querySelector('img, picture, video')) continue; // a thumbnail links to a video
    if (/\/(categories|category|tags?|login|signup|register|search|pricing|premium|account)\b/i.test(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out.slice(0, 3);
}

// Opens a page with the page script, the way the app does. Returns the page, or a problem.
async function openPage(browser, url) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(pageScript);
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(e => ({ err: e.message }));
  if (res && res.err) return { page, problem: 'did not load: ' + res.err.split('\n')[0] };
  if (res && res.status() >= 400) return { page, problem: 'did not load: HTTP ' + res.status() };
  await sleep(3000);
  return { page };
}

async function check(browser, e) {
  const { page, problem } = await openPage(browser, e.url);
  try {
    if (problem) return { problem };
    if (e.kind === 'directory') return { title: await page.title() };
    if (e.kind === 'experience') {
      await sleep(5000); // tours build their viewer after loading
      const vr = await page.evaluate(() => {
        const b = window.__xrvp.findSiteVRButton();
        return b
          ? (b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || b.className)
              .toString()
              .trim()
              .slice(0, 40)
          : '';
      });
      // Most WebXR sites show their Enter VR button only when Chrome sees a headset, which this Chrome
      // hasn't: no button here means "check it in the headset", not broken.
      return { title: await page.title(), vrButton: vr, headset: !vr };
    }
    if (e.kind === 'video') return await page.evaluate(playCheck);
    // listing: find a video on it
    const links = await page.evaluate(videoLinks);
    if (!links.length) return { problem: 'no video links found on the page' };
    let last;
    for (const link of links) {
      const p = await openPage(browser, link);
      last = p.problem
        ? { problem: p.problem }
        : await p.page.evaluate(playCheck).catch(err => ({ problem: 'check failed: ' + err.message }));
      await p.page.close().catch(() => {});
      last.video = link;
      if (!last.problem) break;
    }
    return last;
  } catch (err) {
    return { problem: 'check failed: ' + err.message.split('\n')[0] };
  } finally {
    await page.close().catch(() => {});
  }
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: !args.includes('--show'),
    args: ['--no-first-run', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--window-size=1400,900'],
  });
  const results = [];
  for (const e of entries()) {
    process.stdout.write(`${e.name} … `);
    const r = await check(browser, e);
    results.push({ ...e, ...r, ok: !r.problem });
    console.log(
      r.problem
        ? 'FAIL: ' + r.problem
        : r.headset
          ? 'check in the headset (no VR button without one)'
          : 'ok' +
            (r.size
              ? ` (${r.size}${r.best ? ', best ' + r.best : ''}, ${r.format})`
              : r.vrButton
                ? ` (VR button: ${r.vrButton})`
                : r.embed
                  ? ` (embedded player: ${r.embed})`
                  : ''),
    );
  }
  await browser.close();
  // A partial run (--only, --failed) updates the last full results instead of replacing them.
  if (only || args.includes('--failed')) {
    let prev = [];
    try {
      prev = JSON.parse(fs.readFileSync(path.join(__dirname, 'site-check.json'), 'utf8'));
    } catch {}
    const fresh = new Map(results.map(r => [r.url, r]));
    const merged = prev.map(r => fresh.get(r.url) || r);
    for (const r of results) if (!prev.some(x => x.url === r.url)) merged.push(r);
    results.splice(0, results.length, ...merged);
  }

  // The report: failures first, then everything that worked.
  const when = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const row = r =>
    `| ${r.list} | ${r.name} | ${r.kind} | ${r.problem || (r.headset ? 'check in the headset' : 'ok')} | ${[r.size, r.best && 'best ' + r.best, r.format, r.vrButton && 'VR button: ' + r.vrButton, r.embed && 'embedded player', r.video && `[video](${r.video})`].filter(Boolean).join(', ')} | [link](${r.url}) |`;
  const bad = results.filter(r => !r.ok),
    unsure = results.filter(r => r.ok && r.headset),
    good = results.filter(r => r.ok && !r.headset);
  const md = [
    `# Site check (${when})`,
    '',
    'Every site and video Framecast recommends, tried by `node scripts/site-check/run.js`: a fresh Chrome',
    "(not signed in), muted, with Framecast's page script. It checks the page side, not VR itself.",
    '',
    `**${good.length} of ${results.length} work; ${bad.length} failed; ${unsure.length} need the headset to check.** Failures come first: each needs a fix or to come off the list.`,
    '',
    '| List | Name | Kind | Result | Details | Address |',
    '|---|---|---|---|---|---|',
    ...bad.map(row),
    ...unsure.map(row),
    ...good.map(row),
    '',
  ].join('\n');
  const docs = path.join(__dirname, '..', '..', 'docs');
  fs.writeFileSync(path.join(docs, 'SITE-CHECK.md'), md);
  fs.writeFileSync(path.join(__dirname, 'site-check.json'), JSON.stringify(results, null, 2));
  console.log(
    `\n${good.length} of ${results.length} work, ${bad.length} failed, ${unsure.length} need the headset. Report: docs/SITE-CHECK.md`,
  );
})();
