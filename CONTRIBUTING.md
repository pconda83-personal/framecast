# Contributing to XR Video Player

Thanks for helping. Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): it shows how the pieces fit
and where every file is.

## Set up

You need Windows, [Node.js](https://nodejs.org) 18 or newer, and Chrome (or Edge).

```powershell
git clone https://github.com/pconda83-personal/xr-video-player
cd xr-video-player
npm install
npm start
```

The first `npm start` sets things up for your Windows account (extension helper, `xrplayer://` link,
shortcuts). Then add the extension: `chrome://extensions` → turn on **Developer mode** → **Load unpacked** →
choose the `extension` folder.

Optional: `pip install --target py openvr` (needs [Python](https://www.python.org) 3) lets the app show
the SteamVR desktop view for you.

To try changes without a headset you only need Chrome; the VR part needs SteamVR and a headset.

## Making a change

| You want to change… | Look in |
|---|---|
| How a video's format is guessed | `page/formats.js` |
| What the VR menu shows or does | `page/vr-menu.js` (drawing) and `page/vr-session.js` (what buttons do) |
| Controller buttons and sticks | `page/vr-session.js` |
| The Play in VR panel on pages | `page/panel.js` |
| The app home page | `app/start.html`, site lists in `app/vr-videos.js` |
| An app button (home, back to Chrome…) | `app/actions.js` |
| What the extension sends | `extension/background.js` |
| First-run setup or uninstall | `app/setup.js`, `app/uninstall.ps1` |

After changing anything in `launcher.js`, `app/` or `page/`, restart the app (close its window, start it
again). After changing `extension/`, press the reload button on the extension at `chrome://extensions`.

The next UI is designed in the clickable prototype (`design/prototype/index.html`). Design changes go
there first, then into the code.

## Code style

- **Plain JavaScript, no build step, no framework.** Node's own modules plus `puppeteer-core`.
- **One job per file.** If a file grows past a few hundred lines or does two jobs, split it.
- **Comments say why, in plain English,** for someone new to the code. Name things for what they mean
  (`openRequest`, not `handle2`).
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
  Play in VR panel and the home page. They are skipped if Chrome isn't installed.
- `npm run lint` checks the code for mistakes (ESLint, `eslint.config.js`). The page script is checked joined
  together, as the app uses it (`scripts/lint-page.js`).
- Fixed a bug? Add a test that would have caught it, in the `tests/` file for that part.

Then a quick check by hand:

1. Start the app: the home page opens, and `launcher.log` shows `started` and `opened start page` with no `error:`.
2. Start it a second time: the log shows `handed to running app`.
3. Click the extension on a video page: the app opens it.

### In the headset

Do this for anything that touches `page/` or `app/browser.js`. Put the headset on with SteamVR running.

- [ ] YouTube VR video: starts in VR by itself, picture is the right format
- [ ] A flat video (any normal YouTube video): big screen, not a sphere
- [ ] A 180° 3D video (e.g. DeoVR): both eyes look right, no doubled picture
- [ ] A 360° video: you can look all the way round
- [ ] Trigger shows the menu; play/pause, back/forward, format and exit all work
- [ ] Right stick zooms and turns 180°/360° videos; clicking it faces the front again
- [ ] Exit → App home and Exit → Chrome both get you out of VR
- [ ] `launcher.log` has no `error:` lines

## Making a release

1. Raise the version in `package.json` (the app) and, if the extension changed, in `extension/manifest.json`.
2. `npm run build`. This makes two files in `dist/`:
   - `XR-Video-Player-<version>-windows.zip`: the ready-to-run app, Node.js included.
   - `XR-Video-Player-extension-<version>-chrome-web-store.zip`: the extension for the Chrome Web Store.
3. Unzip the app ZIP somewhere new and start it once, as a quick check.
4. On GitHub: **Releases** → **Draft a new release** → tag `v<version>` → upload the app ZIP → publish.
5. If the extension changed: upload its ZIP in the Chrome Web Store developer dashboard (see `store/LISTING.md`).

## Commits and pull requests

- One change per pull request, with a sentence on why.
- Say how you tested it (and whether you tried it in a headset).
- Don't commit `launcher.log`, `dist/`, `node_modules/` or the files setup writes (`app/native-host.bat`,
  `app/com.xrvideoplayer.launcher.json`, `node-path.txt`); `.gitignore` already leaves them out.
