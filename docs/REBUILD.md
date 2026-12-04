# Rebuild: from the prototype to the real app

The real app and extension are rebuilt to match the clickable prototype (`design/prototype/index.html`)
and renamed to Framecast. Work happens on the `rebuild` branch and follows [RELEASING.md](RELEASING.md):

1. **Integ:** every push to `rebuild` runs the GitHub Checks (lint, tests, build).
2. **Staging (Beta):** when a group of steps is done and checked, it is merged into `main` and tagged
   `v1.1.0-beta.N` for testers.
3. **Production:** only after the feedback round and the final changes. Not part of this work yet.

Code follows the rules in [CONTRIBUTING.md](../CONTRIBUTING.md#code-style): short, plain, commented.

## Steps

Each step is saved (committed and pushed) as soon as it works. ✅ done · ⏳ in progress · ⬜ not started

| # | Step | Status |
|---|---|---|
| 0 | `rebuild` branch, Checks run on it, this plan | ✅ |
| 1 | Rename to Framecast: names, data folder, helper, link type; old Beta installs move over ([RENAME.md](RENAME.md)). The "now called Framecast" note is on Home (step 2); README and docs renamed | ✅ |
| 2 | Home page: sidebar, Home, Sites, Top videos, Favourites, Get started, Help, Settings, themes, "now called Framecast" note. History and "Go straight to VR" move to step 7 | ✅ |
| 3 | Player bar: previous/next around play (along the Home row you started from, else the site's own Next), quiet Like/Favourite shared with Home (app/library.js), format tap to cycle and hold to pick | ✅ |
| 4 | Help card with a "Pin on controllers" switch: a label card floats above each controller and changes with what you are doing (menu open, picking a format, 180°/360°, dragging) | ✅ |
| 5 | Extension card: the format it will open as (guessed from the title, else Auto), sends itself after 4 s, Change format, Send now, ⌂ App home top right. The picked format goes through to the player (`mode` in the request) | ✅ |
| 6 | Content: adult sites off by default, 18+ agreement, optional PIN asked when App home opens (with "Continue without adult content"), Mark as 18+ / Not 18+ on Sites tiles, automatic marking from a site's adult label (RTA / rating meta). Adult sites show only in an 18+ group under Sites, never on Home or Top videos. Sharing marks with everyone waits for the cloud service (step 8) | ✅ |
| 7 | One video, one place: video keys from links (app/video-key.js), no duplicates in Favourites, likes, History or any row; "Saved before" warning for a near-identical title (Open it / Don't save / Save anyway); History in the sidebar; "Go straight to VR" setting (off by default) | ✅ |
| 8 | Anonymous like counter: `cloud/likes` (Cloudflare Worker, one like per install per video, hourly limit per address, adult sites never sent), `app/likes.js`, "Most liked" group in Top videos, PRIVACY.md updated. **Not online yet:** deploy it (cloud/likes/README.md) and set `LIKES_URL`; until then nothing is sent | ✅ |
| 9 | Beta `v1.1.0-beta.1` published (pre-release, 2026-12-04). Waiting on: the headset checklist and feedback, then `beta.2` fixes; production only after that | ⏳ |

## Notes for whoever picks this up

- Read the step's part of the prototype first; it is the spec.
- Run `npm test` and `npm run lint` before every push.
- Update the table above in the same commit as the work.
- The logo lives in `design/brand/framecast-logo.svg`. After changing it, run `node scripts/make-icons.js` (icons, `logo.svg` copies) and copy its path data into `page/vr-menu.js` (LOGO).
