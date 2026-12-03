# Headset checklist

The automated checks (`npm test`, and GitHub's **Checks** on every change) can't wear a headset. Before a
release, and for any change to `page/` or `app/browser.js`, go through this list with SteamVR running and the
headset on. Copy it into your pull request and tick what you tried.

Use the ZIP that GitHub's checks built for your change (the run's **Artifacts**), or `npm start` from your copy.

- [ ] YouTube VR video: starts in VR by itself, picture is the right format
- [ ] A flat video (any normal YouTube video): big screen, not a sphere
- [ ] A 180° 3D video (e.g. DeoVR): both eyes look right, no doubled picture
- [ ] A 360° video: you can look all the way round
- [ ] Trigger shows the menu; play/pause, back/forward, format and exit all work
- [ ] Right stick zooms and turns 180°/360° videos; clicking it faces the front again
- [ ] Exit → App home and Exit → Chrome both get you out of VR, and the SteamVR menu opens on your PC desktop
  (`launcher.log`: `SteamVR desktop view opened`)
- [ ] `launcher.log` has no `error:` lines

Found a problem? Note the video's site, the format you expected and what you saw, and attach `launcher.log`
(it names sites only, never full addresses).
