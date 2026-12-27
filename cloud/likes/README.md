# The like counter and usage counts (cloud)

`worker.mjs` counts anonymous likes (Most liked, Recently liked), reports on videos, and the app's anonymous daily usage
note, and gives the daily report its numbers. How it deals with fakes: [docs/MODERATION.md](../../docs/MODERATION.md#against-fakes). It runs as a [Cloudflare Worker](https://developers.cloudflare.com/workers/)
on the free plan, with one [D1](https://developers.cloudflare.com/d1/) database (tables: `schema.sql`).
Nothing here is in the app download: the app only knows the worker's address.

It is online at **https://framecast-likes.pconda83.workers.dev** (Cloudflare account of the project owner).

## Changing it

1. Edit `worker.mjs` (and `schema.sql` for a new table or column), and run its tests:
   `node --test tests/likes-worker.test.js` from the repo folder. They run the real worker on a real local
   database (Cloudflare's Miniflare), so they need this folder's tools: `npm install --no-save --prefix . wrangler` here.
2. A new column on a table that is already online needs its own `migrate-….sql`, run once, here, before the deploy:
   `npx wrangler d1 execute framecast --remote --file migrate-….sql`.
3. From the repo folder: `node scripts/counter.js deploy`. It adds new tables, checks that the live database has every column
   the counter uses, and only then puts it online. (On 23 December 2026 the counter went online without a column it needed: the
   daily report failed, and usage notes were refused, until the column was added a day later.)

The counter works out each video's key itself (`app/video-key.js`) and refuses a like whose key doesn't fit. If that file ever
gives other keys, likes from older apps are refused, so keep accepting the old keys too.

Reported videos and the owner's decisions: [docs/MODERATION.md](../../docs/MODERATION.md).

## Setting it up from nothing (done once already)

1. Sign in to Cloudflare (a free account): `npx wrangler login`. New accounts also need a workers.dev subdomain.
2. `npx wrangler d1 create framecast`, and put the `database_id` it prints into `wrangler.toml`.
3. `npx wrangler d1 execute framecast --remote --file schema.sql`
4. Secrets: `npx wrangler secret put SALT` (any long random text, part of the key that hides internet addresses) and
   `STATS_KEY` (see [The daily report](#the-daily-report)).
5. `npx wrangler deploy`. Put the address it prints in `app/likes.js` (`LIKES_URL`).

## The daily report

How much Framecast is used is private. The job that reads `/stats` every morning is in the owner's private repository,
`framecast-go-private`. It runs `scripts/daily-report.js` from here and posts the numbers, never a video's name, on a "Daily report"
issue there, which GitHub emails to the owner. If likes come near the limit you set, or the day used most of D1's free
daily writes, it opens a `limit-alert` issue there.

The counter and that job hold the same key, `STATS_KEY`. `node scripts/counter.js new-key` makes a new one, gives it to
both without showing it, and starts a first report. With your own copy, change `REPORTS_REPO` in that file first.

## What it stores

- per video (or site): its key, link, title and like count, and whether it is a site (listed apart: `?sites=1`). Deleted when its last like is taken back.
  Never a blocked one: apps don't send them, and one from an older app is dropped (`adult` marks rows from before that, never listed)
- per report: the video's key, the install's random ID, the day and the network's mark for that video that day; and what the owner decided by hand about a video
- per install and video: that this install liked it (the install ID is random, made by the app)
- per day: how many likes and un-likes there were
- per install and day, if the app's "Help improve Framecast" is on: the app version, Normal or Beta, and
  how many videos it started in VR in which formats. Never what was watched.
- per network, until the day is over (UTC): how many likes, reports and notes it sent, under one-way marks made with a random
  key. The key is deleted with them, within about an hour. Never an address. (Cloudflare can restore a database to any
  minute of the last 7 days on the free plan; only the owner's account can do that.)

See [PRIVACY.md](../../PRIVACY.md#likes).
