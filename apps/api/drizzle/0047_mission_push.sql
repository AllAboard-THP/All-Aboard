-- Missions slice 6: push notifications about missions, on unless turned off.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "notify_on_mission" boolean DEFAULT true NOT NULL;
