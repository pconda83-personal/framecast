# XR Video Player

Watch web videos in SteamVR on Windows: flat, 3D side-by-side / top-bottom, 180° and 360° (2D and 3D).
Open a page in the app (or click the Chrome extension on any video) and it starts VR by itself.

- Detects the video format from the picture (side-by-side, top/bottom, 180°, 360°) and remembers your choice per page and site
- VR menu: seek, play/pause, format, rotate, size, 3D depth, Room (passthrough around the video), Passthrough (room only)
- Grab and drag: hold the trigger or grip and move your hand to look around
- Home page with VR video sites, 360° tours and 3D movie trailers
- Chrome extension: one click sends the video you're watching (at the same time point), or opens the app when there is no video

## Requirements

- Windows 10 or 11, SteamVR and a headset
- Google Chrome (or Microsoft Edge)
- [Node.js](https://nodejs.org) 18 or newer
- Optional: [Python](https://www.python.org) 3, so the app can open the SteamVR desktop view for you

## Install

```powershell
npm install
pip install --target py openvr
```

Then double-click `register.bat`. It sets up the helper that lets the extension start the app and the `xrplayer://` link (your user account only, no admin rights). Run it again if you move the folder.

### Chrome extension

1. Open `chrome://extensions` and turn on **Developer mode**
2. Click **Load unpacked** and pick the `chrome-extension` folder

## Use

- Start the app with `XR Video Player.vbs` (or `npm start`), or just click the extension on a page with a video
- In the app, open any video page and press **🥽 Play in VR** (it starts by itself when opened from the extension)
- In VR: press the trigger to show the menu; the right stick zooms and turns 180°/360° videos, and clicking it faces the front again
- `node make-bookmarks.js` writes `VR videos bookmarks.html` from `vr-videos.js`, to import into Chrome

## Privacy and safety

- Everything runs on your PC. The extension only talks to the app on `127.0.0.1:47810` and the helper registered by `register.bat`
- The app window uses its own Chrome profile (`%LOCALAPPDATA%\XRVideoPlayer`) with some browser security relaxed so it can read video pictures from other sites. Use it only for watching videos; don't sign in to accounts there
- `launcher.log` lists the pages you opened; it stays on your PC
- DRM-protected services (Netflix, Disney+ and similar) can't be shown in VR

## License

MIT, see [LICENSE](LICENSE).
