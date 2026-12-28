# How Framecast works

Framecast plays web videos in a VR headset (SteamVR on Windows). This page is the map: read "The big picture"
first, then the part you want to change. Terms are explained at the end.

It has three parts:

- **The Chrome extension** (`extension/`): the Framecast button in your own Chrome.
- **The app** (`launcher.js`, `app/`): a Windows program. It handles SteamVR and the headset's buttons, keeps your
  lists, and opens a Chrome window of its own.
- **The player** (`page/`): the "Cast in VR" panel and everything you see in the headset, drawn with **WebXR** (the
  browser's built-in VR support). The same player runs in both browsers, and in
  Framecast Go, our app that runs on the Steam Frame alone.

It is plain JavaScript, with no framework and nothing to compile, run by Node.js. The app drives its own Chrome window
with [puppeteer-core](https://pptr.dev).

## The big picture

There are two browsers you can cast from. Much of the code exists because both must work and never clash.

| In the code and docs | What it is | How the player gets in |
|---|---|---|
| **Framecast Browser** | The app's own Chrome window, with its own profile | The app adds it to every page (`app/browser.js`) |
| **Computer Browser** | Your everyday Chrome | The extension adds it to a site when you press the button there and allow it |

```mermaid
flowchart LR
  subgraph OWN["Computer Browser: your Chrome"]
    EXT["Extension<br/>extension/background.js"]
    P1["Player in the tab<br/>page/*.js, built as player.js"]
  end
  subgraph PC["The app on this PC"]
    HOST["Extension helper<br/>app/native-host.js"]
    APP["App<br/>launcher.js + app/"]
  end
  subgraph FB["Framecast Browser: the app's Chrome"]
    HOME["App home<br/>app/start.html"]
    P2["Player in the page<br/>page/*.js"]
  end
  STEAM["SteamVR"] --> HEADSET["Headset"]

  EXT -- "adds" --> P1
  EXT -- "app open: 127.0.0.1" --> APP
  EXT -- "app closed" --> HOST -- "starts it" --> APP
  APP -- "opens and drives" --> HOME
  APP -- "adds" --> P2
  APP -- "starts it, closes its menu" --> STEAM
  P1 -- "WebXR" --> STEAM
  P2 -- "WebXR" --> STEAM
```

Only two things on the internet belong to Framecast's own workings: GitHub (is there a newer version?) and the small
like counter (`cloud/likes`). Playing a video needs neither.

## Casting from your Computer Browser

The usual way. The video plays in the tab you are in, so your sign-ins work.

```mermaid
sequenceDiagram
  autonumber
  actor You
  participant EXT as Extension
  participant TAB as Player in the tab
  participant APP as App
  participant VR as SteamVR

  You->>EXT: press the Framecast button
  EXT->>You: first time on a site: allow it here?
  EXT->>APP: get ready (starts the app if it is closed)
  APP->>VR: start SteamVR if it isn't running
  EXT->>TAB: reload the tab with the player in it
  You->>TAB: play the video, press Cast in VR
  TAB->>EXT: VR is starting (relay.js)
  EXT->>APP: pass it on, from a short allowed list
  APP->>VR: move the other browser behind (one-browser.js)
  TAB->>VR: start VR and draw the video
```

If this tab can't show a site's video in VR, the page goes to the Framecast Browser instead. More in
[extension/README.md](../extension/README.md).

## Casting from the Framecast Browser

```mermaid
sequenceDiagram
  autonumber
  actor You
  participant APP as App
  participant PAGE as Player in the page
  participant VR as SteamVR

  You->>APP: open Framecast
  APP->>VR: start SteamVR (get-ready.js)
  You->>APP: pick a video or type an address
  alt YouTube
    APP->>APP: open it in your Computer Browser and start VR there (youtube.js)
  else any other site
    APP->>PAGE: open the page with the player in it
    PAGE->>PAGE: find the video, work out its format
    APP->>PAGE: press Cast in VR once the video is ready (auto-vr.js)
    PAGE->>VR: start VR and draw the video
  end
```

YouTube is different because it stops a video after about a minute in a browser that a program runs. Framecast doesn't
hide from that check: it uses your own Chrome instead. A page that needs you to sign in or pass a robot check goes to
your own Chrome too (`page/needs.js`).

## Inside the player

`page/index.js` joins the files in `page/` into one function, because the result is put into other sites' pages as a
single script. They share one scope, so the order in that file matters. By job:

```mermaid
flowchart TB
  subgraph FIND["1. Find the video"]
    V["videos.js<br/>which video"] --> F["formats.js + look.js<br/>flat, 3D, 180° or 360°"]
  end
  subgraph ASK["2. On the page"]
    PANEL["panel.js, panel-*.js, bar.js<br/>Cast in VR panel, browser bar"]
    HELP["steps.js, needs.js, no-vr.js<br/>what to do when it can't be cast"]
  end
  subgraph VR["3. In the headset"]
    START["vr-start.js<br/>from the press to VR"]
    SESSION["vr-session.js<br/>runs VR until it ends"]
    PARTS["vr-video.js, vr-front.js, vr-actions.js<br/>the video, facing you, what buttons do"]
    DRAW["vr-draw.js, renderer.js, math.js<br/>the video as a screen or sphere"]
    MENU["vr-menu.js, vr-labels.js, vr-input.js, controls.js, controllers.js<br/>menu, buttons, controllers"]
    KEEP["steady.js, quality.js, recover.js, ads.js, captions.js<br/>keep it playing well"]
    START --> SESSION
    SESSION --> PARTS
    SESSION --> DRAW
    SESSION --> MENU
    SESSION --> KEEP
  end
  FIND --> ASK --> VR
  SESSION -- "vr-log.js" --> LOG["launcher.log"]
```

The player asks the app for things through one function, `window.__xrvpApp(action, argument)`. A website's own scripts
could call it too, so each side has a short list of what it answers: `app/page-asks.js` (Framecast Browser) and
`CAST_HERE_ACTIONS` in `app/instance.js` (Computer Browser).

## What leaves the PC

```mermaid
flowchart LR
  subgraph PC["Stays on your PC"]
    LIB["library.json<br/>history, favourites, private videos"]
    LOG["launcher.log<br/>site names only"]
    ERR["errors.jsonl<br/>problems, details removed"]
  end
  LIB -- "only when you press Like or Report,<br/>never an adult video" --> COUNT["Like counter<br/>cloud/likes"]
  USE["usage.js<br/>how many videos, never which"] -- "once a day,<br/>can be turned off" --> COUNT
  UPD["updates.js"] -- "is there a newer version?<br/>can be turned off" --> GH["GitHub Releases"]
  SELF["self-update.js"] -- "only when you press Update now" --> GH
  ERR -- "only if you press Send<br/>in your own email" --> MAIL["support@framecastvr.com"]
```

[PRIVACY.md](../PRIVACY.md) is the full promise, and [MODERATION.md](MODERATION.md) says what is never shared.

## When something goes wrong

| Record | What is in it | How we get it |
|---|---|---|
| `errors.jsonl` | Each failure once, with a fingerprint: same problem, same fingerprint | The person presses **Report it** and sends the email ([ERROR-TRIAGE.md](ERROR-TRIAGE.md)) |
| `launcher.log` | Every step of a cast, and SteamVR's own lines about it ([VR-LOG.md](VR-LOG.md)) | **Save full report** makes one file with this, SteamVR's log and the problems, private details removed, for the person to attach (`app/full-report.js`) |

Each press of the button gets four letters, such as `#k3f9`, written in both the extension's log and `launcher.log`, so
one press can be followed through both.

## Take the code and use it

The licence is MIT: use it, change it, share it. The controller models are Valve's and are not (see their
`LICENSE.txt`): credit Valve, and no commercial use.

1. Get it running: [CONTRIBUTING.md](../CONTRIBUTING.md), "Set up". No headset is needed to try most of it.
2. Want only the VR player? `require('./page')()` gives it as one script to add to a page. It works without the app:
   without `__xrvpApp` it has no settings, lists or SteamVR help.
3. Making your own version? Change the name, IDs, port and link type in `app/channel.js`, the extension's `key` in
   `extension/manifest.json`, and the support address, so it never talks to our app, our counter or our inbox.
4. `npm run verify` checks every feature named in [FEATURES.md](FEATURES.md) with a pretend headset.

## How a change gets to people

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

## Where things are

| Path | What it is |
|---|---|
| `Framecast.exe` | Release ZIPs only: Node.js with `app/starter.js` built in (made by `scripts/make-exe.js`). What the shortcuts, the `framecast://` link and the extension helper run |
| `Framecast.vbs` | Running from source: starts `launcher.js` with the PC's Node.js, without a console window (not in release ZIPs) |
| `launcher.js` | The app's entry point: single instance, first-run setup, start Chrome. Short on purpose |
| `Uninstall Framecast.bat` | Runs `app/uninstall.ps1` |
| `app/channel.js` | Normal app or Beta (from `channel.json`, written by the build): name, data folder, port, helper, link type. See `docs/RELEASING.md` |
| `app/errors.js` | Error reports: keeps failures in `errors.jsonl` (private details removed), the home page's "Report it" opens a filled-in email to support (`extension/report.html`). See `docs/ERROR-TRIAGE.md` |
| `app/full-report.js` | Save full report: the problems, `launcher.log` and SteamVR's log in one file to attach |
| `app/device-details.js` | Takes serial numbers, network addresses, folders and other apps out of SteamVR's log. Framecast Go uses it too |
| `app/updates.js` | "Update available": asks GitHub Releases (at most every 12 hours) for a newer version of this channel; the home page offers it |
| `app/self-update.js` | The home page's **Update now**: downloads the release, checks its fingerprint and that it starts, then the new exe swaps the files once the old app has closed (or puts them back) |
| `app/reload-extension.js` | After an update: opens the extension's `updated.html` in your Chrome, which makes Chrome read the extension's folder again |
| `app/starter.js` | What the exe runs: the app (`launcher.js`), the extension helper (`--native-host`) or a self-check (`--selftest`) |
| `app/paths.js` | Where things are: app folder, data folder, Chrome's location |
| `app/log.js` | `launcher.log`: site names only, never full addresses; kept small |
| `app/requests.js` | Checks every link passed in (http/https only) |
| `app/instance.js` | One app at a time: a second launch hands its link to the running one (random port + secret). Also the fixed port for the extension |
| `app/browser.js` | Starts the app's Chrome, adds the page script and the app's functions to every page, opens links, starts VR automatically |
| `app/auto-vr.js` | Presses Cast in VR for you on a page that just opened, once its video is ready |
| `app/youtube.js` | A YouTube video you pick opens in your own Chrome and starts VR there |
| `app/actions.js` | The app's buttons (`window.__xrvpApp(action)`): home, back to Chrome, open in your Chrome, close, SteamVR menu, library, next/previous |
| `app/actions-library.js` | The actions that only keep or look something up: favourites, likes, history, settings, private videos, error reports, updates |
| `app/page-asks.js` | What a website's page may ask the app: only what playing its video needs, never your lists |
| `app/library.js` | `library.json`: favourites, likes, History, settings, adult-site settings (PIN as a hash) and marks; the "up next" list in memory |
| `app/video-key.js` | One key per video from any of its links, and "is this title the same video?" (used by the app and the home page) |
| `app/thumbs.js` | Tile pictures: a small screenshot of each page you open (its video, or the whole page), kept on this PC |
| `app/likes.js` | Sends likes to the anonymous like counter (`cloud/likes`) and reads the most liked for Top likes; online at framecast-likes.pconda83.workers.dev |
| `app/usage.js` | The anonymous daily count: how many videos, never which (on unless turned off) |
| `app/blocked.js` | Moderation: the sites and words never shared or listed, as codes (see `docs/MODERATION.md`). The counter has a copy |
| `app/migrate.js` | Moves an old XR Video Player install's data over once (see `docs/history/RENAME.md`) |
| `app/steamvr.js` | Show the SteamVR desktop view in the headset, or close the SteamVR menu (with SteamVR's own `vrcmd.exe`) |
| `app/get-ready.js` | Starts SteamVR when you open Framecast, so one press is enough later |
| `app/buttons.js` | The controller buttons Chrome doesn't pass to web pages (X, Y, bumpers, D-pad), read from SteamVR |
| `app/steamvr-log.js` | Copies SteamVR's own log lines about a VR start into `launcher.log` (`[steamvr]`) and names the problem when SteamVR takes the view away. See `docs/VR-LOG.md` |
| `app/room-colour.js` | Passthrough without restarting VR: while your room shows, sets SteamVR's Chroma Key for Chrome (your room shows where the player draws green), and puts it back after |
| `app/one-browser.js` | Two browsers can cast, and SteamVR drops the picture of the one that connected last: just before VR starts, moves the other one behind |
| `app/background.js` | Framecast without a window (`--quiet`): casting from your own Chrome while Framecast is closed. The same app minus its browser; opening Framecast replaces it |
| `app/autostart.js` | Starts that with Windows (Settings → Ready in the background, off by default) |
| `app/windows.js` + `app/focus-chrome.ps1` | Clipboard and bringing windows to the front |
| `app/run.js` | Runs another program without a window, and never throws |
| `app/new-copy.js` | Starts this same app again, with other arguments |
| `app/video-access.js` | Lets the VR view read a video from another site (adds a permission header to video downloads only, for the page you opened) |
| `app/setup.js` | First run, for your Windows account only: extension helper, `framecast://` link, shortcuts, the Installed apps entry. Runs again if the folder moves |
| `app/native-host.js` | The extension helper (Chrome starts it through `app/native-host.bat`, which setup writes) |
| `app/start.html` + `app/vr-videos.js` | The app home page and its lists of VR sites and videos |
| `app/uninstall.ps1` | Removes everything setup added |
| `page/index.js` | Joins the page script's parts, in order, into one function (they share one scope) |
| `page/begin.js`, `page/end.js` | Open and close that function |
| `page/look.js` | Works out a format from the picture itself, when the words don't say |
| `page/formats.js` | The formats (`MODES`) and working out which one a video is |
| `page/videos.js` | Finding the video on the page (also one a site draws itself, off the page); a site's own VR button; the sites whose player Framecast takes over (DeoVR, AirPano videos) |
| `page/math.js` | 3D math and pointing at panels |
| `page/renderer.js` | WebGL: the video as a screen or a 180°/360° sphere |
| `page/controllers.js` | Your controllers, drawn in VR: the Steam Frame model, or simple shapes without it |
| `page/controls.js` | What each controller button does: one table for the labels and the Controls list |
| `app/controller-models.js` | Reads the Steam Frame controller models from your SteamVR install for the page |
| `page/vr-menu.js` | The menu (with the Framecast logo), the format list and the labels beside the controller buttons |
| `page/vr-log.js` | The VR player's log: start, visibility, timing each second, video stalls, a summary at the end. See `docs/VR-LOG.md` |
| `page/ads.js` | Skips a YouTube ad as soon as YouTube shows its Skip button (the app presses it: `skipad`; in your own Chrome during VR, `skipadhere`). With Settings → Skip ads off, Cast in VR waits for the ad instead (`keeppress` keeps your press) |
| `page/captions.js` | Subtitles in VR: the site's subtitles drawn under the picture; More → Subtitles flips the site's own switch |
| `page/quality.js` | Asks YouTube for its best quality while in VR |
| `page/recover.js` | When the site's player dies in VR (YouTube's "Something went wrong"), opens the page again at that moment and restarts VR (the `reopen` action) |
| `page/steady.js` | The video waits, paused, until VR runs smoothly, so the start doesn't flicker |
| `page/picture-file.js` | Reads from a video file how its picture is stored (H.264, H.265). Framecast Go's background runs it too |
| `page/picture.js` | Whether this browser can show the video's picture, asked before VR; and the format, for the log |
| `page/vr-trouble.js` | In VR: says so when there is no picture or VR crawls, and logs what may explain it |
| `page/quiet.js` | On the headset itself, the page stops drawing while you watch in VR |
| `page/vr-start.js` | From the press to VR: is the headset there, asking Chrome, and starting again when VR is lost |
| `page/vr-front.js` | Where the screen, the menu and messages are placed, and turning them to face you |
| `page/vr-ad.js` | The card in VR while a YouTube ad plays: how long is left, and Skip ad once YouTube offers it |
| `page/vr-video.js` | The video while in VR: its picture, sound and place, and changing to another one |
| `page/vr-actions.js` | What each menu button and controller button does (`VR_ACTIONS`), passthrough included |
| `page/vr-labels.js` | The labels beside your controllers |
| `page/vr-input.js` | Reads the controllers: pointing, presses, sticks, grabbing |
| `page/vr-draw.js` | Draws one frame for each eye |
| `page/vr-session.js` | One stay in VR: what the parts above share (`vr`), the frame loop, and the end |
| `page/bar.js` | The browser bar on every page in the Framecast Browser: Back, Forward, Reload, the address, App home, how far the page has got, and the two-browsers tip |
| `page/steps.js` | What to do when a page can't be cast: the next fix, what was tried, other ways, and where each happens |
| `page/needs.js` | What a page needs that only your own Chrome can do: a robot check, signing in, your age, a protected video |
| `page/no-vr.js` | Why VR didn't start, in words for the panel |
| `page/panel-look.js` | How the Cast in VR panel looks: its HTML and styles |
| `page/panel-video.js` | Which video the panel is for, and taking over a site's player |
| `page/panel-page.js` | What the panel knows about the page: an embedded player, a robot check, no video |
| `page/panel-cast.js` | Cast in VR, from the button to the VR player |
| `page/panel-wait.js` | Waiting for SteamVR, the headset or your click, and saying so |
| `page/panel-auto.js` | Casting by itself, after a countdown |
| `page/panel.js` | The panel itself: showing it, and its buttons |
| `extension/` | The Chrome extension (Manifest V3): `background.js` sends the page you're on to the app (see `extension/README.md`), `relay.js` carries the player's questions to the app, `welcome.js` helps on first install, `report.js` fills in a problem report, `launch.html` (`launch.js`) is the fallback tab, `back.html` (`back.js`) brings a page back from the app when it needs your own Chrome, `updated.html` (`updated.js`) reads the extension's folder again after an update, `channel.js` says which app to talk to, `google-chrome.js` spots other browsers, where the button only says that Framecast needs Google Chrome |
| `cloud/likes/` | The anonymous like counter (a Cloudflare Worker); not part of the app download |
| `design/brand/` | The logo; `scripts/make-icons.js` makes every icon from it |
| `scripts/` | Developer tools: `build-release.js`, `make-store-images.js`, `make-bookmarks.js`, `lint-page.js`, `make-exe.js` |
| `tests/` | Automated tests (`npm test`); `*.browser.test.js` run in a hidden Chrome. The `vr-*` ones run the real VR player against a pretend headset, and `vr-buttons.browser.test.js` presses every button. `tests/in-browser/` holds what they share |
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
| Registry, current user only | Extension helper (Google Chrome only), `framecast://` link, Installed apps entry |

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
