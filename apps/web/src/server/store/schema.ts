// The B100 store's tables (#331, decisions 1, 3, 4 and 5; ADR-0001). The store owns its tables
// (#331 decision 9), and drizzle-kit generates the migrations from this file into
// supabase/migrations. No `server-only` here: drizzle-kit loads this file outside Next. What
// drizzle-kit can't express (the game_api role, its grants and the revokes) is in a custom
// migration beside the generated one.
import { sql } from "drizzle-orm";
import {
	bigint,
	check,
	doublePrecision,
	integer,
	jsonb,
	pgSchema,
	primaryKey,
	text,
	timestamp,
	unique,
	uuid,
	type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

/**
 * Not in `[api].schemas` (supabase/config.toml), so PostgREST never exposes it; only the server
 * reaches it, as game_api (#331 decision 1).
 */
export const game = pgSchema("game");

/**
 * The action log, append-only by grant (game_api has `select` and `insert` only; ADR-0001, T10).
 * `seq` and `at` are `bigint` read as numbers: Drizzle converts with `Number()`, so the checks
 * refuse a value above 2^53 - 1 when it is written (#331 decision 4). `at` is server time in ms.
 * `rules_version` has no default, so a write that forgets to stamp it fails (ADR-0006).
 */
export const actions = game
	.table(
		"actions",
		{
			farmId: uuid("farm_id")
				.notNull()
				.references(() => authUsers.id, { onDelete: "cascade" }),
			seq: bigint("seq", { mode: "number" }).notNull(),
			at: bigint("at", { mode: "number" }).notNull(),
			action: jsonb("action").notNull(),
			idempotencyKey: uuid("idempotency_key").notNull(),
			answer: jsonb("answer").notNull(),
			rulesVersion: integer("rules_version").notNull(),
		},
		(table) => [
			primaryKey({ columns: [table.farmId, table.seq] }),
			unique("actions_farm_id_idempotency_key_unique").on(table.farmId, table.idempotencyKey),
			checkSafeInteger("actions_seq_check", table.seq, 1),
			checkSafeInteger("actions_at_check", table.at, 0),
			check("actions_rules_version_check", sql`${table.rulesVersion} > 0`),
		],
	)
	.enableRLS();

/**
 * A cache of the state at `seq`, keyed by rules version: at the same `seq` the higher version wins
 * (ADR-0006, section 5). Rebuildable from the log, so never the truth.
 */
export const snapshots = game
	.table(
		"snapshots",
		{
			farmId: uuid("farm_id")
				.notNull()
				.references(() => authUsers.id, { onDelete: "cascade" }),
			seq: bigint("seq", { mode: "number" }).notNull(),
			at: bigint("at", { mode: "number" }).notNull(),
			state: jsonb("state").notNull(),
			rulesVersion: integer("rules_version").notNull(),
		},
		(table) => [
			primaryKey({ columns: [table.farmId, table.seq, table.rulesVersion] }),
			checkSafeInteger("snapshots_seq_check", table.seq, 1),
			checkSafeInteger("snapshots_at_check", table.at, 0),
			check("snapshots_rules_version_check", sql`${table.rulesVersion} > 0`),
		],
	)
	.enableRLS();

/**
 * The player's profile (MUST-08.1; #872): the display name they picked on first play, not unique,
 * and editable. A row only once a name is set, so a player with none reads as `null`. Not farm
 * history: game_api may update it, unlike the log (ADR-0001 doesn't apply). The check is the same
 * rule `http/` applies, so a write that skips it still can't store a blank or oversized name.
 */
export const players = game
	.table(
		"players",
		{
			playerId: uuid("player_id")
				.primaryKey()
				.references(() => authUsers.id, { onDelete: "cascade" }),
			displayName: text("display_name").notNull(),
		},
		(table) => [
			check("players_display_name_check", sql`char_length(${table.displayName}) between 1 and 24`),
		],
	)
	.enableRLS();

// METRICS (MUST-19; #966): telemetry, not farm history (ADR-0001 doesn't apply). game_api may only
// insert, and no foreign key reaches the farm log or auth.users. `at` is the database's clock at the
// insert, for the export's window. No expiry: the admin truncates them once the thesis is graded.

/** One game request's phases (MUST-19.1) in ms; null for one that never ran, as in the header. */
export const latencySamples = game
	.table(
		"latency_samples",
		{
			id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
			route: text("route").notNull(),
			status: integer("status").notNull(),
			loadMs: doublePrecision("load_ms"),
			simMs: doublePrecision("sim_ms"),
			commitMs: doublePrecision("commit_ms"),
			totalMs: doublePrecision("total_ms").notNull(),
			at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
		},
		(table) => [
			check(
				"latency_samples_route_check",
				sql`${table.route} in ('GET /api/farm', 'POST /api/farm/actions', 'PUT /api/player')`,
			),
			check("latency_samples_status_check", sql`${table.status} between 100 and 599`),
		],
	)
	.enableRLS();

/** One batch of the client's counts since its last accepted report (MUST-19.2), capped at 1000. */
export const reconciliationReports = game
	.table(
		"reconciliation_reports",
		{
			id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
			farmId: uuid("farm_id").notNull(),
			predicted: integer("predicted").notNull(),
			reconciled: integer("reconciled").notNull(),
			at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
		},
		(table) => [
			check("reconciliation_reports_predicted_check", sql`${table.predicted} between 0 and 1000`),
			check(
				"reconciliation_reports_reconciled_check",
				sql`${table.reconciled} between 0 and ${table.predicted}`,
			),
		],
	)
	.enableRLS();

/** A Level (`"3"`) or a facility tier (`"bakery:2"`) reached (MUST-19.3), timed from seq 1's `at`. */
export const unlockEvents = game
	.table(
		"unlock_events",
		{
			id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
			farmId: uuid("farm_id").notNull(),
			kind: text("kind").notNull(),
			reached: text("reached").notNull(),
			sinceCreatedMs: bigint("since_created_ms", { mode: "number" }).notNull(),
			rulesVersion: integer("rules_version").notNull(),
			at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
		},
		(table) => [
			check("unlock_events_kind_check", sql`${table.kind} in ('level', 'tier')`),
			checkSafeInteger("unlock_events_since_created_ms_check", table.sinceCreatedMs, 0),
			check("unlock_events_rules_version_check", sql`${table.rulesVersion} > 0`),
		],
	)
	.enableRLS();

/**
 * `column between min and 2^53 - 1`. Drizzle reads `bigint` with `Number()`, which silently loses
 * precision above 2^53 - 1, so the database refuses such a value when it's written (#331 decision 4).
 */
function checkSafeInteger(name: string, column: AnyPgColumn, min: 0 | 1) {
	return check(
		name,
		sql`${column} between ${sql.raw(String(min))} and ${sql.raw(String(Number.MAX_SAFE_INTEGER))}`,
	);
}
