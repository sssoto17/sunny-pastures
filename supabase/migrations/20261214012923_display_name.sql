-- The player's display name (MUST-08.1; #872): drizzle-kit's output from
-- apps/web/src/server/store/schema.ts, with the grants at the end added by hand, so the table and
-- its grants ship as one forward-only file. The latency samples' route check gains PUT /api/player.
CREATE TABLE "game"."players" (
	"player_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	CONSTRAINT "players_display_name_check" CHECK (char_length("game"."players"."display_name") between 1 and 24)
);
--> statement-breakpoint
ALTER TABLE "game"."players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "game"."latency_samples" DROP CONSTRAINT "latency_samples_route_check";--> statement-breakpoint
ALTER TABLE "game"."players" ADD CONSTRAINT "players_player_id_users_id_fk" FOREIGN KEY ("player_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."latency_samples" ADD CONSTRAINT "latency_samples_route_check" CHECK ("game"."latency_samples"."route" in ('GET /api/farm', 'POST /api/farm/actions', 'PUT /api/player'));
--> statement-breakpoint
-- PostgREST's roles and everyone else get nothing, as for the game tables (20261119053545_game_api_role).
REVOKE ALL ON game.players FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
-- A profile, not farm history: game_api reads, writes and renames, but never deletes (the row goes
-- with its auth.users row, on delete cascade).
GRANT SELECT, INSERT, UPDATE ON game.players TO game_api;
