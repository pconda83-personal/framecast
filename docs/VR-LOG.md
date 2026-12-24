# Reading the VR log

Every VR session writes to `launcher.log`, next to `Framecast.exe` (for the Beta:
`Framecast-Beta-<version>-windows\Framecast Beta\launcher.log`). It stays on your PC. Lines name
sites, never the page or the video.

There are two kinds of VR lines:

| Tag | Written by | What it is |
| --- | --- | --- |
| `[page]` | the player, `page/vr-log.js` | what the player saw |
| `[steamvr]` | the app, `app/steamvr-log.js` | SteamVR's own log (`Steam\logs\vrserver.txt`), shortened |

## One session, start to end

```
[page] Cast in VR clicked; mode flat video 1920x1080
[page] VR session started; visibility visible blend alpha-blend video 1920x1080
[page] first VR frame drawn; inputs 2
[page] timing 1s: frames 90, late 0, worst 12 ms, video frames 30, visible, video 1920x1080 ready 4
...                                     (one timing line a second for the first 30 s)
[steamvr] 4 s after VR started: 3 lines
[steamvr]   22:51:17.900 vrcmd --hidedashboard
[steamvr]   22:51:18.189 chrome connected as OpenXRInstance
[steamvr]   22:51:18.371 chrome: OpenXRInstance -> OpenXRScene
[page] VR session ended after 95.2 s: frames 8560 video frames 2850 covered 0.0 s
[steamvr] VR ended: 1 lines
```

## What the lines mean

- **visibility**:
  - `visible` means you are watching.
  - `visible-blurred` means something of SteamVR's is in front, usually its menu. A second or so
    is normal: SteamVR switching over at the start, or you pressing the Steam button. If it lasts
    the whole session, see "chrome disconnected" below.
  - `hidden` means the player's picture isn't shown at all.
- **timing**:
  - `frames` is how many frames the headset drew that second (90 is perfect).
  - `late` counts gaps over 20 ms, meaning at least one frame was missed. Many late frames mean
    stutter or flicker.
  - `video frames` is how many new pictures the video gave (usually 24–60).
- **`chrome: OpenXRInstance -> OpenXRScene`**: Chrome became the VR app. This is good.
- **`chrome disconnected`, then `chrome connected as OpenXRInstance`**, with no new
  `-> OpenXRScene`: SteamVR took the view away from Chrome. You see your room and controllers, but no
  video.
  - The app logs `Chrome lost the VR view right after starting (SteamVR needs a restart)`.
  - The player then ends VR, says "Restart SteamVR, then press Cast in VR again" on the page, and
    shows your PC desktop in the headset.
  - Cause: the other browser (yours, or Framecast's) connected to SteamVR first. The app moves it behind before
    each start: `VR: casting from the Framecast Browser; the other browser waits behind it`.
  - Restarting SteamVR fixes it too. (Found on 4 December 2026: plain Chrome failed the same way until
    SteamVR was restarted.)
- **`vrcmd --hidedashboard`**: the app closed the SteamVR menu you started from. This happens once
  per start, just *before* VR starts, so SteamVR switches the view only once. Closing it after VR
  had started, or more than once, made the start flicker.
- **`ad: Skip offered: skipped`** (page) and **`ad skipped on www.youtube.com`** (app): YouTube showed
  its Skip button, and the app pressed it (`page/ads.js`, the `skipad` action in `app/actions.js`).
  `no button` means it was gone before the app got there. Ads without a Skip button still play.
- **`quality: asked YouTube for highres`** (8K; or `hd2160` for 4K, the video's best): at VR start, and again after an ad or for the next video,
  the player asked YouTube for its best quality (`page/quality.js`). No line means it was already the
  best, or the site isn't YouTube.
- **`picture: YouTube cube map (360°)`**: YouTube sends this 360° video as the six sides of a cube
  (its MESH format), so VR draws it on a cube (`page/renderer.js`).
- **`quality: stepped down from highres to hd2160 because …`**: the video wasn't playing smoothly, so
  it asked for one quality lower. The reason is one of: `VR was falling behind` (the headset missed
  frames), `the PC was dropping video frames` (it can't decode that quality fast enough), or `the video
  kept waiting for the internet`. VR shows it too ("Lowered to 4K: …"), and later starts on this tab
  begin at the lower quality.
- **Subtitles** (`page/captions.js`) write nothing: they follow the site's own CC switch, and More →
  Subtitles in VR flips that switch.
- **`buttons: app framecast.player`, `buttons: ready`**: the helper that reads X, Y, Menu, View and the
  D-pad (`app/buttons.js`) connected to SteamVR as "Framecast". `buttons: note couldn't register…` means
  it works under a generic name (the Controller Bindings screen won't list Framecast). `buttons: error …`
  says why it couldn't start; `buttons: stopped` when VR ends.
- **`button: like`** (or `favourite`, `menu`, `help`, `restart`, `next`, `formatnext`, `formatprev`): one
  of those buttons was pressed.
- **`control: Paused`** (and every other `control:` line): what a controller press did, the same words
  shown in VR. `control: B held: leave` means B was held (`Bumper held: leave`: the right bumper) for the Leave menu.
- **`SteamVR menu opened`**: the Steam button, or the app's "back to the desktop", opened the menu.

## When something goes wrong

1. Find the session: look for `Cast in VR clicked` near the time it happened.
2. Read the `[steamvr]` lines after it. A problem is named after `--`.
3. If the timing lines show many `late` frames, it is a speed problem: the PC or the site was busy.
   If they show 90 frames and you still saw nothing, it is SteamVR (see above).
