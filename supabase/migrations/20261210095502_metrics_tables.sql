-- The MUST-19 metrics tables (#966): drizzle-kit's output from apps/web/src/server/store/schema.ts,
-- with the grants at the end added by hand, so tables and grants ship as one forward-only file.
CREATE TABLE "game"."latency_samples" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "game"."latency_samples_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"route" text NOT NULL,
	"status" integer NOT NULL,
	"load_ms" double precision,
	"sim_ms" double precision,
	"commit_ms" double precision,
	"total_ms" double precision NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "latency_samples_route_check" CHECK ("game"."latency_samples"."route" in ('GET /api/farm', 'POST /api/farm/actions')),
	CONSTRAINT "latency_samples_status_check" CHECK ("game"."latency_samples"."status" between 100 and 599)
);
--> statement-breakpoint
ALTER TABLE "game"."latency_samples" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "game"."reconciliation_reports" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "game"."reconciliation_reports_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"farm_id" uuid NOT NULL,
	"predicted" integer NOT NULL,
	"reconciled" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reconciliation_reports_predicted_check" CHECK ("game"."reconciliation_reports"."predicted" between 0 and 1000),
	CONSTRAINT "reconciliation_reports_reconciled_check" CHECK ("game"."reconciliation_reports"."reconciled" between 0 and "game"."reconciliation_reports"."predicted")
);
--> statement-breakpoint
ALTER TABLE "game"."reconciliation_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "game"."unlock_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "game"."unlock_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"farm_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"reached" text NOT NULL,
	"since_created_ms" bigint NOT NULL,
	"rules_version" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unlock_events_kind_check" CHECK ("game"."unlock_events"."kind" in ('level', 'tier')),
	CONSTRAINT "unlock_events_since_created_ms_check" CHECK ("game"."unlock_events"."since_created_ms" between 0 and 9007199254740991),
	CONSTRAINT "unlock_events_rules_version_check" CHECK ("game"."unlock_events"."rules_version" > 0)
);
--> statement-breakpoint
ALTER TABLE "game"."unlock_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- PostgREST's roles and everyone else get nothing, as for the game tables (20261119053545_game_api_role).
REVOKE ALL ON game.latency_samples, game.reconciliation_reports, game.unlock_events FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
-- Append-only by grant: game_api may insert, never read, update or delete. Identity columns need no sequence grant.
GRANT INSERT ON game.latency_samples, game.reconciliation_reports, game.unlock_events TO game_api;
