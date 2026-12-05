# XR Video Player: redesign brief

**The ask:** redesign XR Video Player and its Chrome extension in the style of Apple's **Liquid Glass**
(the iOS 26 / visionOS design language: translucent "glass" layers, soft depth, rounded shapes, content
first), and organise the app so it's clear and pleasant to use. Inspired by that style, not a copy:
no Apple logos, product names or Apple-only assets (see Constraints).

`screens/` shows every screen as it looks today (rendered from the real code). `source/` has the files
that draw them. `store/` has the Chrome Web Store images.

## What the product is

A free Windows app that plays web videos in a Steam Frame headset (through
SteamVR; Steam Frame only, as it uses all of its controller buttons). People watch 180°/360° VR videos, 3D movies and normal videos on a big virtual screen.

How people use it:
1. In their normal Chrome they play a video and click the **extension** button → the video opens in the
   app at the same moment and VR starts by itself. With no video on the page, the button opens the app.
2. Or they open the **app** (its own Chrome window), browse VR video sites from its home page, open a
   video and press **Play in VR**.
3. In the **headset** they use a floating menu, pointed at with the controller: play/pause, skip,
   video format (2D, 3D, 180°, 360°), rotate, size, 3D depth, see the room around the video
   (passthrough), help, back to the app, exit.

Users: VR hobbyists, not technical. Often they're wearing the headset, so text must be big and simple.

## Screens to redesign

| # | Screen | Where it appears | Notes / constraints |
|---|---|---|---|
| 01-03 | **App home** (`source/start.html`) | The app window on the PC monitor (and mirrored in VR through the SteamVR desktop view) | Address field + Paste; "Add the Chrome extension" steps (shown big on first run, 02); confirm box when a link from outside asks to open a page (03); grid of VR video sites in groups; "Top quality VR videos"; controller tips. **Please reorganise:** e.g. Home / Sites / Top videos / Help, or a sidebar. Favourites and history may come later: leave room. |
| 04-06 | **In-page panel** (`source/inject.js`, the `root.innerHTML` block near "Play in VR") | Floats top-right over **any website** in the app window | Must look right on light and dark sites; small when idle (it can collapse to a "VR" pill); main action **Play in VR**; format picker; Paste / Copy link; Home; Back to Chrome; Close app; Controls (05 shows the help table open); a warning state for "this site is checking you're human" with **Open in my Chrome** (06). Lives in a Shadow DOM, so its CSS is self-contained. |
| 07-08 | **VR menu** (`drawMenu()` in `source/inject.js`) | In the headset, a panel ~1.3 m wide about 1.2 m in front of you, over the video | Drawn on a **1700 × 420 px canvas** (2D canvas API, no CSS). Two rows of buttons + a progress bar + title line. States: hover (blue), on (green: Room), off/disabled (greyed: Depth when not 3D, Room/Passthrough if the headset can't see through), destructive (red: Exit VR, Chrome). Targets are aimed with a laser pointer: keep them **at least ~96 px tall and ~150 px wide**. |
| 09 | **VR help** (`drawHelp()`) | In the headset, a larger panel | A table of controller actions. Same canvas approach (1400 px wide). |
| 10 | **Extension, "app isn't open" page** (`source/chrome-extension/launch.html`) | A Chrome tab, only if the extension couldn't start the app | One big Start button; "Don't have the app? Download" link. |
| 11 | **Extension icon** (16/32/48/128 px) + toolbar badge | Chrome toolbar | Badge shows ▶ (video sent), ⌂ (home opened), … (starting). Must read at 16 px. |
| store | **Store images** | Chrome Web Store | 1280×800 screenshots, 440×280 tile. |

Right-click menu items (text only): "Open this video in XR Video Player", "Open link in XR Video Player",
"Open XR Video Player home".

## Constraints that matter

- **VR legibility first.** Glass in the headset sits over a moving, often bright video. Keep text contrast
  high (aim for WCAG AA on the worst-case background): use a frosted, darker glass tint behind text, not
  clear glass. No thin font weights, nothing under ~28 px on the 1700 px VR canvas.
- **The VR panels can't blur what's behind them** (they're flat canvas images drawn in WebGL). Fake the
  glass with gradients, inner highlights, edge light and soft shadows baked into the image. Give exact
  values (colours with alpha, radii, stroke widths, gradient stops) so they can be drawn with canvas.
- **The in-page panel can use real `backdrop-filter: blur()`** (it's HTML/CSS), but must stay readable
  over any website.
- **Plain web tech:** HTML + CSS, no frameworks, system fonts or a font we can ship. Icons are emoji today:
  please propose an icon set we may use freely (e.g. Lucide or Phosphor, both open licence). Apple's
  SF Symbols and SF Pro fonts are licensed for Apple platforms only, so they can't be used here.
- Windows PC + Chrome. Dark theme by default (people use it in dim rooms / in the headset).
- Accessibility: keyboard focus states on the PC screens; don't rely on colour alone for on/off.

## What we'd like back

1. A small **design system**: colour tokens (light/dark, glass tints), type scale, radii, spacing,
   "glass" material recipes for CSS and for canvas, button states, icon set.
2. **Redesigned screens** for 01-11 (and the store images), including the new organisation of the app home.
3. For the VR canvas panels: a spec precise enough to redraw them in code (sizes, positions, colours, effects).
4. Optional: HTML/CSS for the home page and the in-page panel, which we can drop in directly.

## Files in this kit

- `screens/` current screens, numbered as in the table
- `source/start.html` app home · `source/inject.js` in-page panel + VR menu/help drawing (`drawMenu`,
  `drawHelp`, the panel's `root.innerHTML` / `<style>`) · `source/vr-videos.js` the site lists on the home page ·
  `source/chrome-extension/` the extension (manifest, background, launch page, icons)
- `store/` Chrome Web Store images

Project: https://github.com/pconda83-personal/xr-video-player (MIT licence)
