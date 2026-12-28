# Privacy policy

*Framecast (formerly XR Video Player) and the Framecast Chrome extension. Last updated: 27 December 2026.*

**In short: what you watch stays on your PC. Two anonymous things leave it by themselves, each with an off switch: a daily count of how many videos you started in VR, and a check for a newer version. A like, or a report on a video, leaves it only when you press it. What you make private is never sent. Nothing is sold or shared.**

## The Chrome extension

The extension does something only when you click its button or one of its right-click menu items, or pick a YouTube video in the Framecast app (see Cast here). When you click, it reads, from the tab you clicked in:

- the page's web address and title
- the web address of the video playing on that page (if there is one), its size, and the time point you are at

It passes these to the Framecast app **on your own PC**: either to the open app at `127.0.0.1` (an address that never leaves your computer), or through Chrome's native messaging helper that starts the app. It sends nothing anywhere else.

The extension does not store this information, does not track your browsing, has no analytics or ads, and does not run on pages you don't click it on, with one exception you choose:

**Cast here.** The Framecast button plays videos from your own Chrome. The first time you press it on a site, it asks Chrome for your permission for that one site, unless you allowed Framecast on all sites (on the welcome page, or the button's right-click menu: Allow on all sites). Either way, the player loads on a site only after you press the button there, with one exception: a YouTube video you pick in the Framecast app opens in your own Chrome, and if you already allowed Framecast on YouTube, the player loads there and starts VR without another press. If you allow it, Framecast's player loads on that site's pages in your Chrome so the video can play in VR from there. It reads the video on the page to show it in your headset. The player asks the Framecast app on your PC only for what VR needs (your controllers' 3D models, starting SteamVR, its log) and for the buttons you press on it, such as Favourite, Like and Private, and if your Chrome can't show that page's video in VR, it asks the app to open that page in Framecast's own window. The extension then remembers that site's name, on your PC only, so the button sends it there next time. The extension itself sends nothing anywhere else; if you press **Like**, the app shares that like as described under [Likes](#likes). You can take the permission back on Chrome's extensions page (Framecast → Site access).

## The Framecast app

The app opens the pages you choose in its own browser window on your PC, like any web browser. That window keeps its own cookies, history and settings in `%LOCALAPPDATA%\Framecast` on your PC. Your favourites, likes, history and settings are kept there too (`library.json`), and a website you open can't read them; an adult-site PIN is stored only as a one-way hash. Small pictures of the pages and videos you open, for the home screen's tiles, are kept there too (`thumbs`). The app writes a log (`launcher.log` in the app folder) to help with troubleshooting; it names the sites you opened, not the pages or videos, and it stays on your PC.

### Ready in the background

Framecast runs only when you open it, or press its button in your own Chrome, which starts it without a window. It then starts SteamVR, and reads Steam's and SteamVR's own logs on your PC to see whether your headset is connected. If you turn on **Settings → Ready in the background**, it also starts with Windows, without a window, and starts SteamVR when your headset connects. While you show your room around a video, it changes SteamVR's colour setting for Chrome, and puts it back afterwards. It sends nothing until you cast. It's off unless you turn it on; turn it off there, or in Windows under Settings → Apps → Startup.

### Update check

At most twice a day, when it starts or its home page opens, the app asks GitHub's public releases page whether there is a newer version. Like visiting a web page, GitHub sees your internet address; nothing about you, your PC or what you watch is sent. If there is a newer version the home page says so, with a link, and so does the extension's card (it asks the app on your PC, not GitHub); nothing is downloaded until you press **Update now**, which gets the new version from GitHub. Turn it off with **Turn off** next to the version line at the bottom of the home page.

### Likes

When you like a video or a site (👍 in the player or on App home), the app sends the anonymous like counter, a small service of ours on Cloudflare:

- the video's (or site's) web address, its title, and a short key that identifies it. For a site you added yourself, that is the name you gave it. Addresses on your own network (localhost, `.local` names, private addresses such as 192.168.x.x) are never sent.
- a random ID made by the app when it was installed, so each install can like a video only once. It isn't linked to you, your PC, or any account.

