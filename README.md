# Framecast

Watch web videos in SteamVR on Windows: flat, 3D side-by-side / top-bottom, 180° and 360° (2D and 3D).
Open a page in the app (or click the Chrome extension on any video) and it starts VR by itself.

- Detects the video format from the picture (side-by-side, top/bottom, 180°, 360°) and remembers your choice per page and site
- VR menu: seek, play/pause, previous/next, Like and Favourite, format (tap: next, hold: pick), rotate, size, 3D depth, Room (passthrough around the video), Passthrough (room only)
- Help → Pin on controllers: labels above your controllers say what each button does right now
- Grab and drag: hold the trigger or grip and move your hand to look around
- App home: VR video sites, top videos, Most liked, Favourites, History, Get started, light/dark themes
- One video, one place: the same video is never listed twice, and you're warned before saving it again
- Adult (18+) sites are off by default, need an 18+ agreement, can sit behind a PIN, and never show on Home
- Chrome extension: one click shows the format the video will open as, then sends it (at the same time point); ⌂ opens the app home

## Install

You need Windows 10 or 11, SteamVR with a headset, and Google Chrome (or Microsoft Edge). Nothing else: the download includes everything.

1. Download the ZIP from the [Releases](../../releases) page and unzip it anywhere (for example your Documents folder)
2. Double-click **Framecast** (`Framecast.exe`). Windows may say it protected your PC, because the app
   isn't code-signed: click **More info** → **Run anyway** (only the first time)
3. The app opens and shows how to add the Chrome extension (one time):
   click **Open Chrome's extensions page**, turn on **Developer mode**, and drag the selected `extension` folder onto the page

On its first run the app adds Start Menu and Desktop shortcuts and sets up the extension's helper, for your Windows account only (no admin rights). Keep the folder where it is; if you move it, start the app once from the new place.

## Uninstall

Settings → Apps → Installed apps → **Framecast** → Uninstall (or double-click `Uninstall Framecast.bat` in the app folder). It closes the app, removes the shortcuts and registrations, asks whether to delete your settings and the app folder, and opens Chrome's extensions page so you can click **Remove** on the extension.

## Use

- Start the app from the Start Menu or Desktop shortcut, or just click the extension on a page with a video
- In the app, open any video page and press **🥽 Play in VR** (it starts by itself when opened from the extension)
- In VR: press the trigger to show the menu; the right stick zooms and turns 180°/360° videos, and clicking it faces the front again
- `node scripts/make-bookmarks.js` writes `VR videos bookmarks.html` from `app/vr-videos.js`, to import into Chrome

## Running from the source code

With [Node.js](https://nodejs.org) 18 or newer: `npm install`, then `npm start` (the first run sets things up as above).
`npm run build` (or `node scripts/build-release.js`) builds the ready-to-run ZIP (`Framecast.exe`, Node.js built in) in `dist/`.

How it all fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). How to make a change, test it and release it: [CONTRIBUTING.md](CONTRIBUTING.md).

Where things are:

| Folder | What's in it |
|---|---|
| `launcher.js` | the app's entry point (short; the work is in `app/`) |
| `app/` | the Windows side: starting Chrome, the app's buttons, single instance, SteamVR helpers, first-run setup, the extension's helper, the app home page (`start.html`) and uninstaller |
| `page/` | the page script added to every page in the app: the Play in VR panel, format detection and the whole VR view |
| `extension/` | the Chrome extension |
| `scripts/` | developer tools: release build, store images, bookmarks file |
| `store/` | Chrome Web Store listing text and images |
| `design/` | the design kit and the clickable prototype |
| `docs/` | plans and notes |

## Privacy and safety

- Everything runs on your PC. The extension only talks to the app on `127.0.0.1:47810` and the helper registered by `register.bat`
- The app window uses its own Chrome profile (`%LOCALAPPDATA%\Framecast`) with some browser security relaxed so it can read video pictures from other sites. Use it only for watching videos; don't sign in to accounts there
- `launcher.log` lists the pages you opened; it stays on your PC
- DRM-protected services (Netflix, Disney+ and similar) can't be shown in VR

## License

MIT, see [LICENSE](LICENSE).
