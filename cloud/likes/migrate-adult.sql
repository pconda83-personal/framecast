-- Run once on the database made before 2026-12-05 (schema.sql has it for new ones):
--   npx wrangler d1 execute framecast --remote --file migrate-adult.sql
ALTER TABLE videos ADD COLUMN adult INTEGER NOT NULL DEFAULT 0;
