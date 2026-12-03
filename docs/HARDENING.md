# Hardening plan and progress

Work list from the developer review (December 2026). Each step is committed on its own, so the
work can stop and resume at any point. **To resume: read this file, do the first unchecked step,
tick it here, commit.**

Rules for every step
- Keep the app working for the current user: `XR Video Player.vbs` must start it, the extension must send videos.
- After changing `launcher.js` / `inject.js`, restart the app (only when no VR session is running:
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
- [ ] **1. Browser security back on.** Remove `--disable-web-security`, `--disable-site-isolation-trials`,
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

## Phase 2 (not approved yet; ask the user first)

- [ ] 3. Replace `XR Video Player.vbs` with a real `XR Video Player.exe` (Node single-executable app); optional code signing (user's decision: costs money).
- [ ] 4. "Update available" check against GitHub Releases on start.
- [ ] 6. Save the test scripts in `tests/` + GitHub Actions on windows-latest; headset checklist in `docs/`.
- [ ] 5. Only if Chrome updates keep breaking things: bundle a fixed browser.
- [ ] 8. SteamVR desktop view without Python, or drop it. Store listing: say Windows only.

## Log
- Step 1 in progress: flags removed in launchOptions; video-access.js adds CORS headers to Media responses for the opened page's origin; inject.js makeReadable() reloads a cross-site video in CORS mode when the VR upload hits SecurityError; start.html loads direct videos with crossOrigin. Still to do: cross-site iframe embeds (open the embed page), then test on real sites.
- 2026-12-03: plan written; Phase 1 approved by the user.
