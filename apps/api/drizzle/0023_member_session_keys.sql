-- Device session keys of member accounts (ADR 0011 §3a, #214).
CREATE TABLE IF NOT EXISTS "member_session_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"signer_address" text NOT NULL,
	"permission_id" text NOT NULL,
	"deposit_cap_wei" numeric(78, 0) NOT NULL,
	"valid_until" timestamptz NOT NULL,
	"quota" integer NOT NULL,
	"used" integer DEFAULT 0 NOT NULL,
	"kernel_nonce" integer NOT NULL,
	"enable_hash" text NOT NULL,
	"enable_signature" text,
	"status" text DEFAULT 'pending_approval' NOT NULL,
	"label" text,
	"approved_at" timestamptz,
	"installed_at" timestamptz,
	"revoked_at" timestamptz,
	"last_used_at" timestamptz,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "member_session_keys_status" CHECK ("status" in ('pending_approval', 'approved', 'active', 'revoking', 'revoked'))
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_session_keys" ADD CONSTRAINT "member_session_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_session_keys" ADD CONSTRAINT "member_session_keys_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."member_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_session_keys_user_status_idx" ON "member_session_keys" ("user_id", "status");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "member_session_keys_account_permission_unique" ON "member_session_keys" ("account_id", "permission_id");
--> statement-breakpoint
ALTER TABLE "member_user_operations" ADD COLUMN IF NOT EXISTS "purpose" text DEFAULT 'attest' NOT NULL;
--> statement-breakpoint
ALTER TABLE "member_user_operations" ADD COLUMN IF NOT EXISTS "session_key_id" uuid;
--> statement-breakpoint
ALTER TABLE "member_user_operations" ADD COLUMN IF NOT EXISTS "enables_session_key" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_user_operations" ADD CONSTRAINT "member_user_operations_purpose" CHECK ("purpose" in ('attest', 'revoke_session_key'));
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_user_operations" ADD CONSTRAINT "member_user_operations_session_key_id_fk" FOREIGN KEY ("session_key_id") REFERENCES "public"."member_session_keys"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
