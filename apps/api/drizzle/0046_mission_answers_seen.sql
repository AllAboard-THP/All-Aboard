-- Missions slice 5: when an applicant last read the answers to their applications.
-- Set only when the column is new: old answers must not all light up at once, and
-- running this again must not hide a new one.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'mission_applications' AND column_name = 'seen_at'
  ) THEN
    ALTER TABLE "mission_applications" ADD COLUMN "seen_at" timestamptz;
    UPDATE "mission_applications" SET "seen_at" = now();
  END IF;
END $$;
