# Contributing to Framecast

Telling us where we went wrong is as useful as fixing it: open an issue, or email support@framecastvr.com. Security problem? See [SECURITY.md](SECURITY.md).

Thanks for helping. Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): it shows how the pieces fit
and where every file is.

## Set up

You need Windows, [Node.js](https://nodejs.org) 22.12 or newer, and Chrome.

```powershell
git clone https://github.com/pconda83-personal/framecast
cd framecast
npm install
npm start
```

The first `npm start` sets things up for your Windows account (extension helper, `framecast://` link,
shortcuts). Then add the extension: `chrome://extensions` → turn on **Developer mode** → **Load unpacked** →
choose the `extension` folder.

To try changes without a headset you only need Chrome; the VR part needs SteamVR and a headset.

## Weak spots we know about

If you review the code, start here. These are known, and help with any of them is welcome.

- **The page script's parts share one scope.** They are joined in order, not JavaScript modules, because the result is put into other sites' pages as one script. The cost: a part's needs aren't listed at its top.
- **The extension can ask for any website.** It asks for one site at a time, when you first cast there, because nobody can list every video site in advance.
- **It isn't code signed**, so Windows shows a warning the first time. A certificate costs money every year.
- **Update now trusts GitHub.** The download must match the fingerprint GitHub gives for it (`app/self-update.js`), which catches a damaged or swapped file, but not someone who got into the GitHub account. Signing would.
- **It depends on how sites are built.** YouTube's quality, ads and subtitles are found through its page, so a YouTube change can break them.
- **Passthrough leans on a SteamVR setting.** Web pages can't show your room without restarting VR, so the app switches SteamVR's Chroma Key for Chrome while your room shows (`app/room-colour.js`). Green things in the video can turn see-through meanwhile.
- **Starting VR for a YouTube video picked in the app** presses our own button in your Chrome through Windows' accessibility tools (`app/windows.js`): once per pick, only on YouTube. A Chrome change could stop it; then you click the video.
- **Tested on one headset, by one person.** Steam Frame only.
- **The browser tests are slow** (about five minutes), and a busy PC can make one time out. Run it again alone before believing it.
- **Moderation is a word and site list, plus people's reports.** It misses new sites and words in other languages, and someone with several internet addresses could report a fine video off the lists. The owner can undo that.
- **The app's home page is one long file.** `app/start.html` holds its HTML, styles and script, with dense lines. It should be split next.
- **In the Framecast Browser, a page you open may read video files from other sites**, because VR has to copy the picture (`app/video-access.js`). Only video, and only for the page itself, not what is embedded in it.
- **Seven long functions.** ESLint's `complexity` rule counts more than 20 branches in them, such as `main` in `launcher.js` and `openRequest` in `app/browser.js`. They are tested, and worth splitting.
- **No type checking.** Plain JavaScript with comments; types would catch some mistakes earlier.

## Making a change

| You want to change… | Look in |
|---|---|
| How a video's format is guessed | `page/formats.js` |
| What the VR menu shows or does | `page/vr-menu.js` (drawing) and `page/vr-actions.js` (what buttons do) |
| Controller buttons and sticks | `page/vr-input.js`, and `page/controls.js` for their names |
| The Cast in VR panel on pages | `page/panel.js`, and the `page/panel-*.js` parts (looks, casting, waiting) |
| The app home page | `app/start.html`, site lists in `app/vr-videos.js` |
| An app button (home, back to Chrome…) | `app/actions.js` |
| What the extension sends | `extension/background.js` |
| First-run setup or uninstall | `app/setup.js`, `app/uninstall.ps1` |

From source the app starts through `Framecast.vbs` and your Node.js; release ZIPs start from
`Framecast.exe` instead (built by `npm run build`, which also runs its self-check).

After changing anything in `launcher.js`, `app/` or `page/`, restart the app (close its window, start it
again). After changing `extension/`, press the reload button on the extension at `chrome://extensions`.

The next UI is designed in the clickable prototype (`design/prototype/index.html`). Design changes go
there first, then into the code.

## Code style

- **Plain JavaScript, no build step, no framework.** Node's own modules plus `puppeteer-core`.
- **One job per file.** If a file grows past a few hundred lines or does two jobs, split it.
- **Written so anyone can follow it.** Someone new to the project should understand a file by reading it
  once, top to bottom.
- **Every file starts with a short comment** saying what it does and how it fits in (2–4 lines).
- **Every function gets a one-line comment** saying what it does, plus why if that isn't obvious.
  Comments say why, in plain English, not what each line does.
- **Name things for what they mean** (`openRequest`, `isAdultSite`, not `handle2`, `flag`, `tmp`).
- **Less code is better.** Write the simplest thing that works: no clever one-liners, no helpers or
  layers "for later", no new library when a few lines will do. Short functions that do one thing.
- **Explain the numbers.** A constant with a name and a comment (`const SKIP_SECONDS = 10;`), not a
  bare `10` in the middle of the code.
- **No dead code.** Delete it rather than commenting it out; Git keeps the history.
- **Errors say what went wrong and what to do**, in words a user understands, and are written to the log.
- **The page script is one function across files** (`page/index.js` joins them in order). A new part
  goes in that list; parts can use each other's functions directly.
- **Keep the safety rules** in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#safety-rules-the-design-keeps):
  browser security stays on, only our extension can talk to the app, links are checked, the log names
  sites but never full addresses or video titles.
- **Windows paths:** use `path.join`, and remember the user's folder can have spaces in it.

## Testing

Before every pull request:

```powershell
npm test
```

```powershell
npm run lint
```

- `npm test` runs everything in `tests/` with Node's own test runner (no extra tools). The `*.browser.test.js`
  files open a hidden Chrome to check the page script: format guessing, the VR menu, drawing the video, the
  Cast in VR panel and the home page. They are skipped if Chrome isn't installed.
- `tests/e2e.test.js` runs **the real app and the real extension together**: it serves a video page, presses
  the extension's button, and follows that click through both logs until the app opens the video (and, with
  "Open in app first", the website). The app runs hidden, on a test port, with a temporary data folder, so a
  Framecast you have open is left alone. If it fails, its message says which step didn't happen.
