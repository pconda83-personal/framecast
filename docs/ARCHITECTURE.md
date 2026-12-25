# How Framecast works

Framecast plays web videos in a VR headset (SteamVR on Windows). It has two halves:

- **The Chrome extension** (`extension/`): a button in your own Chrome that sends the video you are watching.
- **The app** (`launcher.js`, `app/`, `page/`): a Windows program that opens its own Chrome window,
  adds a "Cast in VR" panel to every page, and shows the video in the headset through **WebXR**
  (the browser's built-in VR support), which SteamVR displays.

There is no server of our own (only the small like counter) and no build step: plain JavaScript, run by Node.js, and a Chrome driven with
[puppeteer-core](https://pptr.dev).

## The big picture

Read it left to right: you press the button in your Chrome, the app on your PC opens the video in its own
Chrome window, and that window shows it in the headset. The only things on the internet are GitHub (new
versions) and the like counter; both are optional and carry no personal details.

```mermaid
flowchart LR
  subgraph YOU["① Your Chrome"]
    EXT["Extension<br/>extension/background.js"]
  end
  subgraph PC["② The app on this PC (Windows)"]
    HOST["Extension helper<br/>app/native-host.js<br/>starts the app if it is closed"]
    APP["App<br/>launcher.js + app/"]
    WIN["The app's own Chrome window<br/>separate profile, driven by puppeteer"]
    PAGE["Page script<br/>page/*.js<br/>finds the video, draws VR"]
  end
  VR["③ SteamVR + headset"]
  subgraph NET["Internet (optional)"]
    GH["GitHub Releases<br/>is there a newer version?"]
    LIKES["Like counter<br/>cloud/likes (Cloudflare)"]
  end

  EXT -- "app open:<br/>127.0.0.1:47810 /open" --> APP
  EXT -- "app closed:<br/>native messaging" --> HOST
  HOST -- "starts it" --> APP
  APP -- "opens pages,<br/>adds the page script" --> WIN
  WIN --> PAGE
  PAGE -- "WebXR" --> VR
  PAGE -- "buttons: __xrvpApp()" --> APP
  APP -. "every 12 h" .-> GH
  APP -. "likes, Top likes" .-> LIKES
```

### One click, step by step

The same `#ref` (four letters) is written in the extension's log and the app's `launcher.log` for every
click, so you can follow one click through both. The end-to-end test (`tests/e2e.test.js`) checks exactly
this path.

```mermaid
sequenceDiagram
  autonumber
  actor You
  participant EXT as Extension
  participant APP as App (127.0.0.1:47810)
  participant WIN as App's Chrome window
  participant VR as Headset

  You->>EXT: press the toolbar button
  EXT->>EXT: pause the page's video, note the time (#ref)
  EXT->>APP: POST /open (page, time, #ref)
  APP-->>EXT: ok
  APP->>WIN: open the page (browser bar)
  WIN->>WIN: find the video and its format, 5-second countdown (Settings: 3 to 30)
  WIN->>VR: start WebXR, the video paused until you play it
```

If the app answers anything but `ok`, another program has the port, so the extension uses the helper
instead. If the versions differ (`PROTOCOL` in `background.js` and `app/instance.js`), the app logs it.

### How a change gets to people

```mermaid
flowchart LR
  CODE["A change<br/>pushed to main"] --> CHECKS["Checks<br/>.github/workflows/ci.yml<br/>lint + every test, end-to-end too"]
  CHECKS --> TAG{"Version tag?"}
  TAG -- "v1.2.0-beta.1" --> BETA["Beta pre-release<br/>release.yml: 4 ZIPs"]
  TAG -- "v1.2.0" --> PROD["Normal release"]
  BETA --> USERS["App and extension see it<br/>and say 'Framecast X is out'"]
  PROD --> USERS
  DAILY["Every morning<br/>chrome-check.yml"] -- "all tests on the newest Chrome + Chrome Beta" --> ISSUE["Fails: a GitHub issue<br/>Passes again: closed"]
```

## What happens when you click the extension

1. **The extension looks at the page** (`extension/background.js`, `findVideo`): it lists every video in every
   frame and picks the real one (not an ad, preview or background loop). It takes the best-quality file and
   where you were in it; on sites like YouTube it sends the page instead.
2. **It sends that to the app** (`send`):
   - If the app is open, it posts to `http://127.0.0.1:47810/open` (`app/instance.js`, `listenForExtension`).
     Only our extension's ID is accepted there, so websites can't use it.
   - If the app is closed, Chrome starts the **extension helper** (`app/native-host.bat` → `app/native-host.js`)
     through "native messaging", and the helper starts the app with the request and `--trusted`.
   - If neither works, a tab (`extension/launch.html`) explains how to start the app.
3. **The app checks the request** (`app/requests.js`): only http/https addresses; times and titles are cleaned up.
   Links that did not come from our extension (an `framecast://` link on a website) are shown first and wait for
   you to click Open.
4. **The app opens it** in its own Chrome window (`app/browser.js`, `openRequest`): a video file plays on the app
   home page (`app/start.html`); a web page opens as it is.
5. **The page script finds the video and starts VR** (`page/`): it works out the format (flat, 3D, 180°, 360°),
   and the app presses Cast in VR for you once the video is ready (`autoStartVR`), because Chrome only starts VR
   after a real click or key press.
6. **In the headset** (`page/vr-session.js`): the video is drawn every frame by WebGL (`page/renderer.js`) as a
   screen or a sphere; the controllers point at a menu drawn on a canvas (`page/vr-menu.js`).

## Where things are

| Path | What it is |
|---|---|
| `Framecast.exe` | Release ZIPs only: Node.js with `app/starter.js` built in (made by `scripts/make-exe.js`). What the shortcuts, the `framecast://` link and the extension helper run |
| `Framecast.vbs` | Running from source: starts `launcher.js` with the PC's Node.js, without a console window (not in release ZIPs) |
| `launcher.js` | The app's entry point: single instance, first-run setup, start Chrome. Short on purpose |
| `Uninstall Framecast.bat` | Runs `app/uninstall.ps1` |
| `app/channel.js` | Normal app or Beta (from `channel.json`, written by the build): name, data folder, port, helper, link type. See `docs/RELEASING.md` |
| `app/errors.js` | Error reports: keeps failures in `errors.jsonl` (private details removed), the home page's "Report it" opens a filled-in email to support (`extension/report.html`). See `docs/ERROR-TRIAGE.md` |
| `app/updates.js` | "Update available": asks GitHub Releases (at most every 12 hours) for a newer version of this channel; the home page links to it |
| `app/starter.js` | What the exe runs: the app (`launcher.js`), the extension helper (`--native-host`) or a self-check (`--selftest`) |
| `app/paths.js` | Where things are: app folder, data folder, Chrome's location |
| `app/log.js` | `launcher.log`: site names only, never full addresses; kept small |
| `app/requests.js` | Checks every link passed in (http/https only) |
| `app/instance.js` | One app at a time: a second launch hands its link to the running one (random port + secret). Also the fixed port for the extension |
| `app/browser.js` | Starts the app's Chrome, adds the page script and the app's functions to every page, opens links, starts VR automatically |
| `app/actions.js` | The app's buttons (`window.__xrvpApp(action)`): home, back to Chrome, open in your Chrome, close, SteamVR menu, library, next/previous |
| `app/library.js` | `library.json`: favourites, likes, History, settings, adult-site settings (PIN as a hash) and marks; the "up next" list in memory |
| `app/video-key.js` | One key per video from any of its links, and "is this title the same video?" (used by the app and the home page) |
| `app/thumbs.js` | Tile pictures: a small screenshot of each page you open (its video, or the whole page), kept on this PC |
| `app/likes.js` | Sends likes to the anonymous like counter (`cloud/likes`) and reads the most liked for Top likes; online at framecast-likes.pconda83.workers.dev |
| `app/blocked.js` | Moderation: the sites and words never shared or listed, as codes (see `docs/MODERATION.md`). The counter has a copy |
| `app/migrate.js` | Moves an old XR Video Player install's data over once (see `docs/history/RENAME.md`) |
| `app/steamvr.js` | Show the SteamVR desktop view in the headset, or close the SteamVR menu (with SteamVR's own `vrcmd.exe`) |
| `app/steamvr-log.js` | Copies SteamVR's own log lines about a VR start into `launcher.log` (`[steamvr]`) and names the problem when SteamVR takes the view away. See `docs/VR-LOG.md` |
| `app/room-colour.js` | Passthrough without restarting VR: while your room shows, sets SteamVR's Chroma Key for Chrome (your room shows where the player draws green), and puts it back after |
| `app/one-browser.js` | Two browsers can cast, and SteamVR drops the picture of the one that connected last: just before VR starts, moves the other one behind |
| `app/background.js` | Framecast without a window (`--quiet`): casting from your own Chrome while Framecast is closed. The same app minus its browser; opening Framecast replaces it |
| `app/autostart.js` | Starts that with Windows (Settings → Ready in the background, off by default) |
| `app/windows.js` + `app/focus-chrome.ps1` | Clipboard and bringing windows to the front |
| `app/video-access.js` | Lets the VR view read a video from another site (adds a permission header to video downloads only, for the page you opened) |
| `app/setup.js` | First run, for your Windows account only: extension helper, `framecast://` link, shortcuts, the Installed apps entry. Runs again if the folder moves |
| `app/native-host.js` | The extension helper (Chrome starts it through `app/native-host.bat`, which setup writes) |
| `app/start.html` + `app/vr-videos.js` | The app home page and its lists of VR sites and videos |
| `app/uninstall.ps1` | Removes everything setup added |
| `page/index.js` | Joins the page script's parts, in order, into one function (they share one scope) |
| `page/formats.js` | The formats (`MODES`) and working out which one a video is |
| `page/videos.js` | Finding the video on the page (also one a site draws itself, off the page); a site's own VR button; the sites whose player Framecast takes over (DeoVR, AirPano videos) |
| `page/math.js` | 3D math and pointing at panels |
| `page/renderer.js` | WebGL: the video as a screen or a 180°/360° sphere |
| `page/controllers.js` | Your controllers, drawn in VR: the Steam Frame model, or simple shapes without it |
| `app/controller-models.js` | Reads the Steam Frame controller models from your SteamVR install for the page |
| `page/vr-menu.js` | The menu (with the Framecast logo), the format list and the labels beside the controller buttons |
| `page/vr-log.js` | The VR player's log: start, visibility, timing each second, video stalls, a summary at the end. See `docs/VR-LOG.md` |
| `page/ads.js` | Skips a YouTube ad as soon as YouTube shows its Skip button (the app presses it: `skipad`; in your own Chrome during VR, `skipadhere`) |
| `page/captions.js` | Subtitles in VR: the site's subtitles drawn under the picture; More → Subtitles flips the site's own switch |
| `page/quality.js` | Asks YouTube for its best quality while in VR |
| `page/recover.js` | When the site's player dies in VR (YouTube's "Something went wrong"), opens the page again at that moment and restarts VR (the `reopen` action) |
| `page/steady.js` | The video waits, paused, until VR runs smoothly, so the start doesn't flicker |
| `page/quiet.js` | On the headset itself, the page stops drawing while you watch in VR |
| `page/vr-session.js` | Starting VR, controllers, the frame loop |
| `page/bar.js` | The browser bar on every page in the Framecast Browser: Back, Forward, Reload, the address, App home, how far the page has got, and the two-browsers tip |
| `page/steps.js` | What to do when a page can't be cast: the next fix, what was tried, other ways, and where each happens |
| `page/needs.js` | What a page needs that only your own Chrome can do: a robot check, signing in, your age, a protected video |
| `page/no-vr.js` | Why VR didn't start, in words for the panel |
| `page/panel.js` | The Cast in VR panel on the page, and site helpers (embedded players) |
| `extension/` | The Chrome extension (Manifest V3): `background.js` sends the page you're on to the app (see `extension/README.md`), `launch.html` is the fallback tab, `back.html` brings a page back from the app when it needs your own Chrome, `channel.js` says which app to talk to |
| `cloud/likes/` | The anonymous like counter (a Cloudflare Worker); not part of the app download |
| `design/brand/` | The logo; `scripts/make-icons.js` makes every icon from it |
| `scripts/` | Developer tools: `build-release.js`, `make-store-images.js`, `make-bookmarks.js`, `lint-page.js`, `make-exe.js` |
| `tests/` | Automated tests (`npm test`); `*.browser.test.js` run in a hidden Chrome. `vr-buttons.browser.test.js` runs the real VR player against a pretend headset and presses every button |
| `eslint.config.js` | Code checks (`npm run lint`) |
| `.github/` | GitHub's **Checks** on every change (`workflows/ci.yml`), releases from version tags (`workflows/release.yml`), the pull request and error report forms |
| `store/` | Chrome Web Store listing text and images |
| `design/` | Design kit and the clickable prototype (the reference for the next UI) |
| `docs/` | This file, every feature and how it's tested (`FEATURES.md`), reading the VR log (`VR-LOG.md`), releasing (`RELEASING.md`), error reports (`ERROR-TRIAGE.md`), the headset checklist, moderation (`MODERATION.md`), headset tests (`HEADSET-TESTS.md`), old plans (`history/`) |
| `.claude/skills/` | `/review-errors` for Claude Code: reviews the error reports on request |

## Where it keeps things on a PC

| Where | What |
|---|---|
| `%LOCALAPPDATA%\Framecast-Beta\…` | The same, for the Beta (it lives side by side with the normal app) |
| `%LOCALAPPDATA%\Framecast\profile` | The app's own Chrome profile (your normal Chrome is never touched) |
| `%LOCALAPPDATA%\Framecast\instance.json` | Port and secret of the running app |
| `%LOCALAPPDATA%\Framecast\extension.json` | Which Framecast extension (its ID) to send pages back to |
| `%LOCALAPPDATA%\Framecast\errors.jsonl` | Errors kept for a report (newest 200, private details removed); `errors-state.json`: which were reported or dismissed |
| `%LOCALAPPDATA%\Framecast\update-check.json` | Last update check, a skipped version, update check on/off |
| `%LOCALAPPDATA%\Framecast\setup.json` | What setup did, so it only runs again when something changes |
| `launcher.log` (app folder) | The log, for troubleshooting |
| Registry, current user only | Extension helper (Chrome; Edge is allowed but not tested), `framecast://` link, Installed apps entry |

## Safety rules the design keeps

- **Browser security stays on.** Reading a video from another site is allowed narrowly (`app/video-access.js`),
  not by turning security off.
- **Only our extension can talk to the app.** The fixed port checks the extension's ID; the native helper is
  registered for our ID only; everything else needs your click.
- **Links are checked** (`app/requests.js`): http/https only, so nothing can make the app open local files.
- **The log names sites, not pages** (`app/log.js`).
- **No account, nothing personal sent.** The update check only reads GitHub's public release list (and can be turned off). A like sends the video's address, its title and a random install ID, nothing else (see `PRIVACY.md`). Error reports go by email to support, only when the person presses Submit there.

## Words used in the code

| Word | Meaning |
|---|---|
| WebXR | The browser's VR support; `navigator.xr.requestSession('immersive-vr')` starts it |
| Mode / format | How a video is laid out: flat, 3D side by side or top/bottom, 180°, 360° (`MODES` in `page/formats.js`) |
| SBS / TB | Side by side / top and bottom: the two eyes' pictures in one frame |
| Native messaging | Chrome's way for an extension to start a program on the PC |
| Page script | `page/*.js`, added to every page the app opens; exports live on `window.__xrvp` |
| `__xrvpApp`, `__xrvpLog`, `__xrvpClipboard` | Functions the app gives each page (`app/browser.js`) |
