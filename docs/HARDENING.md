# Hardening plan and progress

Work list from the developer review (December 2026). Each step is committed on its own, so the
work can stop and resume at any point. **To resume: read this file, do the first unchecked step,
tick it here, commit.**

Rules for every step
- Keep the app working for the current user: `XR Video Player.vbs` must start it, the extension must send videos.
- After changing `launcher.js` / `page/*.js`, restart the app (only when no VR session is running:
  the last "VR session started" in `launcher.log` must be followed by "VR session ended").
- Test, then commit with a message that names the step (e.g. "Hardening 2: ...").

## Phase 1: security and privacy (approved, in progress)

- [x] **2a. Only our extension may talk to the app.** `launcher.js` `listenForExtension` accepts any
  `chrome-extension://` origin. Allow only the IDs from `setup.js` (`extensionId()` + `STORE_IDS`).
  Test: a request with another extension's origin gets 403; ours still works.
- [x] **2b. `xrplayer://` link can't be abused by websites.** The native helper (extension) is the
  normal path now. Keep the link (fallback page uses it) but the app asks before opening a page that
  came from a link: launcher marks requests from command-line links as `untrusted`, and the app shows
  "Open <site>?" on its start page with Open / Cancel instead of going there.
  The native helper's requests stay trusted: native-host.js passes `--from-helper` to the VBS/launcher.
- [x] **7. Log less.** `launcher.log`: log site names (hostname), not full addresses; drop the
  `[page]` chatter that contains titles; keep only the last ~500 KB (trim at start).
