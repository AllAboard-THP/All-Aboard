-- Several passkeys per member (ADR 0011 §6): the user_id index must not be unique.
DROP INDEX IF EXISTS "webauthn_credentials_user_id_idx";
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "webauthn_credentials_user_id_idx" ON "webauthn_credentials" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "member_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"address" text NOT NULL,
	"owner_credential_id" uuid,
	"factory_version" text NOT NULL,
	"deployed_at" timestamptz,
	"link_triple_id" text,
	"link_tx_hash" text,
	"linked_at" timestamptz,
	"publish_attempts" integer DEFAULT 0 NOT NULL,
	"publish_error" text,
	"next_publish_at" timestamptz,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "member_accounts_address_unique" UNIQUE("address")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_accounts" ADD CONSTRAINT "member_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_accounts" ADD CONSTRAINT "member_accounts_owner_credential_id_fk" FOREIGN KEY ("owner_credential_id") REFERENCES "public"."webauthn_credentials"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_accounts_user_id_idx" ON "member_accounts" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "member_account_top_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"amount_wei" numeric(78, 0) NOT NULL,
	"tx_hash" text NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_account_top_ups" ADD CONSTRAINT "member_account_top_ups_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."member_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_account_top_ups_account_id_idx" ON "member_account_top_ups" ("account_id");
