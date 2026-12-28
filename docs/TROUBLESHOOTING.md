# Troubleshooting

Something not working? Find it below. Each problem says what Framecast already does by itself,
then what you can do. Some problems come from the website or from SteamVR and **can't be fixed
by Framecast**: those say so, with the best way around them.

Still stuck? In App home, go to **Help → Report a problem**. It opens an email to
support@framecastvr.com with the newest error already filled in. No account needed.

**Two browsers.** Framecast has its own browser window. That's where App home, the sites and VR run,
and you're **not signed in** to sites there. **Your Chrome** is your normal Chrome. You're signed in
there, and it has the Framecast button. Many problems below are fixed by opening the video in your
Chrome and pressing the Framecast button.

## Getting started

### The Framecast button says "Get the Framecast app first", but I installed it
- Open **Framecast.exe** once from the folder you unzipped it to. It sets itself up the first time
  it runs.
- If you moved or deleted that folder since, the button can't find the app. Unzip it again and
  open it once.
- **Framecast Beta and Framecast are separate apps**, each with its own button. The Beta button only
  works with the Beta app.

### "SteamVR isn't installed"
Framecast needs SteamVR. It's free: [SteamVR on Steam](https://store.steampowered.com/app/250820/SteamVR/).

### "Starting SteamVR…" never finishes
Framecast starts SteamVR when you press its button (and Steam first, if it's closed: the headset connects
through it), and the panel says when to click the video. If Steam asks you to sign in, do that on your PC.
1. Turn on the headset and wait until SteamVR shows it as ready (green).
2. A browser that was open before SteamVR doesn't notice it. Framecast reconnects it by itself (your tabs stay
   open). If the panel still says your browser can't see the headset, press **Restart my browser** (keep SteamVR running).
3. Still nothing? Close SteamVR, start it again, then press Cast in VR.

### "SteamVR isn't ready" again and again, even after restarting SteamVR
SteamVR sometimes cuts a browser off just after VR starts. That browser then can't start VR again
until it restarts; restarting SteamVR doesn't help.
- **Framecast Browser:** Framecast restarts its window by itself and reopens the video where you were.
  If it happens again within 2 minutes, it asks you to close Framecast and open it again.
- **Computer Browser (Cast here):** press **Restart my browser** (keep SteamVR running), then Cast in VR.
  Framecast closes Chrome and opens it again with your tabs. When your Chrome was open while SteamVR
  closed and started again, the Framecast button offers this restart first, before VR fails.

### "Chrome didn't start VR" on a site, and Chrome doesn't ask any more
Chrome asks once per site before VR starts. If you chose **Block**, it never asks again and VR can't
start there. Click the icon left of the address, set **Virtual reality** and **Augmented reality** to **Allow**, then press
Cast in VR.

## The video won't start

### "Something went wrong" (YouTube) or the picture freezes
YouTube stops playing after about a minute (or when you jump ahead) in Framecast's own window, because
a program runs it. So YouTube videos cast from your Computer Browser instead. Pick one in Framecast: it opens
there and starts in your headset by itself. The first time, press the Framecast button there and allow
Framecast on YouTube when Chrome asks. If VR doesn't start by itself, click the video.

**What Framecast does:**
1. It reloads the video inside VR and carries on where you were. You'll see
   "The site stopped the video. Reloading it…".
2. If that doesn't work, it restarts VR once, saying so first.
3. If the site keeps stopping the video, VR ends and the panel shows **Open in my Chrome**.

**What you can do:** press **Open in my Chrome**, then press the Framecast button there. Sites
trust your own Chrome more because you're signed in.

**Can't be fixed by Framecast:** some sites stop videos in a browser they don't recognise. Your
Chrome is the way around it.

### "This site is checking you're human"
These checks keep looping in the Framecast window (the site can tell a program runs it), so Framecast
doesn't try to pass them.
1. Press **Open in Computer Browser**. Framecast goes to App home and the page opens in your own Chrome, in front.
2. Pass the check there, play the video a few seconds, then press the Framecast button again.
3. From then on the Framecast button **casts that site from your Computer Browser**. The first time,
   Chrome asks to allow Framecast on the site, and the tab reloads once. Press play on the video, then
   **Cast in VR** on Framecast's panel. VR starts from your Computer Browser, where the check passed.

