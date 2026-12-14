# Framecast Chrome extension

The extension's one job: **cast the page you're on from this tab** (Cast here, below). Sites stop or
block videos in a browser a program runs, as the Framecast Browser is (YouTube stops after about a
minute; robot checks loop), so the button plays them where you are. If this tab can't show a site's
video in VR (the site won't let the browser read it), the page goes to the Framecast Browser, which can.
It is plain Manifest V3 JavaScript: no build step, no libraries.

## What happens when you click the button

```
click ─┬─ a web page ───────► Cast here: Framecast's player in this tab ─► you press Cast in VR
       │                        └─ the video can't be read here ─► the Framecast Browser, at that moment,
       │                           and from then on for that site (until the app sends it back)
       └─ not a web page ───► App home
right-click → Open this page in Framecast ─► the Framecast Browser (browser bar + countdown) ─► VR
```

If a page in the Framecast Browser needs your own Chrome (a robot check, sign-in, an age check, a
protected video, or a site that keeps stopping its video), the app sends it back: `back.html` loads it
in your Chrome and the button shows an amber **!** saying what to do.

The app opens by itself if it's closed (the helper on this PC). Only if that fails does
`launch.html` ask you to start it.

## Cast here

```
click ─► Chrome asks once: allow Framecast on this site? ─► player.js registered for the site
        (document_start, in the page, so it loads before the site's code and catches a video kept
        off the page) ─► the tab reloads ─► you press play, then Cast in VR on Framecast's panel
        (the app only starts SteamVR: { kind: 'casthere' })
```

`player.js` is the app's own page script (`page/*.js`), made by the build (`page/index.js`
writeExtensionPlayer), not kept in Git. You can take the site permission back on Chrome's extensions page.

The player reaches the app through `relay.js` and the extension (`POST /action { action, arg }`). Any
script on the site could send those messages too, so the extension answers only on Cast here sites and
the app answers only a short list (`app/instance.js` CAST_HERE_ACTIONS: controller models, the font, the
skip-short-clips setting, starting SteamVR and closing its menu, the VR log, the Frame's X, Y, D-pad, ☰ and bumper presses
while VR is on, and the desktop view in the headset for Leave VR → Computer Browser). Before VR the
player asks the extension itself whether the app is open and the extension as new as the app's. Nothing that changes your
library, likes or private marks. **Restart my browser** (when Chrome lost SteamVR) asks you first.

## Files

| File | What it does |
|---|---|
| `manifest.json` | Permissions and entry points |
| `background.js` | Service worker: sends the page to the app, badges, right-click menus, pages coming back from the app, Cast here |
| `player.js` | Made by the build: Framecast's player, for Cast here |
| `relay.js` | Cast here: carries the player's questions to the app (controller models, SteamVR, the VR log) and the answers back; asks you before restarting the browser |
| `back.html` / `back.js` | Opened by the app to send a page back to your Chrome, with the reason |
| `launch.html` / `launch.js` | "Framecast isn't open": only when the app couldn't be started |
| `welcome.html` / `welcome.js` | Opens once on first install: get the app (turns to ✓ when it's running), pin the button, play a video |
| `pages.css` | The look shared by the extension's own pages (launch, welcome) |
| `channel.js` | Which app to talk to (normal or Beta); the build rewrites it for the Beta |
| `fonts/` | Inter (SIL Open Font License) |

## Talking to the app

- `POST http://127.0.0.1:<port>/open` with `{ kind: 'page' | 'home' | 'casthere', url, t, title, file, ref, protocol }`. `file` is the page's video file when it plays a plain one: the app plays it only if the page hits a robot check in its window.
  The app accepts only its own extension's origin (`app/instance.js`) and checks every field (`app/requests.js`).
  It replies `ok`; anything else means another program has the port, and the extension uses the helper instead.
  **Raise `PROTOCOL` on both sides (background.js, app/instance.js) when the messages change**; the app logs a mismatch.
- App closed (or port taken): the native-messaging helper starts it, or hands the request to the open app,
  with the same request (`app/native-host.js`). It also saves which extension called, so the app can send
  pages back to that extension after a restart (`%LOCALAPPDATA%\Framecast\extension.json`).

## Finding what went wrong (logs)

Every click gets a short reference like **#k3f9**. It travels with the request, so the same
reference shows in both logs:

- **Extension:** `chrome://extensions` → Framecast → *service worker* → Console. Lines start
  `[Framecast] #k3f9`: the click, what was sent, whether the app answered, was started, or couldn't be.
- **App:** `launcher.log` in the app folder. Lines start `#k3f9`: the request arriving, the page or
  App home opening, VR starting (or why not), a page sent back to Chrome.
- **The welcome page** writes to its own console whether it found the app running.

Logs name sites, never the full address of what you watched.

## Testing

`npm test` runs `tests/extension.test.js` (background.js, with a pretend `chrome`) and
`tests/e2e.test.js` (the real extension and app: the button opens the page in the app).
