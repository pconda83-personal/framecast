# The like counter (cloud)

`worker.mjs` counts anonymous likes for Framecast's "Top picks" list. It runs as a
[Cloudflare Worker](https://developers.cloudflare.com/workers/) on the free plan, with one KV store.
Nothing here is in the app download: the app only knows the worker's address.

## Putting it online (once)

It is online at **https://framecast-likes.pconda83.workers.dev** (Cloudflare account of the project owner).
To update it after changing `worker.mjs`: `npx wrangler deploy` in this folder.

1. Sign in to Cloudflare (a free account) and install its tool here: `npm install --no-save wrangler`, then `npx wrangler login`.
   New accounts also need a workers.dev subdomain (Workers & Pages, Account details).
2. In this folder: `wrangler kv namespace create LIKES` and copy the `id` it prints into `wrangler.toml`.
3. Set a secret salt for hashing internet addresses: `wrangler secret put SALT` (any long random text).
4. `wrangler deploy`. It prints the worker's address, like `https://framecast-likes.<you>.workers.dev`.
5. Put that address in `app/likes.js` (`LIKES_URL`), commit, and release a Beta.

Until step 5, the app sends nothing: likes stay on the PC.

## What it stores

- per video: its key, link, title and like count
- per install and video: that this install liked it (the install ID is random, made by the app)
- per internet address, for one to two hours: how many likes it sent that hour, under a salted hash

See [PRIVACY.md](../../PRIVACY.md#likes).
