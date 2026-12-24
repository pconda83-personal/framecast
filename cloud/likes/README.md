# The like counter and usage counts (cloud)

`worker.mjs` counts anonymous likes (Most liked, Recently liked) and the app's anonymous daily usage
note, and gives the daily report its numbers. It runs as a [Cloudflare Worker](https://developers.cloudflare.com/workers/)
on the free plan, with one [D1](https://developers.cloudflare.com/d1/) database (tables: `schema.sql`).
Nothing here is in the app download: the app only knows the worker's address.

It is online at **https://framecast-likes.pconda83.workers.dev** (Cloudflare account of the project owner).

## Changing it

1. Edit `worker.mjs` (and `schema.sql` for a new table or column), and run its tests:
   `node --test tests/likes-worker.test.js` from the repo folder. They run the real worker on a real local
   database (Cloudflare's Miniflare), so they need this folder's tools: `npm install --no-save wrangler` here.
2. A new table or column: `npx wrangler d1 execute framecast --remote --file schema.sql` (safe to run again).
3. `npx wrangler deploy` in this folder.

## Setting it up from nothing (done once already)

1. Sign in to Cloudflare (a free account): `npx wrangler login`. New accounts also need a workers.dev subdomain.
2. `npx wrangler d1 create framecast`, and put the `database_id` it prints into `wrangler.toml`.
3. `npx wrangler d1 execute framecast --remote --file schema.sql`
4. Secrets: `npx wrangler secret put SALT` (any long random text, for hashing internet addresses) and
   `npx wrangler secret put STATS_KEY` (any long random text; the daily report sends it to read `/stats`).
5. `npx wrangler deploy`. Put the address it prints in `app/likes.js` (`LIKES_URL`).

## The daily report

`.github/workflows/daily-report.yml` reads `/stats` every morning and posts the numbers on GitHub (a
comment on the "Daily report" issue, which GitHub emails you). If likes come near the limit you set, or
the day used most of D1's free daily writes, it opens a `limit-alert` issue. It needs the same STATS_KEY
as a GitHub secret: repo Settings → Secrets and variables → Actions → New repository secret, named `STATS_KEY`.

## What it stores

- per video (or site): its key, link, title and like count, and whether it is a site (listed apart: `?sites=1`). Deleted when its last like is taken back.
  Never an 18+ one: apps don't send them, and one from an older app is dropped (`adult` marks rows from before that, never listed)
- per install and video: that this install liked it (the install ID is random, made by the app)
- per day: how many likes and un-likes there were
- per install and day, if the app's "Help improve Framecast" is on: the app version, Normal or Beta, and
  how many videos it started in VR in which formats. Never what was watched.
- per internet address, for at most two hours: how many likes and notes it sent that hour, under a salted hash

See [PRIVACY.md](../../PRIVACY.md#likes).
