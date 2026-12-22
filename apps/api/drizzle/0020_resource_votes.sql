-- #215: resource votes, slice 1 (Postgres only). Docs/product/resource-votes.md
DO $$ BEGIN
	CREATE TYPE "public"."resource_vote_reason" AS ENUM('outdated', 'incorrect', 'off_topic', 'low_quality');
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resource_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"resource_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	"value" smallint NOT NULL,
	"reason" "resource_vote_reason",
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "resource_votes_value" CHECK ("resource_votes"."value" in (1, -1)),
	CONSTRAINT "resource_votes_reason_on_down_only" CHECK (("resource_votes"."value" = -1) = ("resource_votes"."reason" is not null))
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "resource_votes" ADD CONSTRAINT "resource_votes_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."resources"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "resource_votes" ADD CONSTRAINT "resource_votes_voter_id_users_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resource_votes_resource_voter_unique" ON "resource_votes" USING btree ("resource_id","voter_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resource_votes_resource_revoked_idx" ON "resource_votes" USING btree ("resource_id","revoked_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resource_votes_voter_updated_idx" ON "resource_votes" USING btree ("voter_id","updated_at");