- **Every button is tested.** `tests/home-buttons.browser.test.js` (App home), `tests/panel.browser.test.js`
  (the Cast in VR panel) clicks each button and check
  what it does; `tests/actions-log.test.js` checks each app action is written to `launcher.log`. Add a button
  without a test and the test run fails, naming it: add a line for it in that file.
- `npm run lint` checks the code for mistakes (ESLint, `eslint.config.js`). The page script is checked joined
  together, as the app uses it (`scripts/lint-page.js`).
- Fixed a bug? Add a test that would have caught it, in the `tests/` file for that part.

Then a quick check by hand:

1. Start the app: the home page opens, and `launcher.log` shows `started` and `opened start page` with no `error:`.
2. Start it a second time: the log shows `handed to running app`.
3. Click the extension on a video page: the app opens it.

### Testing VR without the headset

SteamVR has a pretend headset (its "null" driver): what the headset would see shows in a window on
the desktop, so you can cast and watch the VR player on this PC. Close SteamVR, then:

```powershell
node scripts/pretend-headset.js on
```

Start SteamVR again and cast as usual, or let a script do the casting:

```powershell
node scripts/vr-cast-test.js
```

It opens its own Chrome window (your Chrome and a running Framecast are left alone), plays a test video
with the player built from `page/`, presses Cast in VR, and prints the player's log. It ends with
"VR worked" or "VR did not start". Give it another video file, and how many seconds to stay in VR, if
you like: `node scripts/vr-cast-test.js D:\videos\clip.mp4 60`.

When you want your real headset back, close SteamVR and:

```powershell
node scripts/pretend-headset.js off
```

`node scripts/pretend-headset.js` on its own says which is set. There are no controllers in this mode,
so use it to see the player load and play; press the buttons on the real headset.
If SteamVR won't close while the pretend headset is on (its window can't be found), end its `vr…`
processes in Task Manager: settings aren't changed by that.

### In the headset

Do this for anything that touches `page/` or `app/browser.js`, and before every release:
[docs/HEADSET-CHECKLIST.md](docs/HEADSET-CHECKLIST.md).

Start with the automatic part. With SteamVR running, the headset awake and Framecast (or Framecast Beta)
open, run `node scripts/headset-check.js --beta`. It casts two YouTube videos (flat and 360°) to the
headset, presses the player's buttons, reads the logs, and writes PASS or FAIL for each to
`headset-check.log` beside `launcher.log`. Then go through the checklist for what only your eyes can judge.

### On GitHub

Every push to `main` and every pull request runs **Checks** on a clean Windows PC
(`.github/workflows/ci.yml`): `npm run lint`, `npm test` (with Chrome) and `npm run build`. A red ✗ on your
pull request means one of them failed: click **Details** to see which. The release ZIPs it built are under
the run's **Artifacts** for 14 days, so you can try exactly what the change would ship.

## Making a release

Releases go through a Beta first, and GitHub builds and publishes them when you push a version tag:
see [docs/RELEASING.md](docs/RELEASING.md) (integ, staging, production, step by step).

## Commits and pull requests

- One change per pull request, with a sentence on why.
- Say how you tested it (and whether you tried it in a headset).
- Don't commit `launcher.log`, `dist/`, `node_modules/` or the files setup writes (`app/native-host.bat`,
  `app/com.framecast.launcher.json`, `node-path.txt`); `.gitignore` already leaves them out.
