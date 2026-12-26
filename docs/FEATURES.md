# Every feature, and how we know it works

One page for product owners and developers. For each feature, the table gives:

- what you see,
- where the code is,
- how it's checked: by automated tests, which run on every change, and in a real headset,
- what it can't do.

**Headset** has three values:

- ✅ seen working in a Steam Frame (with the date)
- 🔜 built and tested automatically, still to try in the headset
- — not needed

Before a release, run the headset check (below), then [MANUAL-TEST.md](MANUAL-TEST.md) in the headset, with a video for each kind of picture. To find out what went wrong in a
headset test, read `launcher.log` with [VR-LOG.md](VR-LOG.md).

## Getting a video into the headset

| Feature | What you see | Code | Automated test | Headset | Can't do |
|---|---|---|---|---|---|
| One click from Chrome | The Framecast button opens the page in Framecast, which finds the video, counts down and casts it | `extension/`, `app/browser.js` | `e2e.test.js`, `extension.test.js` | ✅ | DRM services (Netflix, Disney+) |
| One Framecast at a time | Opening Framecast again brings up the open one; opening the Beta closes the normal app (and the other way round), so two never fight over SteamVR | `app/instance.js`, `launcher.js` | `instance.test.js` | — | |
| Is Framecast installed? | Without the app, the extension says "Get the Framecast app first" and links to it | `extension/background.js`, `extension/launch.js` | — (checked by hand, 2026-12-05) | — | |
| Go straight to VR | Off by default. On: picking a video (App home), or pressing the Framecast button on one (your Computer Browser), counts down (Settings → Countdown, 3-30 s, 5 at first) with Cancel, then starts VR; in your Computer Browser, if you have not clicked the page in the last few seconds, your next click anywhere on it starts VR. Off: in your Computer Browser, one click on the video plays it and starts VR (the panel says "Click the video to watch it in VR"); a click elsewhere on the page stays yours. Pressing the Framecast button also starts SteamVR if it's off, so it's ready by your click; if it's still starting, the panel says so and your next click on the video tries again. Switched in App home → Settings | `app/browser.js` (`autoStartVR`), `page/panel-cast.js`, `page/panel-auto.js` | `e2e.test.js`, `cast-here.browser.test.js`, `panel.browser.test.js` | 🔜 (countdown) | Sites with their own VR player (other than DeoVR and AirPano videos): you're offered Open in Computer Browser |
| Browser bar | Every page has a bar: the Framecast mark, ← → ↻, the address (type one and press Enter), ⌂ App home, and Loading page → Finding video → Video ready. It slides away once the video is ready and comes back at the top of the window. The first time, a tip explains the Framecast Browser and your Computer Browser (again from the mark, and in Help) | `page/bar.js` | `panel.browser.test.js` | 🔜 | It sits over the top of the page while shown |
| Taking over DeoVR and AirPano | DeoVR: Framecast presses its play and casts its video itself (DeoVR draws it off the page, up to 8K). AirPano videos: their YouTube player opens on YouTube, where Framecast plays it | `page/videos.js` (`TAKE_OVER`), `page/panel-video.js` | `videos.browser.test.js` | 🔜 | AirPano's 360° photos keep their own VR button |
| Format found for you | Flat, 3D, 180° and 360° are worked out from the picture | `page/formats.js`, `page/look.js` | `formats.browser.test.js` | ✅ | Unusual layouts: pick it in the Format list |
| YouTube's own format and cube map | On YouTube, the format comes from YouTube's player (360°, 3D 360°, VR180); its cube-map 360° videos (MESH) are drawn on a cube, with no lines at the seams | `page/formats.js` (`youTubeFormat`), `page/renderer.js` (`cubeMap`) | `formats.browser.test.js`, `vr-drawing.browser.test.js` | 🔜 | YouTube's VR180 layout not yet checked in the headset; 3D cube maps not handled |
| Waits for SteamVR | If SteamVR is still starting, Cast in VR waits up to 4 s, then explains what to do | `page/vr-start.js` (`waitForHeadset`) | — | 🔜 | Can't wait longer: Chrome only starts VR within a few seconds of a click |

## Watching

