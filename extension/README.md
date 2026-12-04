# Framecast Chrome extension

The extension's one job: **find the video on the page and get it playing in VR, fast.**
It is plain Manifest V3 JavaScript: no build step, no libraries.

## What happens when you click the button

```
click ─► background.js puts card.js on the page
           │
           ├─ a video ──────────► card: format + "Cast in 4…" ─► Cast ─► app: Starting VR… ─► VR
           │                                     └─ wrench ─► app: the page, to adjust first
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
| `card.js` | The glass card drawn on the page (shadow DOM, so the page can't restyle it) |
| `look.js` | Works out a video's format from its picture and title. **Shared with the app** (`page/index.js` includes it) |
| `back.html` / `back.js` | Opened by the app to send a page back to your Chrome, with the reason |
| `launch.html` / `launch.js` | "Framecast isn't open": only when the app couldn't be started |
| `channel.js` | Which app to talk to (normal or Beta); the build rewrites it for the Beta |
| `fonts/` | Inter (SIL Open Font License) |

## Talking to the app

- `POST http://127.0.0.1:<port>/open` with `{ kind: 'video' | 'page' | 'home', url, t, title, page, mode, tune }`.
  The app accepts only its own extension's origin (`app/instance.js`) and checks every field (`app/requests.js`).
- App closed: the native-messaging helper starts it with the same request (`app/native-host.js`).

## Testing

`npm test` runs `tests/extension.test.js` against `background.js` with a pretend `chrome`.
`node scripts/make-store-images.js` redraws the card for the README and store.
