import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { createPlayer, readStack } from "../../db/tests/stack";
import { createMetricsStore } from "../index";
import { actions } from "../schema";

// The metrics store against the local stack (#966): game_api inserts each row, and the admin
// connection (postgres) reads it back, since game_api may only insert (append-only by grant).
const stack = readStack();
const admin = postgres(stack.adminDatabaseUrl, { max: 1 });
const gameApi = postgres(stack.databaseUrl, { max: 1 });
const metrics = createMetricsStore(drizzle(gameApi));

afterAll(async () => {
	await Promise.all([admin.end(), gameApi.end()]);
});

const insufficientPrivilege = { code: "42501" };
const checkViolation = { cause: { code: "23514" } };
const tables = ["game.latency_samples", "game.reconciliation_reports", "game.unlock_events"];

describe("createMetricsStore", () => {
	it("appends a latency sample, with null for a phase that never ran", async () => {
		// Finds this run's row; whole µs, since the stack prints float8 to 15 digits, not 17 (#966).
		const totalMs = Math.round(Math.random() * 1e9) / 1000;
		const route = "POST /api/farm/actions";
		await metrics.recordLatency({
			route,
			status: 200,
			loadMs: 1.25,
			simMs: 0.5,
			commitMs: null,
			totalMs,
		});

		const rows = await admin`
			select route, load_ms, sim_ms, commit_ms, total_ms from game.latency_samples
			where total_ms = ${totalMs}`;
		expect(rows).toEqual([
			{ route, load_ms: 1.25, sim_ms: 0.5, commit_ms: null, total_ms: totalMs },
		]);
	});

	it("appends a reconciliation report, and refuses one the request checks would", async () => {
		const farmId = randomUUID();
		await metrics.recordReport(farmId, { predicted: 7, reconciled: 2 });

		const rows = await admin`
			select predicted, reconciled from game.reconciliation_reports where farm_id = ${farmId}`;
		expect(rows).toEqual([{ predicted: 7, reconciled: 2 }]);
		const over = { predicted: 1, reconciled: 2 };
		await expect(metrics.recordReport(farmId, over)).rejects.toMatchObject(checkViolation);
	});

	it("appends one unlock per thing reached, timed from the farm's first action", async () => {
		const farmId = await createPlayer();
		const first = { farmId, seq: 1, at: 10_000, action: {}, answer: {}, rulesVersion: 1 };
		await drizzle(gameApi)
			.insert(actions)
			.values({ ...first, idempotencyKey: randomUUID() });
		const unlocks = [
			{ kind: "level", reached: "2" },
			{ kind: "tier", reached: "bakery:2" },
		] as const;
		const noFirstAction = randomUUID();
		await metrics.recordUnlocks(farmId, { at: 75_000, rulesVersion: 2, unlocks });
		await metrics.recordUnlocks(noFirstAction, { at: 75_000, rulesVersion: 2, unlocks });

		const rows = await admin`
			select farm_id, kind, reached, since_created_ms::int as ms, rules_version
			from game.unlock_events where farm_id in (${farmId}, ${noFirstAction}) order by id`;
		expect(rows).toEqual([
			{ farm_id: farmId, kind: "level", reached: "2", ms: 65_000, rules_version: 2 },
			{ farm_id: farmId, kind: "tier", reached: "bakery:2", ms: 65_000, rules_version: 2 },
		]);
		await admin`delete from auth.users where id = ${farmId}`;
	});

	it.each(tables)(
		"lets game_api only insert into %s, and PostgREST's roles nothing",
		async (table) => {
			const statements = [
				`select 1 from ${table}`,
				`update ${table} set at = now()`,
				`delete from ${table}`,
			];
			for (const statement of statements) {
				await expect(gameApi.unsafe(statement)).rejects.toMatchObject(insufficientPrivilege);
			}
			const [granted] = await admin`
				select has_table_privilege('anon', ${table}, 'select, insert, update, delete')
					or has_table_privilege('authenticated', ${table}, 'select, insert, update, delete') as any`;
			expect(granted).toEqual({ any: false });
		},
	);
});
