-- Signing flow of member accounts (ADR 0011 §3, #213).
CREATE TABLE IF NOT EXISTS "member_user_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"status" text DEFAULT 'prepared' NOT NULL,
	"user_op" jsonb NOT NULL,
	"user_op_hash" text NOT NULL,
	"attestation_ids" uuid[] NOT NULL,
	"valid_until" timestamptz NOT NULL,
	"signer_address" text,
	"signer_credential_id" uuid,
	"signed_at" timestamptz,
	"tx_hash" text,
	"published_at" timestamptz,
	"error" text,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "member_user_operations_user_op_hash_unique" UNIQUE("user_op_hash"),
	CONSTRAINT "member_user_operations_status" CHECK ("status" in ('prepared', 'submitting', 'submitted', 'confirmed', 'failed', 'superseded'))
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_user_operations" ADD CONSTRAINT "member_user_operations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_user_operations" ADD CONSTRAINT "member_user_operations_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."member_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_user_operations" ADD CONSTRAINT "member_user_operations_signer_credential_id_fk" FOREIGN KEY ("signer_credential_id") REFERENCES "public"."webauthn_credentials"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_user_operations_account_status_idx" ON "member_user_operations" ("account_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_user_operations_status_idx" ON "member_user_operations" ("status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "member_attestations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid,
	"action" text NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"term_id" text NOT NULL,
	"curve_id" integer DEFAULT 1 NOT NULL,
	"assets_wei" numeric(78, 0),
	"status" text DEFAULT 'pending' NOT NULL,
	"operation_id" uuid,
	"error" text,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	"updated_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "member_attestations_action" CHECK ("action" in ('deposit', 'redeem')),
	CONSTRAINT "member_attestations_status" CHECK ("status" in ('pending', 'submitted', 'confirmed', 'failed', 'cancelled')),
	CONSTRAINT "member_attestations_assets" CHECK (("action" = 'deposit') = ("assets_wei" is not null))
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_attestations" ADD CONSTRAINT "member_attestations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_attestations" ADD CONSTRAINT "member_attestations_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."member_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "member_attestations" ADD CONSTRAINT "member_attestations_operation_id_fk" FOREIGN KEY ("operation_id") REFERENCES "public"."member_user_operations"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_attestations_user_status_idx" ON "member_attestations" ("user_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_attestations_source_idx" ON "member_attestations" ("source_type", "source_id");