### Sign in / confirm your age
- Do it in the Framecast window, or
- press **Open in Computer Browser**, where you may already be signed in, then press the Framecast button.

### "This video is protected"
Netflix, Disney+, Prime Video and similar sites lock their videos (DRM) so no other program can
show them. **This can't be fixed.** Watch those in the site's own app.

### "No video on this page"
- Open a single video, not a list of videos.
- Some sites only show their video after you press Play on the page. Press it, then press **Cast in VR**.
- More than one video on the page? Pick the right one in the panel's **Video** list.

### It cast a tiny clip or an ad instead of the film
Framecast skips short clips. You can change how short in **App home → Settings → Skip short
clips** (0 to 60 seconds). Raise it if previews still get picked. Lower it (or set it to **Off**) if a
short video you want is skipped.

## In VR

### Framecast's window freezes after I leave VR
Chrome sometimes hangs just after VR ends (and can take SteamVR down with it). Framecast checks its
window a few seconds after you leave VR; if it's frozen, Framecast restarts it on the page you were on.
If SteamVR also asks to restart, restart it, then press Cast in VR.

### The video plays badly (stutters or drops)
- Framecast lowers the quality by itself when your PC can't keep up, and says so in VR.
- Close other programs, games especially.
- On YouTube, 8K (4320p) needs a fast PC. 4K (2160p) is usually smoother.

### Passthrough says it "is blocked here"
In your Computer Browser, Chrome asks on the computer screen, once per site: for VR the first time you
cast there, and for passthrough the first time you use it. If you chose Block for passthrough, the video
still plays, without it. To allow it later: leave VR, click the icon left of the address, set **Augmented reality**
to **Allow**, and press Cast in VR again.

### Cast in VR says "Open Framecast first" or "Framecast was updated"
In your Computer Browser, VR starts only when the Framecast app is open (the extra buttons, the
controllers and Like need it) and its extension is as new as the app. After an update the extension
updates itself: reload the page and press Cast in VR again.

If it says Chrome still uses Framecast's old folder, you unzipped the new version somewhere else. In
Framecast: **Home → Add the browser button**, and add the `extension` folder it shows. It replaces the old one.

### Update now doesn't work
Nothing is changed until the whole new version is downloaded and checked, and if a file is still in use the
old version goes back. Restart your PC and press it again, or get the ZIP from the release page: close
Framecast, unzip it into the same folder and choose **Replace**.

### The room flickers through (passthrough)
- Your room shows when **Passthrough** is **Partial** or **Full** (in **More** in VR, or the left bumper). Choose **None** there.
- For this, Framecast changes one SteamVR setting for Chrome (Chroma Key) while your room shows, and puts it back after. If SteamVR
  doesn't accept it, VR restarts at the first press instead, which can flicker for a few seconds.
- While your room shows, bright green in the video can show it too, and greens can look different. Choose **None**: the video is as it should be.
- A flash of your room also appears whenever VR restarts (when SteamVR takes the view, or when a
  stopped video is reloaded). Framecast now reloads stopped videos without restarting VR. If it
  still happens often, report it from **Help → Report a problem**.

### The picture looks wrong (doubled, stretched, or a strange shape)
The format guess was wrong. Press the **format** button in VR and pick how the video was filmed
(2D, 3D side by side, 180°, 360°…). Your choice is remembered for that video.

### A site has its own "Enter VR" or "Play in VR" button
Framecast points out the site's own VR button with an orange outline. Press it in the Framecast
window to use the site's VR mode.

## Private videos

### A video shows in my lists that I want hidden
Make it private: the **lock** beside 👍 and ♡ on its tile in App home, **Private** on the Framecast panel,
or **More → Private video** in VR. Private videos show only when you turn on **Show private** in
the left menu (or **Settings → Private videos**) with your PIN.

### A site shows in my lists that I want hidden
Press the **lock** on its tile in **Sites**. It moves to **Private sites** (under Sites), shown only
while **Show private** is on. Press the lock there again to make it public.

### I turned on Show private but Home has no private videos or sites
That's on purpose: Home only ever shows public videos and sites. Find private ones in **Top likes**,
**History** and **Favourites**, marked **Private**. Turn on **Only private** under Show private to see
nothing else.

### I forgot my PIN
The PIN can't be recovered or reset in the app, so private videos stay hidden.
