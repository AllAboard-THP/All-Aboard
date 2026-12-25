-- Project covers (projects.md, slice 13). The files are in the media storage,
-- one name per version; a null version means no cover.
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "cover_version" uuid;
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "cover_alt" text;
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "cover_removed_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "project_reports" ADD COLUMN IF NOT EXISTS "snapshot_cover_version" uuid;
