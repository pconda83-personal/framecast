# Chrome Web Store kit

Everything for publishing the extension, field by field, in the order the
[Developer Dashboard](https://chrome.google.com/webstore/devconsole) asks for it.

**Files**
- Package to upload: `dist/XR-Video-Player-extension-<version>-chrome-web-store.zip` (made by `npm run build`; the same extension without the `key`, which the store doesn't accept)
- Screenshots (1280×800): `store/screenshot-1-home.png`, `store/screenshot-2-vr-menu.png`
- Small promo tile (440×280): `store/promo-small.png`
- Icon: taken from the package (`icon128.png`)
- Remake the images any time with `node scripts/make-store-images.js`

---

## Package

Upload the store ZIP above.

## Store listing

**Description** (paste as is):

```
Watch web videos in your VR headset with one click. For Windows PCs with SteamVR.

Play a video in Chrome, click the XR Video Player button, and it opens in the free XR Video Player app on your PC, at the same time point, and starts VR in SteamVR. On a page with no video, the button just opens the app.

Windows only: this extension needs the XR Video Player app for Windows 10 or 11 (free, open source) and SteamVR.
On Mac, Linux or ChromeOS the button can't do anything.
https://github.com/pconda83-personal/xr-video-player/releases/latest
Download it, unzip it and start it once. After that, the button starts the app by itself, even when it's closed.

In the headset
• Flat, 3D side-by-side and top/bottom, 180° and 360° videos (2D and 3D)
• The format is detected from the picture and remembered per site
• Grab the picture with your controller and drag it to look around
• See your real room around the video (passthrough), resize the screen, adjust 3D depth, rotate sideways videos
• A home page full of VR video sites, 360° tours and 3D trailers

Works with Steam Frame, Valve Index, Quest (Link / Air Link / Virtual Desktop) and other SteamVR headsets.
DRM-protected services such as Netflix and Disney+ can't be shown in VR.

Privacy: nothing is collected. The extension only passes the page and video you click on to the app on your own PC.
```

**Category:** Entertainment
**Language:** English

**Graphic assets:** the icon comes from the package; upload the two screenshots and the small promo tile. (Marquee tile: not needed.)

**Additional fields**
- Official URL: leave as *None* (needs a verified domain)
- Homepage URL: `https://github.com/pconda83-personal/xr-video-player`
- Support URL: `https://github.com/pconda83-personal/xr-video-player/issues`
- Mature content: No

## Privacy practices

**Single purpose:**

```
Sends the video (or page) the user is watching to the XR Video Player app on the same PC, so it can be watched in a VR headset; with no video on the page, it opens that app.
```

**Permission justification**

| Permission | Justification (paste) |
|---|---|
| `activeTab` | `Only when the user clicks the button or a menu item, the extension reads the current tab's address, title and the video playing in it, to send that video to the XR Video Player app.` |
| `scripting` | `Used with activeTab, only after the user's click, to find the main video on the current page (its address, size and time point) and pause it while it continues in VR. No code is downloaded; the script is part of the extension.` |
| `contextMenus` | `Adds right-click items "Open this video in XR Video Player", "Open link in XR Video Player" and "Open XR Video Player home".` |
| `nativeMessaging` | `Starts the user's locally installed XR Video Player app when it is closed, by passing it the video the user chose. Only the app's own helper (com.xrvideoplayer.launcher) is contacted.` |
| Host permission `http://127.0.0.1:47810/*` | `This is the XR Video Player app running on the user's own PC (local address, never leaves the computer). The extension sends it the video the user chose when the app is already open.` |

**Are you using remote code?** No, I am not using remote code.

**Data usage:** tick **none** of the data types. The extension reads the current page's address and video only after the user's click and hands them to an app on the same computer; nothing is sent to the developer or any server, and nothing is stored.

Then tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** `https://github.com/pconda83-personal/xr-video-player/blob/main/PRIVACY.md`

## Distribution

- Payments: Free
- Visibility: **Public** (or **Unlisted** first, to try it: only people with the link can find it)
- Regions: All regions

## After it's approved

1. Copy the extension's ID from the dashboard (32 letters, at the top of the item page)
2. Put it in `app/setup.js`: `const STORE_IDS = ['<the id>'];`, then commit, push and build a new release
3. In the README and the app's start page, point people to the store link instead of Developer mode
