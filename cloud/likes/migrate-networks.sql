-- Run once on the database made before 2026-12-26 (schema.sql has it for new ones):
--   npx wrangler d1 execute framecast --remote --file migrate-networks.sql
-- Reports from before this keep counting one per install, as if made on one day, so what they hid stays hidden.
ALTER TABLE reports ADD COLUMN network TEXT NOT NULL DEFAULT '';
UPDATE reports SET network = install, day = (SELECT MAX(day) FROM reports AS same WHERE same.key = reports.key);
