-- Run once on the database made before 2026-12-10 (schema.sql has it for new ones):
--   npx wrangler d1 execute framecast --remote --file migrate-problems.sql
ALTER TABLE usage_days ADD COLUMN problems TEXT NOT NULL DEFAULT '{}';
