-- Run once on the database made before 2026-12-06 (schema.sql has it for new ones):
--   npx wrangler d1 execute framecast --remote --file migrate-site.sql
-- Sites liked before this (by apps without the site mark) stay listed as videos until liked again.
ALTER TABLE videos ADD COLUMN site INTEGER NOT NULL DEFAULT 0;
