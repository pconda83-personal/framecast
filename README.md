<p align="center"><img src="design/brand/framecast-logo.svg" alt="Framecast logo" width="220"></p>

<h1 align="center">Framecast</h1>

<p align="center"><b>Watch any web video in your VR headset.</b><br>
Play a video in Chrome, click one button, and it's around you in SteamVR: flat, 3D, 180° or 360°.<br>
Free and open source, for Windows and Steam Frame. Built around its controllers and passthrough, so it's for Steam Frame only.</p>

<p align="center"><a href="../../releases"><b>⬇ Download Framecast</b></a> · <a href="#install-about-5-minutes">How to install</a> · <a href="#questions">Questions</a></p>

![Framecast's home screen: top VR videos and sites](docs/images/home.png)

## What it does

- **One click from Chrome.** Watching a video on YouTube or another site? Click the Framecast button and it opens in your headset, at the same moment.
- **Finds the format for you.** Flat, 3D side-by-side or top-bottom, 180° and 360°: it looks at the picture and picks. You can always change it.
- **Made for the headset.** A menu you point at with your controller, labels on your controllers if you want them, grab and drag to look around, and your room around the video if your headset can show it.
- **Sharp, with subtitles, without the wait.** On YouTube it asks for the best quality the video has, skips an ad as soon as YouTube offers Skip, and shows the subtitles under the picture (More → Subtitles).
- **Your own VR library.** Top VR videos and sites to start with, Favourites, History and likes, with no account. The same video is never listed twice.
- **Safe by default.** Adult (18+) sites are off unless you turn them on, can sit behind a PIN, and never show on the home screen.

## Install (about 5 minutes)

You need:

- **Windows 10 or 11**
- **[SteamVR](https://store.steampowered.com/app/250820/SteamVR/)** (free on Steam) and a **Steam Frame**. Framecast needs SteamVR to show anything in the headset; it starts SteamVR for you if it isn't running.
- **Google Chrome** (or Microsoft Edge)

Nothing else: the download includes everything.

1. **Download.** Open the [Releases page](../../releases), and under the newest release click
   **`Framecast-<version>-windows.zip`** (not the ones with *Beta* or *extension* in the name, unless you're testing).
2. **Unzip it** anywhere you like, for example your Documents folder (right-click the ZIP → *Extract All*).
3. **Start it.** Open the folder and double-click **Framecast** (`Framecast.exe`).
   Windows may say *"Windows protected your PC"* because the app isn't code-signed yet: click **More info → Run anyway**.
   This only happens the first time. Framecast adds itself to the Start menu and Desktop; there's no installer and no admin rights needed.
4. **Add the Chrome button** (once). Framecast's home screen walks you through it:
   - click **Open Chrome's extensions page**, turn on **Developer mode** (top right),
   - drag the highlighted `extension` folder onto the page,
   - click the puzzle-piece icon in Chrome's toolbar and **pin** Framecast so its button is always visible.

That's it. Keep the folder where it is (if you move it, start Framecast once from the new place).

## Watch a video

**From your PC:** play a video in Chrome (Framecast starts SteamVR if it isn't running), and click the Framecast button. A small card shows the format it will open as and sends it after a few seconds (or click **Send now**). Put on your headset: the video is waiting.

<p align="center"><img src="docs/images/extension-card.png" alt="The Framecast card in Chrome: Opening in your headset as 180° 3D, Change format, Send now" width="320"></p>

**From the headset:** open SteamVR's Desktop view, find a video in Framecast (Sites, Recommended, Favourites) or in Chrome, and press **Cast in VR**.

**In VR:** pull the trigger to show the menu, point and pull to press a button. Hold **Format** to pick from every format.
**More** holds the settings (size, 3D depth, rotate, room, speed) and **Controls** lists every control; **Pin on controllers** puts labels on your controllers. **✕** takes you back to the app home or to Chrome.

![The player in the headset: the More settings above the player bar (format, previous, play, next, More, leave)](docs/images/vr-menu.png)

## Questions

**Is it free?** Yes, and open source (MIT License). No account, no ads.

**Which videos work?** Most sites with a normal video player: YouTube, Vimeo, DeoVR and many more.
Netflix, Disney+ and other copy-protected services can't be shown in VR.

**Does it send anything about me?** What you watch stays on your PC. The only thing that ever leaves it is a
like you give a video, sent anonymously to count it in Top likes. See the [privacy policy](PRIVACY.md).

**Something isn't working.** Start with the [troubleshooting guide](docs/TROUBLESHOOTING.md): what to do for each problem, including the ones Framecast can't fix. Framecast's home screen has **Help → Report a problem**, which fills in a GitHub issue for you
to check and send. You can also [open an issue](../../issues) yourself.

**How do I uninstall it?** Settings → Apps → Installed apps → **Framecast** → Uninstall. It removes everything it added,
and opens Chrome's extensions page so you can remove the button too.

**I used "XR Video Player" before.** That's Framecast's old name. Start the new version once: it brings over your
favourites and settings and tidies up the old shortcuts.

---

# For developers

## Running from the source code

With [Node.js](https://nodejs.org) 18 or newer: `npm install`, then `npm start` (the first run sets things up as above).
`npm run build` (or `node scripts/build-release.js`) builds the ready-to-run ZIP (`Framecast.exe`, Node.js built in) in `dist/`.

`node scripts/make-store-images.js` remakes the pictures in this README and the store; `node scripts/make-bookmarks.js` writes `VR videos bookmarks.html` from `app/vr-videos.js`, to import into Chrome.

How it all fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). How to make a change, test it and release it: [CONTRIBUTING.md](CONTRIBUTING.md).

Where things are:

| Folder | What's in it |
|---|---|
| `launcher.js` | the app's entry point (short; the work is in `app/`) |
| `app/` | the Windows side: starting Chrome, the app's buttons, single instance, SteamVR helpers, first-run setup, the extension's helper, the app home page (`start.html`) and uninstaller |
| `page/` | the page script added to every page in the app: the Cast in VR panel, format detection and the whole VR view |
| `extension/` | the Chrome extension |
| `scripts/` | developer tools: release build, store images, bookmarks file |
| `store/` | Chrome Web Store listing text and images |
| `design/` | the design kit and the clickable prototype |
| `docs/` | plans and notes |

## Privacy and safety

- Everything runs on your PC. The extension only talks to the app on `127.0.0.1:47810` and the helper registered by `register.bat`
- The app window uses its own Chrome profile (`%LOCALAPPDATA%\Framecast`) with some browser security relaxed so it can read video pictures from other sites. Use it only for watching videos; don't sign in to accounts there
- `launcher.log` names the sites you opened (not the pages or videos); it stays on your PC
- DRM-protected services (Netflix, Disney+ and similar) can't be shown in VR

## Support Framecast

Framecast is a personal project, vibe coded with an AI coding assistant and tested in a real headset. It's free, and you never have to pay. If you'd like more features sooner, a sponsorship on [GitHub Sponsors](https://github.com/sponsors/pconda83-personal) (or **♥ Donate now** on the app's About & donate page) is appreciated and goes into building them.

## License

MIT, see [LICENSE](LICENSE).

The [Inter](https://github.com/rsms/inter) font (in `app/fonts` and `extension/fonts`) is by The Inter Project Authors, under the SIL Open Font License 1.1 (`Inter-LICENSE.txt` next to it).
