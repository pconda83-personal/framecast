<p align="center"><img src="design/brand/framecast-logo.svg" alt="Framecast logo" width="220"></p>

<h1 align="center">Framecast</h1>

<p align="center"><b>Watch most web videos in your VR headset.</b><br>
Play a video in Chrome, click one button, and it's around you in SteamVR: flat, 3D, 180° or 360°.<br>
Free and open source, for Windows and Steam Frame. Built around its controllers and passthrough, so it's for Steam Frame only.</p>

<p align="center"><a href="https://framecastvr.com/#download"><b>⬇ Download Framecast</b></a> · <a href="#install-about-5-minutes">How to install</a> · <a href="#questions">Questions</a></p>

![Framecast's home screen: top VR videos and sites](docs/images/home.png)

## What it does

- **One click from Chrome.** Watching a video on YouTube or another site? Click the Framecast button and it opens in your headset, at the same moment.
- **Finds the format for you.** Flat, 3D side-by-side or top-bottom, 180° and 360°: it looks at the picture and picks. You can always change it.
- **Made for the headset.** A menu you point at with your controller, labels on your controllers if you want them, grab and drag to look around, and your room around the video if your headset can show it.
- **Sharp, with subtitles, without the wait.** On YouTube it asks for the best quality the video has, skips an ad as soon as YouTube offers Skip (or waits for it to end: Settings → Skip ads), and shows the subtitles under the picture (More → Subtitles).
- **Your own VR library.** Top VR videos and sites to start with, Favourites, History and likes, with no account. The same video is never listed twice.
- **Private stays private.** Videos you make private are hidden behind your PIN and never shared.
- **Moderated lists.** Adult videos are never shared or listed, and you can report anything that shouldn't be there ([how](docs/MODERATION.md)).

## Install (about 5 minutes)

You need:

- **Windows 10 or 11**
- **[SteamVR](https://store.steampowered.com/app/250820/SteamVR/)** (free on Steam) and a **Steam Frame**. Framecast needs SteamVR to show anything in the headset; it starts SteamVR for you if it isn't running.
- **Google Chrome**

Nothing else: the download includes everything. The short version, for both apps: [framecastvr.com/install](https://framecastvr.com/install).

1. **Download.** Get **Framecast** from [framecastvr.com](https://framecastvr.com/#download): it's the most stable version. (**Framecast Beta**, below it, has
   the latest changes first.) They're the same files as on the [Releases page](../../releases).
2. **Unzip it** anywhere you like, for example your Documents folder (right-click the ZIP → *Extract All*).
3. **Start it.** Open the folder and double-click **Framecast** (`Framecast.exe`).
   Windows may say *"Windows protected your PC"* because the app isn't code-signed yet: click **More info → Run anyway**.
   This only happens the first time. Framecast adds itself to the Start menu and Desktop; there's no installer and no admin rights needed.
4. **Add the Chrome button** (once). Framecast's home screen walks you through it:
   - click **Open Chrome's extensions page**, turn on **Developer mode** (top right),
   - drag the highlighted `extension` folder onto the page,
   - click the puzzle-piece icon in Chrome's toolbar and **pin** Framecast so its button is always visible.

**On the headset too:** Framecast Go is a separate free app that plays VR videos on the Steam Frame with no PC. It uses this same player. It's in testing;
[framecastvr.com](https://framecastvr.com/#go) says when you can get it.

That's it. Keep the folder where it is (if you move it, start Framecast once from the new place).

## Watch a video

**From your PC:** on a video page in Chrome, click the Framecast button. The first time on a site, Chrome asks for your OK. With your headset on and SteamVR ready, that click starts VR and the video plays by itself. Framecast doesn't need to be open: it waits in the background from when Windows starts (**Settings → Ready in the background** turns that off), and starts SteamVR when you turn on your headset. If SteamVR isn't running yet, it starts it and asks you to click the video once it's ready. A few sites can't be shown from your own Chrome: those open in Framecast's own window.

**From the headset:** open SteamVR's Desktop view, find a video in Framecast (Sites, Recommended, Favourites) or in Chrome, and press **Cast in VR**.

**In VR:** pull the trigger to show the menu, point and pull to press a button. Hold **Format** to pick from every format.
**More** holds the settings (size, 3D depth, rotate, room, speed) and **Controls** lists every control; **Pin on controllers** puts labels on your controllers. **✕** takes you back to the app home or to Chrome.

![The player in the headset: the More settings above the player bar (format, previous, play, next, More, leave)](docs/images/vr-menu.png)

## Questions

**Is it free?** Yes, and open source (MIT License). No account, no ads.

**Which videos work?** Most sites with a normal video player: YouTube, Vimeo, DeoVR and many more.
Netflix, Disney+ and other copy-protected services can't be shown in VR.

**Does it send anything about me?** What you watch stays on your PC. Three anonymous things leave it: a like you give a video (or a report on one), a
daily count of how many videos you started in VR, and a check for a newer version. You can turn off sharing likes, the daily count and the check. See the [privacy policy](PRIVACY.md).

**Something isn't working.** Start with the [troubleshooting guide](docs/TROUBLESHOOTING.md): what to do for each problem, including the ones Framecast can't fix. Framecast's home screen has **Help → Report a problem**, which fills in an email to support for you
to check and send. You can also [open an issue](../../issues) yourself.

**How do I uninstall it?** Settings → Apps → Installed apps → **Framecast** → Uninstall. It removes everything it added,
and opens Chrome's extensions page so you can remove the button too.

**I used "XR Video Player" before.** That's Framecast's old name. Start the new version once: it brings over your
favourites and settings and tidies up the old shortcuts.

---

# For developers

## Running from the source code

With [Node.js](https://nodejs.org) 22.12 or newer: `npm install`, then `npm start` (the first run sets things up as above).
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
| `docs/` | how it works, every feature and its test, releasing; old plans are in `docs/history/` |
| `site/` | the homepage, framecastvr.com |
| `tests/` | the automated tests |

## Privacy and safety

- Everything runs on your PC. The extension only talks to the app on this PC (`127.0.0.1`, port 47810, or 47811 for the Beta) and its helper, which the app sets up the first time it starts
- The app window uses its own Chrome profile (`%LOCALAPPDATA%\Framecast`) separate from your normal Chrome. Browser security stays on: only video files are allowed to be read across sites (`app/video-access.js`)
- `launcher.log` names the sites you opened (not the pages or videos); it stays on your PC
- DRM-protected services (Netflix, Disney+ and similar) can't be shown in VR

## Built with AI, checked by machines and a headset

This app was "vibe coded": a product manager described what they wanted, and an AI coding assistant wrote the code. So don't take its quality on trust.
Every change goes through ESLint, Prettier and about 350 automated tests, which include the real app and the real extension working together in a real Chrome.
What they can't check: SteamVR and the headset themselves (one person tries those), other people's PCs, and whether each website still works. No outside developer has reviewed it yet.

Found something wrong or badly done? Please say so: [CONTRIBUTING.md](CONTRIBUTING.md#weak-spots-we-know-about) lists the weak spots we already know.

## Support Framecast

Framecast is a personal project, vibe coded with an AI coding assistant and tested in a real headset. It's free, and so is Framecast Go. If you'd like more features sooner, a sponsorship on [GitHub Sponsors](https://github.com/sponsors/pconda83-personal) (or **♥ Donate now** on the app's About & donate page) is appreciated and goes into building them.

## License

MIT, see [LICENSE](LICENSE), for everything except the Steam Frame controller models.

The controller models and pictures (`extension/controllers`, `site/img/controllers.webp`) are made from CAD files by Valve Corporation, under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/): credit Valve, keep that licence, no commercial use. Details: [extension/controllers/LICENSE.txt](extension/controllers/LICENSE.txt).
Framecast is not affiliated with Valve.

The [Inter](https://github.com/rsms/inter) font (in `app/fonts` and `extension/fonts`) is by The Inter Project Authors, under the SIL Open Font License 1.1 (`Inter-LICENSE.txt` next to it).
