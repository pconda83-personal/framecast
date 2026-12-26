-- The like counter's database (Cloudflare D1, free plan). Safe to run again: it only adds what's missing.
-- Apply: npx wrangler d1 execute framecast --remote --file schema.sql

-- One row per video that was ever liked. count = how many installs like it now.
CREATE TABLE IF NOT EXISTS videos (
  key      TEXT PRIMARY KEY,    -- one key per video, from any of its links (app/video-key.js)
  url      TEXT NOT NULL,
  title    TEXT NOT NULL DEFAULT '',
  count    INTEGER NOT NULL DEFAULT 0,
  liked_at INTEGER,             -- when it was last newly liked (seconds), for "Recently liked"
  adult    INTEGER NOT NULL DEFAULT 0,  -- 1: 18+ (listed only when asked: worker.mjs). Added 2026-12-05:
                                        -- on the database made before, run migrate-adult.sql once
  site     INTEGER NOT NULL DEFAULT 0   -- 1: a site, not a video (listed apart: ?sites=1). Added 2026-12-06:
                                        -- on the database made before, run migrate-site.sql once
);
CREATE INDEX IF NOT EXISTS videos_by_count ON videos (count DESC);
CREATE INDEX IF NOT EXISTS videos_by_liked ON videos (liked_at DESC);

-- Which install likes which video: one like per install per video. install is a random ID made by the app.
CREATE TABLE IF NOT EXISTS likes (
  key     TEXT NOT NULL,
  install TEXT NOT NULL,
  PRIMARY KEY (key, install)
);

-- Likes and un-likes per day (UTC), for the daily report and the limit alert.
CREATE TABLE IF NOT EXISTS like_days (
  day     TEXT PRIMARY KEY,     -- 2026-12-04
  likes   INTEGER NOT NULL DEFAULT 0,
  unlikes INTEGER NOT NULL DEFAULT 0
);

-- The app's anonymous daily note (Settings > Help improve Framecast): one row per install per day.
CREATE TABLE IF NOT EXISTS usage_days (
  day     TEXT NOT NULL,
  install TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT '',   -- production or beta
  casts   INTEGER NOT NULL DEFAULT 0, -- videos started in VR
  formats TEXT NOT NULL DEFAULT '{}', -- {"flat":2,"180sbs":1}
  problems TEXT NOT NULL DEFAULT '{}', -- {"drm":3,"drm.bigscreen":2,"drm.solved":1}
  PRIMARY KEY (day, install)
);

-- How much one network sent today, under a one-way mark made with the day's key (limits.mjs). Deleted when the day is over.
CREATE TABLE IF NOT EXISTS limits (
  who  TEXT NOT NULL,
  hour INTEGER NOT NULL,        -- when the count began: the day's first hour, in hours since 1970
  sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (who, hour)
);

-- The random key today's marks are made with. Deleted when the day is over: then no mark leads back to a network.
CREATE TABLE IF NOT EXISTS day_keys (
  day TEXT PRIMARY KEY,
  key TEXT NOT NULL
);

-- Moderation (docs/MODERATION.md): who reported which video (one per install), and what the owner decided by hand.
CREATE TABLE IF NOT EXISTS reports (
  key     TEXT NOT NULL,
  install TEXT NOT NULL,
  day     TEXT NOT NULL,
  network TEXT NOT NULL DEFAULT '', -- the network's mark for this video that day (limits.mjs). Added 2026-12-26:
                                    -- on the database made before, run migrate-networks.sql once
  PRIMARY KEY (key, install)
);
CREATE TABLE IF NOT EXISTS decisions (
  key    TEXT PRIMARY KEY,
  status TEXT NOT NULL,         -- 'blocked': on no list; 'ok': listed, whatever the reports say
  day    TEXT NOT NULL
);