- [x] **1. Browser security back on.** Remove `--disable-web-security`, `--disable-site-isolation-trials`,
  `--disable-features=IsolateOrigins,site-per-process` and `--test-type` from `launchOptions`.
  What needs replacing:
  - *Reading cross-site video pixels into WebGL* (inject.js uploads the video as a texture; a
    cross-origin video without CORS "taints" it → SecurityError). Plan:
    1. In inject.js, before a `<video>` loads, set `crossOrigin = 'anonymous'` (hook
       `HTMLMediaElement.prototype` src setter / `setAttribute('src')` / `<source>` and new elements),
       skipping `blob:` / `data:` / same-origin.
    2. In launcher.js, use CDP `Fetch.enable` with patterns for resourceType `Media` (and `XHR`/`Fetch`
       to media hosts used by MSE players) at the Response stage, and `Fetch.continueResponse`
       adding `Access-Control-Allow-Origin: <page origin>` (or `*`) + `Access-Control-Allow-Credentials`
       when missing. MSE players (YouTube etc.) build `blob:` video from fetch/XHR data: these are
       already same-origin for the video element, so usually no change needed there.
    3. If the texture upload still throws SecurityError, inject.js shows the existing error message.
  - *Finding videos inside cross-site iframes* (`collectVideos` reads `f.contentDocument`, blocked
    when isolation is on). Plan: inject.js already runs in every frame (evaluateOnNewDocument applies to
    all frames). Make the VR session start in the frame that owns the video: the top-frame panel
    lists videos reported by child frames via `postMessage`, and "Play in VR" asks that frame to start
    (needs `allow="xr-spatial-tracking"` on the iframe: launcher can't change it; if the site doesn't
    allow it, fall back to opening the iframe's address as the page, which is what most embeds allow).
  Test sites: YouTube watch page (MSE), DeoVR video page, Vimeo, a direct .mp4 on another site,
  a page with an embedded YouTube iframe. Each must still play in VR (headset test by the user;
  automated check: the texture upload succeeds = no SecurityError in the log).
  If a site can't work without the flags, note it here rather than turning the flags back on.

## Phase 1b: make the code easy for other developers (approved by the user, do after Phase 1)

The user asked: "make sure the app and Chrome extension are easy to read as a developer and are
broken up in an experienced-developer way so anyone can improve it quickly."

- [x] **R1. Split inject.js** (~1100 lines, one IIFE) into files by job under `page/`, joined in a fixed
  order by the launcher (no bundler): format detection, WebGL renderer, VR menu drawing and hit-testing,
  VR session and input, page panel, site helpers (robot check, site VR button, embedded players).
  Keep the `window.__xrvp` exports that tests use.
- [x] **R2. Split launcher.js** into `app/` modules: single instance and local ports, Chrome launch and
  page setup, app actions (buttons), SteamVR helpers, logging. `launcher.js` stays the short entry point.
- [x] **R3. Folders:** `app/` (Node side), `page/` (runs in web pages), `extension/` (was `chrome-extension/`;
  keep the manifest key), `scripts/` (build, store images), `tests/`, `docs/`. Update setup.js,
  build-release.js, README, uninstall.ps1 and the VBS. The user must re-load the extension folder once: say so.
- [x] **R4. docs/ARCHITECTURE.md:** a diagram of the flow (extension → native helper or local port →
  launcher → app's Chrome → page script → WebXR → SteamVR), what each file does, how to run, test and
  release. Plus CONTRIBUTING.md: setup, code style, testing in a headset, making a release.
- [x] **R5. Tests in the repo** (`npm test`): format detection, menu hit-test, rotation, extension decisions,
  robot check, confirm page, readable reload and the embedded-player button (the scratch scripts used
  so far), plus an ESLint config.

## Design hand-off (asked by the user)

- [x] **D1. Package for Claude Design:** `design/` kit with screenshots of every screen (start page, in-page panel, VR menu, VR help, extension pages, confirm and welcome boxes), the UI source files, and DESIGN-BRIEF.md asking for an Apple "Liquid Glass" (iOS 26 / visionOS-style) redesign of the app and extension, with VR readability limits. Zip: `dist/XR-Video-Player-design-kit.zip`.

## Phase 2: other developer concerns (approved by the user on 2026-12-03; do after Phase 1b)

Order: 6 (tests + CI = the integ environment), 10 (integ / staging / production, added by the user on 2026-12-03), 9 (error reports, added by the user on 2026-12-03), 4 (update check, per channel), 3 (real .exe; code signing stays the user's decision: it costs money), 8, then 5 only if needed.

- [x] 3. Replace `XR Video Player.vbs` with a real `XR Video Player.exe` (Node single-executable app); optional code signing (user's decision: costs money).
- [x] 4. "Update available" check against GitHub Releases on start.
- [x] 6. Save the test scripts in `tests/` + GitHub Actions on windows-latest; headset checklist in `docs/`.
- [ ] 5. Only if Chrome updates keep breaking things: bundle a fixed browser.
- [x] 8. SteamVR desktop view without Python, or drop it. Store listing: say Windows only.
- [x] 9. **Error reports → GitHub → Claude review on request** (the user's ask: errors are logged, sent to
  GitHub, and reviewed by Claude only when the user asks; each review says what the error is and which
  direction to go). Self-standing: no server, no token in the app, works after the repo is cloned anywhere.
  - **9a. Capture.** One module `app/errors.js` (or `error-report.js` before R2) records every failure as one
    JSON line in `%LOCALAPPDATA%\XRVideoPlayer\errors.jsonl`: time, app + extension + Chrome + Node version,
    where (launcher, page script, VR session, native helper, extension), message, stack, and a fingerprint
    (hash of message + top stack frame) so repeats group together. Sources: `uncaughtException`,
    `unhandledRejection`, puppeteer `pageerror`/`console.error` from our own scripts only, VR session start
    failures and SecurityErrors in inject.js (sent through `__xrvpLog`), native-helper failures, the
    extension's "app not found". Same privacy rules as the log: site names only, no full URLs, no video
    titles, the Windows user name replaced by `<user>` in paths. Capped (e.g. 200 entries, oldest dropped).
  - **9b. Send (the person decides).** When a new kind of error happens, the home page shows a small
    "Something went wrong: Report it" notice; there is also a "Report a problem" button under Help. It opens
    a pre-filled GitHub issue in the person's own browser (`/issues/new?template=error-report.yml&title=...&body=...`)
    showing exactly what will be sent; they press Submit (needs a free GitHub account). Nothing is sent
    automatically and the app holds no GitHub token. Fallback for long reports: "Copy report" + open the
    page, or save `error-report.txt` to attach. Repo files: `.github/ISSUE_TEMPLATE/error-report.yml`
    (fields: what you were doing, headset, the pasted report) which adds the label `error-report`.
  - **9c. Review when asked.** `docs/ERROR-TRIAGE.md` is a self-contained instruction file, and
    `.claude/skills/review-errors/SKILL.md` makes it runnable as `/review-errors`. When the user says
    "review the error reports" Claude: lists open issues with label `error-report` and no `triaged` label
    (`gh issue list`), groups them by fingerprint, finds the code involved, and for each group writes back
    **What happened** (plain words), **Likely cause** (file:line, how sure), **Suggested direction** (2-3
    options, one recommended, rough size), **How many people / which versions**. It posts that as a comment
    on each issue, adds `triaged`, and writes a summary table to `docs/ERROR-REVIEW.md` for the user.
    Nothing gets fixed until the user picks a direction; then the normal plan → fix → test → commit flow.
  - **9e. Channel.** Every report says which channel it came from (dev / integ / beta / production), so staging bugs are fixed before release.
  - **9d. Test.** Throw a fake error in the launcher and in a page, check `errors.jsonl` (no private data),
    the notice, the pre-filled issue page (don't submit), and run the review against a sample issue.
- [x] 10. **Integ, staging, production** (the user's ask, also to learn the right way at small scale).
  There are no servers, so the environments are *release channels*: where a build is tested, and who gets it.
  Rules: `main` is always releasable; work happens on short branches merged by pull request; a build is
  made **once** and the same files are promoted (never rebuilt between staging and production); versions
  follow semver (`1.2.0`, betas `1.2.0-beta.1`).
  - **10a. Dev (local).** Run from source, extension loaded unpacked. Already how it works today.
  - **10b. Integ.** GitHub Actions on every pull request and push to `main` (windows-latest): ESLint,
    `npm test`, a headless smoke test (launcher starts, page script loads, VR menu draws, extension
    decisions), then `build-release.js`. The ZIPs are kept as workflow artifacts for 14 days. A red check
    blocks the merge (branch protection on `main`, which the user turns on in GitHub settings).
  - **10c. Staging = Beta.** Pushing a tag `v1.2.0-beta.1` builds and publishes a GitHub **pre-release**,
    and the extension goes to a separate store item "XR Video Player (Beta)", visibility private or
    unlisted, for the user and a few testers. Runs the headset checklist (`docs/`) before promotion.
  - **10d. Production.** Promote: tag `v1.2.0` on the same commit, the workflow copies the beta's files to
    a normal ("latest") GitHub release, and the same extension ZIP is uploaded to the public store item.
    Rollback: point people to the previous release; the store can't roll back, so re-upload the previous
    code with a higher version number. Store uploads stay manual at first (the user's account); automate
    later only if it gets tedious.
  - **10e. Beta and production side by side on one PC.** One `channel.json` written into each build sets:
    app name ("XR Video Player Beta"), data folder (`XRVideoPlayer-Beta`), port (47810 / 47811), native host
    name (`com.xrvideoplayer.launcher` / `.beta`), link scheme (`xrplayer:` / `xrplayer-beta:`), allowed
    extension IDs, uninstall entry, shortcuts, and an orange "BETA" mark on the home page and icon.
    setup.js, uninstall.ps1, launcher and extension read it instead of hard-coded values.
  - **10f. Docs.** `docs/RELEASING.md`: the flow above as a checklist, with a diagram, written to teach.
- [ ] 11. **Community ratings for videos: GitHub votes** (user's idea; approach chosen 2026-12-03: option (a),
  no server. Rejected: (b) Cloudflare Worker backend, (c) curated only.)
  - **11a. One Discussion per video.** Turn on GitHub Discussions; add a category "Videos" (announcement-style, so
    only maintainers start threads). Each thread = one video: title, link, format, thumbnail. A "Suggest a video"
    discussion form lets people propose new ones; Claude/the maintainer promotes good ones.
  - **11b. A vote = the thread's upvote** (Discussions' built-in ▲). Needs a free GitHub account; one vote per
    person is enforced by GitHub, so no abuse handling of our own.
  - **11c. Nightly totals.** `.github/workflows/ratings.yml` (cron, daily) reads upvote counts via the GraphQL
    API with the built-in `GITHUB_TOKEN` and commits `ratings.json` (`[{id, title, url, fmt, votes}]`).
  - **11d. The app reads it.** It downloads `ratings.json` from raw.githubusercontent.com (cached a day, the
    bundled copy is the fallback offline). Home "Most liked" row + page sorted by votes; a video needs ≥ 5 votes
    to appear, else it falls back to the hand-picked list.
  - **11e. Voting from the app.** On a listed video's page the panel shows "👍 412 · Like on GitHub", which opens
    the thread in your normal browser (PC). Nothing is sent from the app itself, so no privacy change.
  - **11f. Tests.** ratings.json schema check in CI; the app falls back cleanly when the download fails.
  - Prototype shows this (Most liked page, vote counts, Like on GitHub button).

## Log
- Step 1 done: switches removed; video-access.js adds CORS headers to media responses only for the opened page's origin (tested: cross-site mp4 readable after reload, embedded third-party frame refused); inject.js makeReadable() reloads a cross-site video in readable mode inside VR; embedded cross-site players get "Open the embedded video". YouTube (MSE) needs nothing. Not yet verified: Vimeo and DeoVR in the headset (user test).
- 2026-12-03: plan written; Phase 1 approved by the user.
- D1 done: `node design/make-kit.js` renders design/screens/ from the real code and zips dist/XR-Video-Player-design-kit.zip (brief, screens, UI source, store images). Next: Phase 1b, step R1.
- D2 done (2026-12-03): Claude Design canvas with 8 boards (design system, home, player, in-page panel, VR menu, extension loading, extension, VR help) at https://claude.ai/artifact/SZ3PzmFgkJf9BMisCQwCBA ; source in `design/canvas/project/`. Waiting for the user's review; then build the approved look into the code.
- D3 (2026-12-03): clickable prototype `design/prototype/index.html` (https://claude.ai/artifact/WJ19Kz77VSeatu5UP66LSH). User feedback so far: Apple-like glass over colourful backgrounds; less text; "less is more" (few items per page, easy "See all"); extension via Chrome Web Store only (no developer mode); VR menu 6 buttons + grouped More. The prototype is the reference when building the new UI. Later feedback: the background takes the colours of the site/video you're on (blurred; from the site's theme colour/icon or a tiny video frame grab), and with no site it is plain Chrome grey #202124; ✕ asks "App home or Chrome browser" (where you came from is highlighted); Help is a right-side slide-out tab; the format can be changed from the extension before sending (card with Change format, countdown pauses on hover, right-click "Open in XR Video Player as ▸"). Headset controls fade after 4 s of playing and come back when you point; Help/More/Leave close when you click anywhere else (no ✕). Pages with no video: extension opens app home; panel has ⌂ always and leads with App home when there's no video.
- D4 (2026-12-03): prototype covers the gap list. Simulate picker (ad / video fails / SteamVR not running / app not running). Headset: Skip ad (A, after 5 s); quality (Auto = highest); subtitles; speed; lying down; cinema room (screen videos); next video (L stick click) + "Up next in 5" with Cancel; drag to scrub; error card (Try again = A / Report a problem → pre-filled GitHub issue / Leave VR); first-time 3-step walkthrough. More's actions each have a controller shortcut: hold grip + A subtitles, B quality, X lying down, Y cinema, L stick speed, R stick transparency, R click shortcut labels. Shortcut labels switch and a Transparency setting (Off/Low/Medium/High) live in More, not Help. App: protected (DRM) sites say why Play in VR is missing; headset-not-ready card + "Start SteamVR" prompt; Continue watching row + History page; Favourites (♡ on tiles and the panel); Settings (format default auto/ask/flat, shortcut labels, left-handed swap, walkthrough again, Normal/Beta channel, error log on/off + folder, uninstall with confirm); extension works in Chrome and Edge.
- D5 (2026-12-03): ratings = GitHub votes (step 11, option a). Menu buttons stay as designed: tap = help (left also shows the player), hold 1 s = leave (left → Chrome, right → app home); the user likes the long press. Shortcut labels: none on the first-time walkthrough; kept on Skip ad (A), Try again (A) and Up next (L click).
- D6 (2026-12-03): the user approved the prototype as the first version (artifact version 1796332529-586f, commit bdcbdea). Build the new UI from it. Further design changes go into the prototype first.
- 2026-12-03: usability test script (5 testers, 10 tasks, form, notes + how to sum up): https://claude.ai/artifact/WV9Kw4spBgXHGjzGAdTKYj. Results come back to Claude → prototype first, then the build. Parked by the user on 2026-12-03 ("table this"); run it later.
- R1 done: inject.js → page/ (begin, formats, videos, math, renderer, vr-menu, vr-session, panel, end); page/index.js joins them in order into one function (they share one scope, so no code changes). Proof: the joined script equals the old inject.js apart from the 2 header lines per file, and in headless Chrome the old and new give the same exports, formats, menu/help pixels and page panel. launcher.js, design/make-kit.js and store/make-images.js load it with require('./page')(). Site helpers stay inside panel.js for now (they use the panel's variables); split further only with tests (R5). Next: R2.
- R2 done: launcher.js (383 → 40 lines) → app/ paths, log, requests, instance, browser, actions, steamvr, windows. Checked: every module loads; link checking gives identical results to the old code on 10 cases (incl. file:, javascript:, xrplayer:// home/video, bad t); real start in Chrome (start page opens, VR allowed, video reading set up), a second launch hands over, closing removes instance.json. Next: R3 (folders).
- R3 done: folders are app/ (Node side + setup, native helper, start.html, uninstaller, icon), page/, extension/ (was chrome-extension/; same manifest key, so same ID), scripts/ (build-release, make-bookmarks, make-store-images); top level keeps only what a person opens. setup.js now registers app/native-host.bat + app/com…json and removes the old top-level copies; it re-runs by itself on the next start (the stamp check sees app/native-host.bat missing). Checked: re-registration (registry points into app/), extension helper → running app, start via the VBS, close, release ZIP layout (no scripts/store/design/docs), store ZIP unchanged, uninstall.ps1 parses and resolves the app folder. USER: re-load the extension once from the new extension/ folder (chrome://extensions → Load unpacked); store installs are unaffected. Next: R4.
- R4 done: docs/ARCHITECTURE.md (Mermaid diagram GitHub draws, the journey of one extension click, every file, data on the PC, safety rules, glossary) and CONTRIBUTING.md (setup, where to change what, code style, hand checks + headset checklist, release steps, PR rules); linked from the README. Every file and function they name was checked against the code. Next: R5 (npm test + ESLint), which also replaces the hand checks in CONTRIBUTING.
- R5 done: `npm test` (Node's own test runner, tests/) = 27 tests: links (requests), log keeps site names only, extension ID, page script joins and parses, extension decisions (main video vs ad/preview/loop, video-page addresses, best file + time, page fallback, home, right-click link, launch tab when the app is closed; run with a pretend `chrome`), one app at a time + extension port (wrong secret, websites and other extensions refused, ours accepted; temp data folder via LOCALAPPDATA + XRVP_LOG), and in hidden Chrome: format guess by words/shape and by picture (SBS 2:1 → 180sbs, SBS 16:9 → sbs3d, TB square → 360tb, plain → flat; Format button order), menu pointing (every button, the seek bar, panel hit-test), drawing the right way up and Rotate, the Play in VR panel (no video / embedded player / robot check → Open in my Chrome), the start page's Open-this-link card. Browser tests skip without Chrome. `npm run lint` = ESLint 9 (eslint.config.js) + scripts/lint-page.js, which checks the page script joined (it found guessMode listed twice in page/end.js: fixed). eslint is a dev dependency: the release build already leaves dev dependencies out. Small code changes for testing: instance.js returns the extension server (server.extension) and exports listenForExtension; log.js honours XRVP_LOG. Next: Phase 2 step 6 (CI runs these on GitHub).
- Step 6 done: .github/workflows/ci.yml ("Checks") on windows-latest for every push to main, every pull request, and by hand (workflow_dispatch): npm ci, npm run lint, npm test, npm run build; the two release ZIPs are kept 14 days as the run's artifact (this is the integ build for step 10). Browser tests fail instead of skipping when CI is set. Read-only permissions; a newer push cancels an older run on the same branch. Headset checklist moved to docs/HEADSET-CHECKLIST.md; .github/pull_request_template.md asks for tests + the checklist. .github/ and eslint.config.js are kept out of the release ZIP. First run (e681993) passed every step, ~36 MB artifact. Next: step 10 (integ / staging / production).
- Step 10 done: app/channel.js (production / beta) read from channel.json, which the build writes; no file = production (running from source). It sets name, data folder (XRVideoPlayer / XRVideoPlayer-Beta), extension port (47810 / 47811), helper name (com.xrvideoplayer.launcher / .beta), link type (xrplayer / xrplayer-beta), Installed apps key, store IDs (moved from setup.js). Used by paths, instance, setup, native-host, browser (window.__xrvpChannel -> orange BETA mark + title on the home page), windows/focus-chrome.ps1 (finds the app window by its own profile folder), uninstall.ps1 (reads channel.json; names kept in step by a test). The extension reads extension/channel.js (importScripts / script tag); the build writes the Beta's values, name "Open in XR Video Player (Beta)", version 1.6.0.N, port 47811 and a Beta public key (fixed unpacked ID lfmfgbjhpeajhaikhgeeandapfjnhmmc; the store item gets its own ID). build-release.js: --channel, --version (package.json's version, or version-beta.N for the Beta). .github/workflows/release.yml: tag vX-beta.N on main -> lint, tests, build Beta + normal app once, GitHub pre-release with all four ZIPs; tag vX on the same commit -> the normal app's ZIPs downloaded from that beta and published as latest (not rebuilt); no beta on the commit = fails. CI also builds the Beta. docs/RELEASING.md teaches the flow (diagram, rules, side-by-side table, step by step, rollback). 32 tests pass (5 new in tests/channel.test.js). Checked: both builds report their channel/port/extension ID; PowerShell scripts parse. Not done: an orange icon for the Beta (only the home page mark); branch protection on main (USER: GitHub -> Settings -> Branches -> require the Checks); store items stay manual. First staging release: tag v1.0.0-beta.1 (cb98857) ran the Release workflow green and published the pre-release with 4 ZIPs (Beta app 37 MB, normal app 37 MB, both store extensions). Promotion (tag v1.0.0) not tried yet: the user decides after testing the Beta. Next: step 9 (error reports).
- Step 9 done: app/errors.js keeps failures in errors.jsonl (DATA folder, newest 200): time, where, name, message, stack, app/Chrome/Node/Windows versions, channel label (dev = from source, integ = Checks build via XRVP_BUILD, beta, production; app/channel.js channelLabel) and a fingerprint (where + message without numbers + first stack frame's file:line). Scrubbed: URLs -> site names (log.siteOnly), user folder -> <user-folder> (also / and %20 forms), user name -> <user>. Sources: uncaughtException (records, exits as before), unhandledRejection (records, logs, no longer crashes the app), main() failure, setup, page setup, open link, native helper spawn, and from the page script via __xrvpError: starting VR and VR video upload (expected problems are skipped: no headset found, site's VR already running; SecurityError after readable retry is a site limit and not reported). Home page: "Something went wrong" notice (newest unhandled kind, count, other kinds) with Report it (opens /issues/new?template=error-report.yml&title&report in the person's own Chrome, then marks the kind handled), Copy report, Dismiss; plus Report a problem under the tips. .github/ISSUE_TEMPLATE/error-report.yml (doing, headset, report; label error-report). docs/ERROR-TRIAGE.md (how it works + Claude's review steps: gh issue list, group by fingerprint, cause file:line, 2-3 directions with one recommended, comment + triaged label, docs/ERROR-REVIEW.md summary, stop for the owner's choice) and .claude/skills/review-errors/SKILL.md. PRIVACY.md and ARCHITECTURE updated; also fixed the home page's outdated "security turned off" sentence. 40 tests pass (6 new in tests/errors.test.js, 2 browser tests for the notice). Not done: the extension's own "app not found" (it can't write to the PC; launch.html already explains it). USER: create the labels error-report and triaged on GitHub (Issues -> Labels) so reports are labelled. Next: step 4 (update check).
- Step 4 done: app/updates.js asks GitHub's public releases API (no token; User-Agent xr-video-player-update-check; 6 s timeout) when the home page opens, at most every 12 hours (cached in update-check.json with the version it was asked for). The normal app is offered newer normal releases only; the Beta newer Betas and releases (semver compare: 1.2.0 > 1.2.0-beta.N, beta.10 > beta.9; drafts and odd tags ignored). dev and integ copies don't check. Home page: "Update available: X (you have Y)" with Download (opens the release page in the person's own Chrome; only github.com URLs) and Skip this version; a version line under the tips with Update check on/off. Nothing is downloaded or installed by the app. setup.js now also re-points an existing Desktop shortcut when the folder changes (unzipping a new version), so it doesn't point at a deleted folder. PRIVACY.md (update check paragraph), ARCHITECTURE, RELEASING updated. 46 tests (5 new in tests/updates.test.js, 1 browser test). Checked against the real releases: a Beta older than v1.0.0-beta.1 is offered it; the normal app is offered nothing (no normal release yet). Next: step 3 (.exe).
- Step 3 done: release ZIPs start from `<channel name>.exe`, a Node single executable application (Node 20 SEA) made by scripts/make-exe.js: copy of the build's node.exe, old signature dropped and icon + file details (name, version, MIT) set with resedit, app/starter.js injected with postject (both dev dependencies; postject prints a harmless "Relocation corrupted" note), PE subsystem patched console -> Windows so no console window. starter.js loads the files next to the exe with createRequire: launcher.js (default), app/native-host.js (--native-host), or --selftest (JSON: SEA, version, channel, puppeteer-core loads, page script joins). setup.js detects the exe (node:sea isSea) and points the shortcuts, the xrplayer link, Installed apps icon and native-host.bat ("exe" --native-host) at it; no node-path.txt then. native-host.js starts the exe with --trusted <link>. uninstall.ps1 also closes processes whose exe is in the app folder. The ZIP no longer has node\ or the VBS (NODE-LICENSE.txt at the top instead); from source nothing changes (VBS + PC's Node). build-release runs the self-check and fails the build if it fails, so GitHub Checks test the exe on every change. Tried for real with a Beta ZIP in a scratch folder: first-run setup, registry and shortcut point at the exe, home page + update check, extension helper message -> exe -> running app opened the link and tried VR (no headset: correctly not recorded as an error); the normal app's registration untouched; then everything the test Beta added was removed. Not done: code signing (costs money; SmartScreen shows "unknown publisher" until then, README says More info -> Run anyway). Next: step 8 (SteamVR desktop view without Python, or drop it; store listing says Windows only).
- Step 8 done: kept the feature, dropped Python. SteamVR's own vrcmd.exe (already used for --hidedashboard; found via the OpenXR runtime or Steam's default folder) has --showdashboard <overlay key>, which calls the same IVROverlay::ShowDashboard the Python script did (its built-in text: "ShowDashboard( %s )"). app/steamvr.js now runs `vrcmd --showdashboard system.desktop.1` (the key the old script found every time in launcher.log). Removed app/steamvr-desktop.py, the py/ copy in the release build and the pip instructions (README, CONTRIBUTING); a test keeps Python out of app/. Store listing: says Windows (10/11) + SteamVR only in the first line and the requirements paragraph (the manifest description already said Windows). Not checked in the headset: it was disconnected (vrcmd: VRInitError_Driver_WirelessHmdNotConnected); added to the headset checklist. USER: the py\ folder in your copy is no longer used and can be deleted. Phase 2 left: step 5 (bundle a fixed browser) only if Chrome updates keep breaking things; step 11 (GitHub votes); the new UI from prototype v1.
  Controller map to build in inject.js (WebXR xr-standard gamepad: 0 trigger, 1 grip, 3 stick click, 4 A/X, 5 B/Y): right A = play/pause, right B = next format, left X = Room, left Y = Passthrough, left stick ←→ = back/forward 10 s, left stick ↑↓ = volume, right stick ↑↓ = size, right stick ←→ = 3D depth (closer/farther; 3D only), turning/tilting the view moves to grip-grab-and-drag (stick turning removed, user's choice 2026-12-03), right stick click = face front, hold right stick click = rotate 90°, trigger = press / show menu, grip + move = grab. Show a toast for each ("Y · Passthrough on") and the chips on the menu buttons. Check the Steam Frame controller's real button layout in the headset before finalising. The user's controllers each have a menu button: LEFT menu tap = player controls + Help (tap again hides both), hold 1 s = leave VR to Chrome; RIGHT menu tap = Help only (toggle), hold 1 s = leave VR to the app home. Show "Keep holding to go to …" after 0.3 s. Help has a remembered switch "Show controller shortcuts on buttons" (the A/B/X/Y/stick chips), on by default. Menu/system buttons may not reach WebXR (SteamVR can keep them for itself): log every gamepad button index pressed in a test session to find them; if they are not reported, fall back to a long-press of B for Help.
