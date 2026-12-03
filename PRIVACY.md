# Privacy policy

*XR Video Player and the "Open in XR Video Player" Chrome extension. Last updated: 3 December 2026.*

**In short: nothing you do is collected, sent to us, or shared with anyone. Everything stays on your PC.**

## The Chrome extension

The extension does something only when you click its button or one of its right-click menu items. Then it reads, from the tab you clicked in:

- the page's web address and title
- the web address of the video playing on that page (if there is one), its size, and the time point you are at

It passes these to the XR Video Player app **on your own PC**: either to the open app at `127.0.0.1` (an address that never leaves your computer), or through Chrome's native messaging helper that starts the app. It sends nothing anywhere else.

The extension does not store this information, does not track your browsing, has no analytics or ads, and does not run on pages you don't click it on.

## The XR Video Player app

The app opens the pages you choose in its own browser window on your PC, like any web browser. That window keeps its own cookies, history and settings in `%LOCALAPPDATA%\XRVideoPlayer` on your PC. The app writes a log of the pages it opened (`launcher.log` in the app folder) to help with troubleshooting; it stays on your PC.

The websites you open in the app see your visit as they would in any browser, under their own privacy policies.

## Sharing and selling

We don't collect any data, so there is nothing to share, sell or transfer.

## Removing everything

Uninstall the app from Settings → Apps → Installed apps and choose to delete its settings; remove the extension on Chrome's extensions page.

## Contact

Questions: open an issue at <https://github.com/pconda83-personal/xr-video-player/issues>.
