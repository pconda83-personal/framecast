# Renaming XR Video Player to Framecast

Status: plan, not started. Name chosen 2026-12-03 (see the prototype, which already says Framecast).
The old US trademark FRAMECAST (Reg. 4966363) is dead: cancelled 2022-12-09 (USPTO TSDR, checked 2026-12-03).

## Why now

The normal app has never been released: `v1.0.0` isn't tagged, and there's no Chrome Web Store item yet.
Only Beta testers (`v1.0.0-beta.1`, `v1.0.0-beta.2`) have it installed. Renaming before `v1.0.0` means:

- one small group to move over (Beta testers), instead of everyone
- no store listing to rename, and no store reviews under the old name
- the first public release goes out under the final name

**Recommendation: finish the rename, ship it as `v1.0.0-beta.3`, and only then tag `v1.0.0`.**

## The new names

| What | Today | After |
|---|---|---|
| App name (Start menu, window, Installed apps) | XR Video Player / XR Video Player Beta | Framecast / Framecast Beta |
| Subtitle and store description | – | VR Video Player for SteamVR |
| The exe | `XR Video Player.exe` | `Framecast.exe` / `Framecast Beta.exe` |
| Settings and data folder | `%LOCALAPPDATA%\XRVideoPlayer` (`-Beta`) | `%LOCALAPPDATA%\Framecast` (`-Beta`) |
| Extension helper | `com.xrvideoplayer.launcher` (`.beta`) | `com.framecast.launcher` (`.beta`) |
| Link type | `xrplayer://` / `xrplayer-beta://` | `framecast://` / `framecast-beta://` |
| Installed apps key | `XRVideoPlayer` (`-Beta`) | `Framecast` (`-Beta`) |
| Extension name | Open in XR Video Player | Framecast – VR Video Player |
| Release files | `XR-Video-Player-…zip` | `Framecast-…zip` |
| GitHub repository | `pconda83-personal/xr-video-player` | `pconda83-personal/framecast` |

These stay the same:

- **Ports** (47810 / 47811): they carry no name.
- **Extension IDs.** They come from the extension's key, not its name, so the Beta extension keeps
  `lfmfgbjhpeajhaikhgeeandapfjnhmmc`.
- **Internal names nobody sees** (`XRVP_…` settings for tests, `xrvp-…` page storage keys, `__xrvpError`).
  Renaming them adds risk for no visible gain. They can change later in a quiet clean-up.

## Steps

### 1. Rename in the code
Everything comes from `app/channel.js` and `extension/channel.js`, so most of it is one change there:
the name, data folder, helper, link type and Installed apps key. Then go through the visible text:
`app/start.html`, `page/panel.js`, `page/vr-session.js`, `extension/manifest.json`, `extension/launch.*`,
`app/uninstall.ps1`, `app/focus-chrome.ps1`, `scripts/build-release.js`, `scripts/make-exe.js`,
`.github/workflows/release.yml`, `XR Video Player.vbs` (becomes `Framecast.vbs`),
`Uninstall XR Video Player.bat` (becomes `Uninstall Framecast.bat`), and the tests. About 50 files mention the name.

### 2. New look: icons
The brand mark from the prototype goes into the app icon (exe, shortcuts, Installed apps) and the extension
icons (`scripts/make-store-images.js`). Orange for the Beta, as already planned.

### 3. Moving existing Beta installs over (the careful part)
When the new app starts for the first time, `app/setup.js` looks for the old install and hands it over:

1. **Old app still running?** It answers on the same port (47811) and says `xr-video-player` when asked.
   The new app must recognise that, ask it to close (or tell the tester to close it), and never hand the
   video over to the old app by mistake.
2. **Move the data folder.** `%LOCALAPPDATA%\XRVideoPlayer-Beta` becomes `%LOCALAPPDATA%\Framecast-Beta`.
   Everything comes along: history, favourites, settings, the error log, and the app window's own browser
   profile, so sign-ins on video sites are kept. It's a move on the same drive, so it's instant.
   If the new folder already exists, merge nothing: keep the new one and leave the old one alone.
3. **Remove the old registrations.** Old helper, old `xrplayer-beta://` link, old Installed apps entry and
   old shortcuts: the same list `app/uninstall.ps1` removes, minus the data (already moved).
4. **Tell the tester once.** The home page says: "XR Video Player is now Framecast. Your history,
   favourites and settings came along. You can delete the old app folder: <path>."
5. **Record it** in `setup.json`, so it runs only once.

The normal app gets the same code (`XRVideoPlayer` to `Framecast`). It will find nothing today, but it's
free insurance for anyone running from source.

### 4. Old and new versions must work together
Chrome may update the extension before or after the app is updated, so for a few versions:

- **The new extension** tries `com.framecast.launcher` first, then the old `com.xrvideoplayer.launcher`.
  The same goes for the links: `framecast://`, then `xrplayer://`.
- **The new app** also registers the old `xrplayer://` link (pointing at the new exe), so an old extension
  can still start it. `app/requests.js` accepts both link types.
- Remove the old names in a later release (for example, at `v1.1`).

### 5. Updates
- **Old Beta, update check:** it asks GitHub for `pconda83-personal/xr-video-player`. After the repository
  is renamed, GitHub forwards that address to the new one, so the old app still sees the new release and
  shows "Update available". Its Download button opens the releases page, which also forwards.
- **New app:** `package.json` gets the new repository address, so it checks the new one directly.
- **Release notes for `v1.0.0-beta.3`** start with: "XR Video Player is now called Framecast. Unzip it
  anywhere and start it: your settings move over by themselves."

### 6. Rename the GitHub repository
Do it in the same change as the code (GitHub → Settings → Rename). GitHub forwards the old web, clone
and API addresses, but update every link we own anyway: `package.json`, README, CONTRIBUTING,
PRIVACY, the issue form, `extension/manifest.json`, `extension/launch.html`, and this machine's `git remote`.
**Owner's job:** only the repository owner can rename it.

### 7. Text and listings
README, CONTRIBUTING, PRIVACY, `docs/*`, `store/LISTING.md` (title: "Framecast – VR Video Player for
SteamVR"), the issue templates, the error-triage skill, and the GitHub release workflow text.

### 8. Check it
- **Automated tests:** all existing tests with the new names, plus new ones:
  - an old Beta install (fake folders and registry entries in a scratch place) gets moved over and cleaned up
  - a second run doesn't move anything again
  - an old app answering on the port isn't sent the video
  - both link types are accepted
- **Real test in a scratch folder**, as for steps 3 and 8 of the hardening plan: install Beta 2, add history
  and favourites, then start the Framecast Beta ZIP. Check that the data moved, the old registry entries and
  shortcuts are gone, the extension still sends videos (old and new extension), and the update check works.
- **Headset checklist** as usual.

### 9. Release
`v1.0.0-beta.3` (Framecast Beta), test it in the headset, then tag `v1.0.0`: the first public release,
already named Framecast.

## Owner decisions
- [ ] Extension name: "Framecast – VR Video Player" (recommended) or just "Framecast"
- [ ] Rename the GitHub repository to `framecast` (recommended)
- [ ] Optional, before going public: a full search on tmsearch.uspto.gov for newer "Framecast" filings,
      and check that framecast.app or framecast.com is free if we want a website
- [ ] Optional: rename this local folder (`xr-player`) to `framecast`
