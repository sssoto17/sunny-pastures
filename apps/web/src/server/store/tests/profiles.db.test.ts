import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { createPlayer, readStack } from "../../db/tests/stack";
import { createProfileStore } from "../index";
import { players } from "../schema";

// The profile store against the local stack (#872): game_api reads, writes and renames a display
// name; the admin connection (postgres) checks the grants and removes the players it made.
const stack = readStack();
const admin = postgres(stack.adminDatabaseUrl, { max: 1 });
const gameApi = drizzle(postgres(stack.databaseUrl, { max: 1 }));
const profiles = createProfileStore(gameApi);

afterAll(async () => {
	await Promise.all([admin.end(), gameApi.$client.end()]);
});

/** A refusal from Postgres, by its SQLSTATE, as Drizzle wraps it. */
function refusedWith(code: string) {
	return { cause: { code } };
}

describe("createProfileStore", () => {
	it("reads null for a player with no name, then the name they set, then the new one", async () => {
		const playerId = await createPlayer();

		expect(await profiles.readName(playerId)).toBeNull();
		await profiles.writeName(playerId, "Clover");
		expect(await profiles.readName(playerId)).toBe("Clover");
		await profiles.writeName(playerId, "Clover Hill");
		expect(await profiles.readName(playerId)).toBe("Clover Hill");

		await admin`delete from auth.users where id = ${playerId}`;
	});

	it("lets two players share a name (MUST-08.1)", async () => {
		const [first, second] = await Promise.all([createPlayer(), createPlayer()]);

		await profiles.writeName(first, "Sam");
		await profiles.writeName(second, "Sam");

		expect(await profiles.readName(first)).toBe("Sam");
		expect(await profiles.readName(second)).toBe("Sam");
		await admin`delete from auth.users where id in (${first}, ${second})`;
	});

	it("refuses a blank or oversized name, and a player with no auth.users row", async () => {
		const playerId = await createPlayer();

		await expect(profiles.writeName(playerId, "")).rejects.toMatchObject(refusedWith("23514"));
		await expect(profiles.writeName(playerId, "x".repeat(25))).rejects.toMatchObject(
			refusedWith("23514"),
		);
		// 24 code points, though 48 UTF-16 units: the check counts characters, as `http/` does.
		await profiles.writeName(playerId, "🌻".repeat(24));
		await expect(profiles.writeName(randomUUID(), "Sam")).rejects.toMatchObject(
			refusedWith("23503"),
		);
		await admin`delete from auth.users where id = ${playerId}`;
	});

	it("goes with the player's auth.users row (on delete cascade)", async () => {
		const playerId = await createPlayer();
		await profiles.writeName(playerId, "Gone");

		await admin`delete from auth.users where id = ${playerId}`;

		const rows = await admin`select 1 from game.players where player_id = ${playerId}`;
		expect(rows).toHaveLength(0);
	});

	it("lets game_api never delete a name, and PostgREST's roles nothing", async () => {
		await expect(gameApi.delete(players)).rejects.toMatchObject(refusedWith("42501"));
		const [granted] = await admin`
			select has_table_privilege('anon', 'game.players', 'select, insert, update, delete')
				or has_table_privilege('authenticated', 'game.players', 'select, insert, update, delete') as any`;
		expect(granted).toEqual({ any: false });
	});
});