The counter keeps each video's address, title and number of likes, and which random IDs liked it. Like any web service, it sees your internet address, but never stores it. To stop one person faking many likes, it counts how much each network sends in a day, under a one-way code made from the first part of the address and a random key. The key is new every day, and the key and the counts are deleted within about an hour after the day ends (midnight UTC); Cloudflare's backups of the counter go back 7 days. The counter's list of most-liked videos is public: it is the Most liked list in the app. Un-liking a video takes your like back, and when no one likes a video any more the counter deletes it. If a like can't be sent (no internet, or the counter is busy), it waits on your PC (`likes-pending.json`) and is sent later. To keep your likes on your PC only, turn off App home → Settings → **Share my likes**; that also deletes any likes still waiting to be sent.

### Reporting a video, and moderation

Adult videos can't be liked, so they are never shared: sites and titles on our blocked list, sites that label themselves adult, and YouTube videos with an age limit. If one you liked turns out to be adult, the app un-likes it and takes the like back by itself. Likes are shared only from a short list of sites we checked; a like on any other site stays on your PC. If you press **Report** on a video in the shared lists, the app sends the counter that video's key (a short code or address that identifies it) and your install's random ID, so each install counts once. When a video is reported from several networks on one day, it is hidden from everyone's lists until we have looked at it; we decide whether it stays hidden. The counter keeps who reported it only as that random ID, with the day and that day's one-way code for the network and this video. Once the day's key is gone, the code can't be traced back to a network. The videos you reported are also kept on your PC (`reported.json`), to keep them hidden for you.

### Usage counts (Help improve Framecast)

Unless you turn it off (App home → Settings → **Help improve Framecast** → Off), once a day the app sends the same counter:

- the random install ID described under Likes
- the app's version, and whether it is the normal app or the Beta
- how many videos you started in VR that day, and in which formats (flat, 3D, 180°, 360°)
- which kinds of problems came up (for example "protected video" or "robot check"), which fix you pressed, and whether VR started within 10 minutes after

Never which videos, web addresses, titles, sites, your name or anything else about you. The counts wait on your PC (`usage.json`) until they are sent. Turning it off stops it straight away and deletes the counts not yet sent. They are used only to see how many people use Framecast, which formats matter and which problems to fix first, as daily totals.

### Private videos and adult sites

What you make private stays on your PC. This covers videos and sites you make private, sites that label themselves adult (the standard "RTA" label), and adult sites Framecast knows. A like on a private video is kept only on your PC; an adult one can't be liked. If you liked a video or site before making it private, the app takes that like back from the counter; if you're offline, it does so later. Framecast never shows or recommends other people's private or adult videos to you. An error report never names a private site.

### Error reports (only if you send one)

When something goes wrong, the app keeps a short record of the error on your PC (`errors.jsonl` in the folder above): what failed, where in the app's code, and the versions of the app, Chrome, Node.js and Windows. Web addresses are cut down to the site name, and your Windows user folder and name are removed. The newest 200 are kept. Turn it off with App home → Settings → **Error log** → Off, which also deletes the log; **Open folder** next to it shows the file.

Nothing is sent automatically. If you click **Report it** or **Report a problem**, the app opens a page from your PC in your own Chrome, with an email to <support@framecastvr.com> and that record filled in. You can read and change all of it, and it is only sent if you press Send in your own email. Versions before 1.2.0-beta.3 open a GitHub issue form instead: that is only sent if you press Submit there, and a submitted issue is public.

**Save full report** makes one text file in your Downloads folder, for you to attach to an email. Besides the record above it holds the end of Framecast's own log (what the app did, with site names) and of SteamVR's log (what SteamVR did). Before saving, the app removes full web addresses, private and adult sites, your Windows user name and folders, email and network addresses, and serial numbers. Names of programs SteamVR met can stay in it. You can read it first, and it goes nowhere unless you send it.

### Emailing support

If you email <support@framecastvr.com>, Cloudflare forwards your message to our Gmail inbox, and we use it only to answer you and fix the problem. An AI assistant (Claude, made by Anthropic) may help us read and sort these emails. We may add the problem or idea to our public list on GitHub, in our own words, without your name, email address or any private site. If your email includes the details the app filled in, we may add the error message, its code (the "fingerprint") and the version numbers too.

The websites you open in the app see your visit as they would in any browser, under their own privacy policies.

## Sharing and selling

We don't sell, share or transfer data. The like counter's counts are shown in the app; nothing else is collected. Error reports you choose to send reach us by email, as described above.

## Removing everything

Uninstall the app from Settings → Apps → Installed apps and choose to delete its settings; remove the extension on Chrome's extensions page.

## Contact

Questions: email <support@framecastvr.com>, or open an issue at <https://github.com/pconda83-personal/framecast/issues> (issues are public).