| Feature | What you see | Code | Automated test | Headset | Can't do |
|---|---|---|---|---|---|
| Steady start | The picture appears once VR is smooth, with no flicker. Then the video plays by itself, once enough has loaded | `page/steady.js` | `vr-playing.browser.test.js` | 🔜 | |
| SteamVR menu closed for you | The SteamVR menu you started from closes once, just before VR starts | `page/vr-start.js`, `app/steamvr.js` | `steamvr-log.test.js` | ✅ 2026-12-05 | |
| Every VR button | Play/pause, back and forward 10 s, the timeline, previous, next, like, favourite, format, size, depth, rotate, room, passthrough, speed, subtitles, pin, help, leave | `page/vr-actions.js`, `page/vr-menu.js` | `vr-buttons.browser.test.js` presses each one; a new button without a check fails it | ✅ | |
| Hide the menu | The eye button hides the menu, paused too, to look around; the trigger brings it back. Format taps go through every format | `page/vr-menu.js`, `page/vr-front.js` | `vr-buttons.browser.test.js` | 🔜 | |
| Skip ads | A YouTube ad is skipped as soon as YouTube offers Skip | `page/ads.js`, `app/actions.js` (`skipad`) | `playing-well.browser.test.js`, `vr-playing.browser.test.js` | ✅ 2026-12-05 | Ads without a Skip button still play. YouTube only |
| Skip ads, off | Settings → Skip ads (on unless you turn it off). Off: Cast in VR waits while a YouTube ad plays, and VR starts by itself when it is over; an ad during the video plays in VR | `page/ads.js` (`adOver`), `page/panel-cast.js`, `keeppress` in `app/actions.js` and `extension/background.js` | `cast-here.browser.test.js`, `vr-playing.browser.test.js`, `e2e.test.js` | 🔜 | Only YouTube says that an ad is playing. Your press is kept alive while it waits, on YouTube only |
| Ad card in VR | While a YouTube ad plays: how long is left, and a Skip ad button once YouTube offers Skip (point and pull the trigger) | `page/vr-ad.js`, `page/ads.js` (`pressSkip`) | `vr-playing.browser.test.js` | 🔜 | Presses YouTube's own Skip, so an ad without one plays out |
| Subtitles | More → Subtitles shows the site's subtitles under the picture | `page/captions.js` | `vr-menu.browser.test.js` | 🔜 | Only when the video has subtitles |
| Best quality, kept smooth | YouTube plays its best, 8K included, in VR; if the headset falls behind, one step lower at a time (not below 720p), and back up after 30 smooth seconds, twice at most. The first 5 seconds of VR lower nothing | `page/quality.js` | `playing-well.browser.test.js` | ✅ 2026-12-05 (4K smooth; 8K dropped to 57 frames a second on one test: the step-down handles that) | Slow internet may pause to load. YouTube only |
| Recovers when the site's player dies | If YouTube shows "Something went wrong", the video is loaded again inside VR at the same moment (no VR restart, so no flash of your room), saying so in VR. If that fails, VR restarts once at that moment (at most once every 5 minutes, said first); after that VR ends and the panel shows Open in my Chrome | `page/recover.js`, `page/vr-video.js` | `vr-playing.browser.test.js` | 🔜 | |
| Problem steps | Outside VR, when a page can't be cast (the site's player broke, a robot check, sign-in, age check, a protected video, no video), the panel opens with one big next step, what was tried, and other ways, each saying where it happens: In Framecast Browser or In Computer Browser. A broken player reloads once by itself first; a fix is never offered twice | `page/steps.js`, `page/panel.js` | `panel.browser.test.js` | 🔜 | Replaced the amber Refresh video button (2026-12-06) |
| Your controllers in VR | The real Steam Frame controllers (Valve's models, read from your SteamVR install) follow your hands all the time. A label beside each button says what it does (switch them On / Off in Help or More) | `app/controller-models.js`, `page/controllers.js`, `page/renderer.js` (`drawModel`) | `controller-models.test.js`, `vr-drawing.browser.test.js` | 🔜 | Not shown in Passthrough (you see the real ones). Simple shapes if SteamVR's model files aren't found |
| Every controller button | Right hand: A play/pause, B or bumper menu (hold: leave VR), X 👍, Y ♡, stick skip/volume. Left: D-pad start again/next/format, stick rotate 90°/size, bumper passthrough: none, partial, full (also in More; every video starts with none). Labels on the controllers: in More. Each press says what it did. Change any in SteamVR → Controller Bindings → Framecast | `page/controls.js`, `page/vr-input.js`, `page/vr-actions.js`, `app/buttons.js`, `app/vr-input/` | `vr-buttons.browser.test.js`, `buttons.test.js`, `vr-menu.browser.test.js` | 🔜 | ⧉ is SteamVR's own passthrough (it ends VR); Framecast leaves it and ☰ alone. The Steam button stays SteamVR's. X, Y, the bumpers and D-pad need SteamVR running on this PC |
| Grab the picture, room, passthrough | Drag with your hand; see your room around the screen, without VR restarting | `page/vr-input.js`, `page/vr-actions.js`, `app/room-colour.js` | `vr-buttons.browser.test.js`, `vr-passthrough.browser.test.js`, `room-colour.test.js` | ✅ | |

## The app and your library

| Feature | What you see | Code | Automated test | Headset | Can't do |
|---|---|---|---|---|---|
| App home, Favourites, History, likes | Lists on the app's home page | `app/start.html`, `app/library.js` | `home-buttons.browser.test.js`, `library.test.js` | — | |
| Like from App home | 👍 on video and site tiles, beside the heart: the same Like as in VR. Likes are shared with everyone (Most liked); the heart (Favourites) is only yours. Liked sites are listed apart, as Most liked sites at the top of Sites, never with the videos. Paste puts a link in the box; Cast opens it and starts VR by itself (Go straight to VR) | `app/start.html` | `home-buttons.browser.test.js` | — | A liked site is told apart from a video by its address (one of ours, one you added, or a site's front page) |
| Most liked | Anonymous like counts from everyone; never private or 18+ ones: those likes are not sent, and one shared before you made it private is taken back | `app/likes.js`, `cloud/likes` | `likes.test.js` | — | Off with Settings → Share my likes |
| My sites | Sites → **Add a site** (a name and an address; https:// is added if missing): kept in My sites at the top of Sites, with Remove, Like, the heart and Private | `app/start.html`, `app/library.js`, `app/actions.js` (`mysite`) | `home-buttons.browser.test.js`, `library.test.js` | 🔜 | |
| Moderation | Adult sites and titles are never shared or listed; **Report** on a shared video hides it for you, and for everyone after reports from 3 networks on one day; the owner decides last | `app/blocked.js`, `app/likes.js`, `cloud/likes`, `scripts/counter.js` | `moderation.test.js`, `likes.test.js`, `likes-worker.test.js`, `home-buttons.browser.test.js` | 🔜 | A word and site list misses some |
| Private videos | **Show private** in the left menu (the same as Settings → Private videos): videos and sites you make private, and adult sites. Hidden every time the app starts; turning it on always needs your 4-digit PIN (chosen with the 18+ agreement the first time). While on, Top likes, History, Favourites, Recommended and Sites each show two sections: Public, then 🔒 Private, which holds only your own (Recommended has none; private sites: Private sites under Sites). Off: one list, public only. **Only private** (under Show private) hides the public ones; it's remembered, even after a restart, and filters again once Show private is back on. **Never on Home**: Home is always public, and says where private videos are while Show private is on. Make a video or a site private from its tile (the lock beside Like and the heart); private sites get their own **Private sites** section under Sites while Show private is on. A video can also be made private from the panel (Make this video private) or More → Private video in VR | `app/start.html`, `app/library.js`, `page/panel.js`, `page/vr-actions.js` | `home-buttons.browser.test.js`, `library.test.js`, `vr-buttons.browser.test.js` | 🔜 | |
| Only private | A smaller switch under Show private in the left menu, there only while Show private is on: Top likes, History, Favourites and Sites show only your private videos (Recommended is empty). Off at every start. Home stays public | `app/start.html` | `home-buttons.browser.test.js` | 🔜 | |
| Skip short clips | Settings → Skip short clips (0–60 s, 30 s at first): shorter videos, and videos shown under 400 px wide, are previews or ads and are never picked to cast | `page/videos.js`, `app/library.js` | `videos.browser.test.js`, `library.test.js` | 🔜 | |
| Troubleshooting guide | Help → Troubleshooting guide opens `docs/TROUBLESHOOTING.md` in your Chrome: what to do for each problem, including the ones Framecast can't fix | `app/start.html` | `home-buttons.browser.test.js` | — | |
| Welcome page knows an installed app | The extension's welcome page asks the app's helper whether Framecast is installed (without starting it): installed but closed shows ✓ installed and Start Framecast, not Download | `extension/welcome.js`, `app/native-host.js` | `welcome.browser.test.js` | 🔜 | |
| Updates | "Update available" on App home | `app/updates.js` | `updates.test.js` | — | |
| Error reports | Report it opens a filled-in email to support; Save full report makes one file with the logs to attach; Settings → Error log | `app/errors.js`, `app/full-report.js`, `extension/report.html` | `errors.test.js`, `full-report.test.js`, `report.browser.test.js` | — | |

## Finding out what went wrong

| Feature | What it gives | Code | Automated test |
|---|---|---|---|
| VR log | One line a second for 30 s, visibility, stalls, a summary per session | `page/vr-log.js` | `playing-well.browser.test.js` |
| Headset check | Casts real YouTube videos to the Steam Frame through the running app, presses Play/Pause and ±10 s, and writes PASS/FAIL to `headset-check.log` | `scripts/headset-check.js` | run by hand: `node scripts/headset-check.js --beta` |
| Playback test | Plays each video in `scripts/playback-test/videos.json` in the headset for 60 s and measures speed, frames shown and dropped (and whether drops only happen while the page is hidden), stalls, pauses, late headset frames and quality step-downs. Adds results to `playback-results.jsonl` beside launcher.log, to compare runs | `scripts/playback-test/run.js` | run by hand: `node scripts/playback-test/run.js` (not in the app) |
| Testing without the headset | SteamVR's pretend headset switched on and off (`pretend-headset.js`), and a script that casts a test video to it the way Cast here does and says whether VR started (`vr-cast-test.js`) | `scripts/pretend-headset.js`, `scripts/vr-cast-test.js` | `pretend-headset.test.js`; the cast script is run by hand | ✅ 2026-12-06 (VR started, about 79 frames a second) | No controllers in the pretend headset |
| Starts SteamVR | When a video is opened for VR, or Cast in VR finds no headset, Framecast starts SteamVR if it's off (its own vrstartup.exe) and waits for the headset; says so if SteamVR isn't installed | `app/steamvr.js` (`startSteamVR`), `app/browser.js` | `steamvr-start.test.js`, `page.browser.test.js` | 🔜 | |
| SteamVR's side | SteamVR's own lines about each start, and the problem named ("Chrome lost the VR view: restart SteamVR") | `app/steamvr-log.js` | `steamvr-log.test.js` |

## Known open problems

- **YouTube's "Something went wrong" after about 40 s to a few minutes.** Seen on 2026-12-05 and 2026-12-24 (at 60 s).
  A YouTube video picked in Framecast now opens in your Computer Browser (`app/youtube.js`); without the extension
  it still plays in Framecast's window and stops.
  It isn't caused by Framecast's own code: a plain Chrome started the way the app starts it, with no
  Framecast page script and no VR, showed the same error after 50 s. Likely causes, not yet told
  apart: the browser says it's controlled by a program (`navigator.webdriver` is true), or the
  fresh profile isn't signed in to YouTube. Framecast recovers by itself (see above). The app will
  not hide from YouTube's checks.
- **SteamVR can drop the picture** just after VR starts, so you see only your room and controllers. Cause found
  24 December 2026: two browsers connected to SteamVR, and the one casting connected last. The app now puts the
  one you cast from first (`app/one-browser.js`), checks that the picture held, and starts VR again once if not.
- **Only when you ask:** opening Framecast starts SteamVR; pressing the button in your own Chrome starts Framecast without a window
  (`app/background.js`) and SteamVR, and it closes again once you're done. Settings → Ready in the background (off by default) also
  starts it with Windows (`app/autostart.js`), for a quicker first cast. Tests: `BACKGROUND: …`.
