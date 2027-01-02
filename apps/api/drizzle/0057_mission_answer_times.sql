-- Missions slice 10 (Docs/product/missions.md): how long an author takes to answer.
-- `created_at` keeps the first application of someone who applies again, and
-- `decided_at` moves each time the author changes their mind: neither one gives the
-- time to the first answer. Filled only when the columns are new, so that running
-- this again changes nothing.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'mission_applications' AND column_name = 'applied_at'
  ) THEN
    ALTER TABLE "mission_applications"
      ADD COLUMN "applied_at" timestamptz DEFAULT now() NOT NULL,
      ADD COLUMN "first_answered_at" timestamptz;
    UPDATE "mission_applications"
      SET "applied_at" = "created_at", "first_answered_at" = "decided_at";
  END IF;
END $$;
