# VR controls (agreed 2026-12-05, built in Beta 38)

Framecast ships these default controls. Anyone can change them in
**SteamVR → Settings → Controllers → Manage Controller Bindings → Framecast** (X, Y, bumpers, D-pad:
read by the app's helper, `app/buttons.js`; in your own Chrome the player collects them from the app through the extension, since 2026-12-13) and **→ Google Chrome** (A, B, sticks, trigger, grip: Chrome passes those to the page).

## Rules

1. **The right hand alone runs the player.** Most people are right-handed; the left hand only adds extras.
2. **One job per control, always.** A control never changes meaning with the video type (flat, 3D, 180°, 360°).
3. **Every Chrome slot has a job** (except the left stick ←→, left empty on purpose), including the ones the Steam Frame leaves empty by default. If you rebind a button in SteamVR, it just works.
4. **You can always see what a button does:** labels on the controllers, a flash after each press, a first-time tip. (The help card was dropped on 2026-12-05: the labels show every button.)

## What Chrome passes to the page

Per hand: trigger, grip, stick (with click), upper button, lower button, touchpad (with press).
That's all: other buttons reach Framecast only if they're bound to one of these slots in SteamVR.

## The mapping

### Right hand (works out of the box)

| Slot | Steam Frame button | Job |
|---|---|---|
| Upper button | A | Play / pause |
| Lower button | B | Hide / show the menu (doesn't pause). Hold (about 0.8 s): the Leave menu (App home / Chrome / Keep watching) |
| Stick ←→ | Stick | Back / forward 10 s; hold to keep skipping, faster the longer you hold |
| Stick ↑↓ | Stick | Volume |
| Stick click | Stick | Reset: face front, normal size and tilt |
| Trigger | Trigger | Point and click; with the menu hidden, show it |
| Bumper | Bumper | Your controllers: with tips (how every video starts), without tips, hidden, and round. Pointing still works while they're hidden |
| Grip (hold and move) | Grip | Drag: look around, or move the screen |

### Left hand (works out of the box)

| Slot | Steam Frame button | Job |
|---|---|---|
| Stick ←→ | Stick | Nothing (changed 2026-12-13): a slip of the thumb turned the video. The D-pad turns it now. In Framecast Go: a firm push → / ← is the next / previous format, once a push |
| Stick ↑↓ | Stick | Larger / smaller screen (zoom, in 180° / 360°) |
| Stick click | Stick | Reset (same as right). In Framecast Go, which can't read the bumper: opens More, where Passthrough is |
| Bumper | Bumper | Passthrough: none, partial (your room around the video), full (only your room), and round (as Passthrough in More). With 360° video: none, full |
| Trigger, grip | Trigger, grip | Same as right |

### Empty by default: bind in SteamVR to use

| Slot | Job | Suggested Steam Frame button |
|---|---|---|
| Touchpad ← (D-pad ←) | Rotate the video 90° left (for phone videos filmed sideways). Remembered per video; the screen keeps a sensible size; reset doesn't undo it | D-pad |
| Touchpad → (D-pad →) | Rotate the video 90° right | D-pad |
| Touchpad ↑ (D-pad ↑) | Next format (flashes its name; remembered for the site, like the Format button) | D-pad |
| Touchpad ↓ (D-pad ↓) | Previous format | D-pad |
| Left upper button | 👍 Like (press again: un-like) | X |
| Left lower button | ♡ Favourite (press again: remove) | Y |
| Right touchpad press | Show / hide the menu; hold: the Leave menu (same as B) | Menu ☰ |

The menu still has every action: format, rotate, like, favourite, More.

Next and previous video were removed everywhere (2026-12-13): they didn't work on most sites.

## Learning the controls

1. **Labels on the controllers.** When the menu is open, small tags beside each button say what it does ("A ⏯", "B Hide", "Stick: skip · volume").
2. **A flash after each press.** For example "⏸ Paused", "+10 s", "Volume 60%", "Menu hidden · B to show".
3. **A first-time tip,** shown once: "A play/pause · B hide menu · stick skip and volume".
4. ~~A help card~~ dropped (2026-12-05): the labels on the controllers already show every button.
5. **The site** lists each slot and its job, for people who rebind.

## To check on the headset

- Which button numbers each Frame button sends to the page. The first Beta logs every press (`button: right 4 (A)`).
- That the left upper/lower buttons and the touchpad are really empty by default.

## Later

- A "Left-handed" switch under More that swaps the hands.

## The one SteamVR setup (for the extra buttons)

SteamVR → Settings → Controllers → Manage Controller Bindings → Google Chrome → Custom → Edit:

| Steam Frame button | Bind to |
|---|---|
| D-pad | Left touchpad (as a D-pad) |
| X | Left upper button (A/X) |
| Y | Left lower button (B/Y) |
| Menu ☰ | Right touchpad press |

The labels on the controllers: the tag icon at the top of the player (blue when on), or More → Labels on controllers. More → Private video makes this video private (hidden until private videos are on). More → Screen picks where the screen sits, remembered: **Normal** (level in front), **Lying down** (where you look, square to your head, on your back, front or side; it stays put while you glance around and glides to where you look once you've looked somewhere new for 2 s; the stick click moves it at once) or **Locked** (fixed in front of your eyes, moving with your head). View ⧉ is SteamVR's own passthrough and Framecast leaves it alone: in a headset test (Beta 43) a ⧉ bound to Framecast still ended VR, because SteamVR acted on it too (2026-12-05).
After ⧉, Framecast recovers: if SteamVR hands the view back, Framecast shows its
own ("Back in Framecast"); if SteamVR ended VR, the app starts VR again on the same video, every time (it gives up after
3 restarts in a minute). The log says which (`VR back from SteamVR`, `VR ended without you leaving`).

VR opens paused, with the menu showing: press A or ▶ to play. After a restart (Passthrough, or ⧉)
a video that was playing plays on.

## Headset experiment (2026-12-05): a helper app reads the extra buttons

A small test helper registered with SteamVR as its own overlay app, with its own action list
(X, Y, Menu, View, bumpers, D-pad). It used SteamVR's openvr_api.dll and global overlay priority 0x01000000.
While Framecast's VR was playing in Chrome, it received **X, Y, all four D-pad directions and both bumpers**,
with no SteamVR setup. A third test, listening for every button, also received **Menu ☰ and View ⧉** (the first runs missed them because Framecast's VR wasn't open). Only the Steam buttons stay with SteamVR.

So the plan changes:
- X, Y and the D-pad work out of the box through the helper. The manual "one SteamVR setup" above isn't needed.
- Menu ☰ and View ⧉ can be used too.
- The bumpers are free for a job.
- SteamVR's binding screen can list Framecast under its own name, with our defaults, for users to customise.

Framecast Go reads the same buttons on the headset itself, with its own helper (2026-12-26, not yet tried in the headset). It
uses this app's `actions.json` and bindings, so a change here changes both. X does nothing there: it shares no likes.

## Agreed after the experiment (2026-12-05)

Every Frame button except Steam reaches Framecast through the helper, so these work out of the box:
- **X** 👍 like, **Y** ♡ favourite, **D-pad** (←→ turn 90°, ↑↓ format; *changed 2026-12-13*, it was ← start again / previous, → next).
- **Menu ☰** (right): *since 2026-12-23:* no job. The founder believes SteamVR uses it (not confirmed: SteamVR's own Frame settings file doesn't list it). The right bumper did its old job until 2026-12-27.
- **View ⧉** (left): the labels on the controllers, on / off (also in More). *Changed 2026-12-05: ⧉ is SteamVR's (it ended VR even when bound to Framecast); labels only in More.*
- **Bumpers:** *since 2026-12-05:* left: full passthrough (the video hidden); right: *since 2026-12-23:* show / hide the menu; hold: the Leave VR menu (same as B). *Since 2026-12-27:* the controllers with tips, without, or hidden (the founder: two buttons for one job was a waste).
  *Since 2026-12-24:* passthrough is one of three, in More and on the left bumper: **None**, which every video starts with; **Partial**, your room around the video (2D and 180°; a 360° video fills the view); **Full**, only your room. Not remembered.
  Framecast Go starts every video see-through, your room hidden behind it, so the first press is instant. From a PC every video starts in plain VR (starting see-through made the first seconds flicker). The first passthrough in each VR session fades to black and restarts VR see-through, about half a second. In your Computer Browser, Chrome lets VR restart only just after a click, and the bumper isn't one: if you haven't just pulled the trigger, it says to choose it in More. Chrome asks about passthrough once per site, on the computer screen, which the headset then shows. If you chose Block, plain VR comes back and says how to allow it.
- **Leave VR → Computer Browser** (*2026-12-14*): when you cast from your own Chrome, the tile brings back that tab (it said Framecast Browser and did nothing).
