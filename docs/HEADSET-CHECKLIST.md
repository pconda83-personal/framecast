# Headset checklist

The automated checks (`npm test`, and GitHub's **Checks** on every change) can't wear a headset. Before a
release, and for any change to `page/` or `app/browser.js`, go through this list with SteamVR running and the
headset on. Copy it into your pull request and tick what you tried.

Use the ZIP that GitHub's checks built for your change (the run's **Artifacts**), or `npm start` from your copy.

First run `node scripts/headset-check.js --beta` (see CONTRIBUTING.md). It checks start, playing, buttons and
the logs by itself; this list covers what it can't see, like flicker and how the picture looks.

- [ ] YouTube VR video: starts in VR by itself, picture is the right format
- [ ] A flat video (any normal YouTube video): big screen, not a sphere
- [ ] A 180° 3D video (e.g. DeoVR): both eyes look right, no doubled picture
- [ ] A 360° video: you can look all the way round
- [ ] Trigger shows the menu; play/pause, back/forward, format and exit all work
- [ ] Right stick zooms and turns 180°/360° videos; clicking it faces the front again
- [ ] Exit → App home and Exit → Chrome both get you out of VR, and the SteamVR menu opens on your PC desktop
  (`launcher.log`: `SteamVR desktop view opened`)
- [ ] The start is smooth: the picture appears once, then plays (`launcher.log`: `VR steady after … ms`)
- [ ] YouTube with a skippable ad: the ad is skipped by itself (`ad skipped on www.youtube.com`)
- [ ] YouTube with subtitles: More → Subtitles shows them under the picture
- [ ] YouTube looks sharp (`quality: asked YouTube for …` in the log)
- [ ] Watch for 5 minutes: if YouTube says "Something went wrong", VR comes back at the same moment by itself
  (`site player stopped at …`, `opening it again at …`)
- [ ] `launcher.log` has no `error:` lines, and its `[steamvr]` lines name no problem (see `docs/VR-LOG.md`)

Found a problem? Note the video's site, the format you expected and what you saw, and attach `launcher.log`
(it names sites only, never full addresses).
