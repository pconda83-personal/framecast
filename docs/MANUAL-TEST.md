# Manual test in the Steam Frame

About 20 minutes. One video for each kind of picture, plus the things only a person can judge
(flicker, sharpness, depth). Keep the app's log open on the PC while you test: each step says which
lines to look for.

## Before you start

1. SteamVR running, headset on your head (asleep, it draws only a few frames a second and every
   result is wrong).
2. Framecast Beta open (the newest one: App home → the version in the corner).
3. On the PC, open PowerShell and run this. It shows the log's VR lines as they happen:

```powershell
Get-Content -Wait -Tail 0 ((Get-Content "$env:LOCALAPPDATA\Framecast-Beta\setup.json" | ConvertFrom-Json).dir + '\launcher.log') | Select-String 'VR|quality|ad:|player|steamvr|error'
```

Send a video with the Framecast button in Chrome (the card counts down, then the app plays it in VR).

## The test videos

| # | Kind | Video | What you should see |
|---|---|---|---|
| 1 | Flat (normal video) | [Big Buck Bunny](https://www.youtube.com/watch?v=aqz-KE-bpKQ) | A big flat screen in front of you |
| 2 | 360° | [360° test video](https://www.youtube.com/watch?v=vpMNkolKO40) | The picture all around you; turn your head |
| 3 | 360° (aerial, YouTube cube map) | [AirPano: Caribbean](https://www.youtube.com/watch?v=CIn-TjElcGw) | All around you, sharp horizon, no lines at the seams; log says `picture: YouTube cube map (360°)` |
| 4 | 360° 3D | [A Relaxing Day at the Beach](https://www.youtube.com/watch?v=ioVU8ZIrVl4) | All around you, with depth (close things look close) |
| 5 | 180° 3D (VR180) | [Iceland & Beyond: VR180 Showreel](https://www.youtube.com/watch?v=4SuahQ5YRhg) | Half a sphere in front, strong depth, black behind you |
| 6 | 3D movie (side by side) | [3DMTrailers](https://www.youtube.com/channel/UCmox2bgR173KUmeh_iYjTRg/videos), any trailer | A flat screen with depth; if you see two pictures side by side, Format → 3D SBS |
| 7 | Not YouTube: 180°/360° | [DeoVR: 180° videos](https://deovr.com/categories/180-vr), any free one | As 5 (or 2 for 360°) |
| 8 | Not YouTube: 3D movie | [3D Cinema Online](https://www.3dstreaming.org/), any video | As 6 |
| 9 | A site with its own VR player | [Kuula](https://kuula.co/explore), any tour | Framecast offers **Open in Chrome** instead of starting VR itself |
| 10 | Subtitles | Any [TED talk](https://www.youtube.com/@TED/videos) | More → Subtitles: On shows the words under the picture |

## For each video (1 to 8)

| Check | Pass | Log lines |
|---|---|---|
| It starts | VR within about 10 s of the countdown | `starting VR automatically`, `VR session started` |
| No flicker at the start | The picture appears once, steady; no switching between the SteamVR menu and the video | `VR steady after … ms: playing` (under 1000 ms is good) |
| Right format | Not stretched, not doubled, the horizon level | `format 360mono …` names what it picked |
| Smooth | No judder when you turn your head | `timing …: frames 85–90, late 0–3` (a few late at the start is fine) |
| Sharp | Not blurry | `quality: asked YouTube for highres` (8K) or the video's best, like `hd2160` (4K); `quality: stepped down from highres to hd2160 because …` means it lowered it, and says why (VR falling behind, video frames dropped, or internet too slow); VR shows it too |
| Buttons | Pull the trigger for the menu: Pause, Play, Back 10 s, Forward 10 s, the timeline | — |
| Ads | A YouTube ad with Skip is skipped by itself | `ad skipped on www.youtube.com` (not `still there`) |
| Leaving | Menu → Leave → App home brings back the app home | `VR session ended` |

## Controller buttons (once, on any video)

Each press shows a short message in front of you. The log line for each is in the right column.

| Press | Pass | Log lines |
|---|---|---|
| VR starts | — | `buttons: app framecast.player`, `buttons: ready` |
| A | Pauses, then plays | `control: ⏸ Paused` / `control: ▶ Playing` |
| B (quick) | Menu shows / hides; the video keeps playing | `control: B menu` |
| B held | "Keep holding to leave VR…", then the Leave menu | `control: B held: leave` |
| Right bumper (quick, then held) | As B; the menu doesn't flash; Leave stays open when you let go | `button: menu`, `control: Bumper menu`, `control: Bumper held: leave` |
| ☰ Menu | Framecast does nothing | none |
| X / Y | 👍 Liked / ♡ Saved (press again to undo) | `button: like`, `button: favourite` |
| Right stick ←→ (then hold) | Skips 10 s; held, it repeats and speeds up to 30 s | `control: +10 s` |
| Right stick ↑↓ | Volume | `control: 🔊 …%` |
| Right stick click | The picture comes back in front of you | `control: Reset view` |
| Left stick ←→ | Picture turns 90° (kept for this video next time) | `control: ↻ Rotated 90°` |
| Left stick ↑↓ | Larger / smaller screen | `control: Size …%` |
| D-pad ← (once, then twice quickly) | Back to the start; twice: previous video | `button: restart` |
| D-pad → | Next video | `button: next` |
| D-pad ↑ / ↓ | Next / previous format | `button: formatnext` |
| More → Passthrough: Partial, Full, None | Partial: your room around the video. Full: only your room. None: the video alone. The first one fades to black, then VR restarts; later ones switch at once. The next video starts with None | `restarting VR see-through for partial passthrough` |
| Left bumper | None, partial, full, and round (360° video: none, full); the menu doesn't flash | `button: fullpassthrough`, `control: Full passthrough: video hidden` |
| More → Labels on controllers | The labels on the controllers go off, and on again | `click labels` |
| Menu open | A label beside each button on both controllers | — |
| SteamVR → Controller Bindings | "Framecast" is listed with these defaults | — |

No `buttons: ready`? The log line before it says why (`buttons: error SteamVR not running`, …). A, B and the sticks still work without it.

## Watch one long video (3+ minutes)

Play video 1 or 3 for at least 3 minutes. YouTube's player sometimes stops in the app's Chrome
("Something went wrong").

- Pass: the picture goes away for a few seconds and VR comes back at the same moment by itself.
- Log: `site player stopped at …`, `opening it again at …`, then `starting VR automatically` again.
- If VR doesn't come back, the log says why: look for `auto VR waiting: …`.

## Write down

For anything that fails: the video number, what you saw, and the time. The log lines around that
time say what happened; send them with Settings → Error log → Report it, or paste them into the chat.
