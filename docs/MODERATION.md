# Moderation

Framecast has two lists everyone sees: **Most liked** and **Recently liked**. Moderation decides what may be in them. It is
not the same as **Private**, which is what one person hides on their own PC.

| | Private | Moderation |
|---|---|---|
| Who decides | You, for yourself | The blocked list, people's reports, and the owner |
| What it does | Hides a video behind your PIN; its like never leaves your PC | Keeps a video off the lists for everyone |
| Where | `app/library.js` | `app/blocked.js`, `cloud/likes/worker.mjs` |

On your own PC, videos from blocked sites are also shown only while Show private is on, so they don't turn up on Home.

## An adult video can't be liked

Likes are shared, so Like refuses an adult video (Favourite still works: only you see those). A video counts as adult when

- its site, or a word in its title or address, is on the blocked list (`app/blocked.js`),
- its site labels itself adult (the RTA label, or a rating of adult), or
- YouTube says it has an age limit (`page/panel-page.js`).

Found out after you liked it: the app takes the like back from the counter and un-likes it by itself (`app/likes.js` takeBackPrivate).

**Likes are shared from checked sites only** (`SHARED_SITES` in `app/blocked.js`), because no list of adult sites is ever complete.
A like from any other site stays on that person's PC. The counter applies the same rule to what it accepts and lists.

## How a video is kept off the lists

In this order:

1. **The owner decided by hand.** Blocked or allowed; this wins over everything below.
2. **The site isn't a checked one**, or it is on **the blocked list** (`app/blocked.js`): whole sites, parts of a site's name, and words in a title or address. Checked in the
   app before a like is sent, in the counter when it arrives, and again each time a list is read, so a new entry also hides old likes.
3. **Reports.** Report is on every video other people shared (App home). It hides the video for you at once. After reports from
   3 different installs it is hidden for everyone. One internet address counts once an hour per video.

The list holds short codes instead of names, so the project doesn't spell out the sites it blocks. They can be guessed; they aren't secret.

## For the owner

```
node scripts/counter.js list            what was reported or blocked
node scripts/counter.js block <link>    keep this video off every list
node scripts/counter.js allow <link>    list it, whatever the reports say
node scripts/block.js site <name>       block a whole site (then: npm run verify, node scripts/counter.js deploy)
node scripts/block.js check <link>      is it blocked?
```

The daily report says how many videos are reported or hidden. It is public, so it never names one.

## What it can't do

Nothing looks at the video itself. On a checked site, an adult video with no age limit and an innocent title gets through until people report it.
