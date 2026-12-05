# Framecast Chrome extension

The extension's one job: **find the video on the page and get it playing in VR, fast.**
It is plain Manifest V3 JavaScript: no build step, no libraries.

## What happens when you click the button

```
click ─► background.js puts card.js on the page
           │
           ├─ a video ──────────► card: format + "Cast in 4…" ─► Cast ─► app: Starting VR… ─► VR
           │                    (Change format ► "Open in app first": Cast opens the page in the app
           │                     instead, to adjust before VR; remembered for next time)
           ├─ something to do here ► card: what to do (robot check, sign in, age check, protected video)
           ├─ no video ─────────► the page opens in the app (it can often find the video there)
           └─ not a web page ───► App home
```

While casting, if the page needs your own Chrome (a robot check that won't pass, sign-in, an age
check, a protected video), the app sends it back: `back.html` loads it in your Chrome, the button
shows an amber **!**, and the card says what to do. If VR can't start by itself, the app shows the
page with its panel open and what went wrong.

The app opens by itself if it's closed (the helper on this PC). Only if that fails does
`launch.html` ask you to start it.

## Files

| File | What it does |
|---|---|
| `manifest.json` | Permissions and entry points |
| `background.js` | Service worker: finds the video, sends it to the app, badges, right-click menus, pages coming back from the app |
| `card.js` | The glass card drawn on the page: what it shows and what each button does (shadow DOM, so the page can't restyle it) |
| `card.css` | The card's look (the prototype's dark glass) |
| `look.js` | **The one list of formats** (names, shape, little picture) and working out a video's format from its picture and title. **Shared with the app** (`page/index.js` includes it) |
| `back.html` / `back.js` | Opened by the app to send a page back to your Chrome, with the reason |
| `launch.html` / `launch.js` | "Framecast isn't open": only when the app couldn't be started |
| `welcome.html` / `welcome.js` | Opens once on first install: get the app (turns to ✓ when it's running), pin the button, play a video |
| `pages.css` | The look shared by the extension's own pages (launch, welcome) |
| `channel.js` | Which app to talk to (normal or Beta); the build rewrites it for the Beta |
| `fonts/` | Inter (SIL Open Font License) |

## Talking to the app

- `GET http://127.0.0.1:<port>/ping` → `{ app: 'framecast', version, protocol }`. Before the card shows a video, the
  extension checks `protocol` matches its own `PROTOCOL` (background.js; app/instance.js). If not, the card says
  which one to update. **Raise `PROTOCOL` on both sides when the messages change.**
- `POST http://127.0.0.1:<port>/open` with `{ kind: 'video' | 'page' | 'home', url, t, title, page, mode, picked, tune, ref, protocol }`.
  The app accepts only its own extension's origin (`app/instance.js`) and checks every field (`app/requests.js`).
  It replies `ok`; anything else means another program has the port, and the extension uses the helper instead.
- App closed (or port taken): the native-messaging helper starts it, or hands the request to the open app,
  with the same request (`app/native-host.js`). It also saves which extension called, so the app can send
  pages back to that extension's card after a restart (`%LOCALAPPDATA%\Framecast\extension.json`).

## Finding what went wrong (logs)

Every click gets a short reference like **#k3f9**. It travels with the request, so the same
reference shows in both logs:

- **Extension:** `chrome://extensions` → Framecast → *service worker* → Console. Lines start
  `[Framecast] #k3f9`: the click, what the card showed, what was sent, whether the app answered,
  was started, or couldn't be.
- **App:** `launcher.log` in the app folder. Lines start `#k3f9`: the request arriving, the page or
  App home opening, VR starting (or why not), a page sent back to Chrome.
- **The card itself** writes to the web page's console (F12 → Console, lines `[Framecast] #k3f9`): if the
  extension doesn't answer, when you change the Cast choice, and the first-time countdown tip.
- **The welcome page** writes to its own console whether it found the app running.

Logs name sites, never the full address of what you watched.

## Testing

`npm test` runs `tests/extension.test.js` (background.js, with a pretend `chrome`) and
`tests/card.browser.test.js` (every card button, in a hidden Chrome).
`node scripts/make-store-images.js` redraws the card for the README and store.
