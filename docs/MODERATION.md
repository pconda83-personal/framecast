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
3. **Reports.** Report is on every video other people shared (App home). It hides the video for you at once. Reports from
   3 different networks on one day hide it for everyone, until the owner decides. Fewer, or on different days: it stays listed
   and waits for the owner.

The list holds short codes instead of names, so the project doesn't spell out the sites it blocks. They can be guessed; they aren't secret.

## Against fakes

There are no accounts and the code is public, so any program can send likes and reports. Nothing can rule fakes out; these
rules make them slow, small and easy to undo (`cloud/likes/limits.mjs`, `cloud/likes/reports.mjs`).

| Someone tries to | What stops it |
|---|---|
| Like one video 1,000 times, with a made-up install ID each time | One like per install, and 3 new likes a day per video from one network |
| Fill the lists with likes for many videos | 60 likes a day from one network |
| Hide a video with three reports | They must come from 3 networks on one day |
| Hide many videos | 5 reports a day from one network |
| Change addresses | A network is the first part of an address (IPv4 /24, IPv6 /48), so the many addresses of one connection are one |
| Rename a listed video, or list a blocked one again under another key | The first like sets the title and address, and the key must fit the address |
| Hide a video again after the owner allowed it | Never possible: the owner's decision wins |

An app that is told to wait sends the rest the next day, so nobody real loses a like or a report. The one exception: the fourth
new like in a day for the same video from the same network is not counted.

**No address is stored.** Networks are told apart by a one-way mark made with a random key that is deleted every day, so nobody
can tell whether reports from two days came from the same network. That is why reports from different days are not added up.

Left out on purpose: CAPTCHAs and accounts (they stop real people too), counting new installs only after some days (a script
just waits, real reports would come too late, and the counter would have to remember when each person started), and asking for
more reports on videos with many likes (fake likes would then protect a bad video).

**What someone can still do:** with addresses in three networks, hide up to 5 videos a day until the owner allows them again.
A home connection and a phone can be enough: a connection with both IPv4 and IPv6 counts as two. With a few hundred networks,
someone can make a video look popular; `block` removes it.

## For the owner

```
node scripts/counter.js list            what was reported or blocked; what waits for you comes first
node scripts/counter.js block <link>    keep this video off every list
node scripts/counter.js allow <link>    list it (again); reports can never hide it after this
node scripts/block.js site <name>       block a whole site (then: npm run verify, node scripts/counter.js deploy)
node scripts/block.js check <link>      is it blocked?
```

The daily report says how many videos are hidden, how many wait for your decision, and when likes or reports jump. It is kept private, and still never names one.

## What it can't do

Nothing looks at the video itself. On a checked site, an adult video with no age limit and an innocent title gets through until people report it.
