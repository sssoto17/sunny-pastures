import { describe, expect, it } from "vitest";

import {
	callApi,
	editDatabase,
	expectContractHeaders,
	plantPlot1,
	plantWheat,
	signUpAdmin,
	signUpPlayer,
	type Player,
} from "./harness";
import { recordedFarms, signInReturningPlayer } from "./harness/returningPlayer";

// GET /api/audit (MUST-16.2; ADR-0007 section 3, "The audit"; #878): the admin rebuilds a player's
// farm at a past server time from its log. At the time of an action, the farm's hash must be the one
// the player was answered, which shows that it is the same farm. Who may call the route is T5's
// test, attack/t5-other-farm.test.ts. The current rules version is pinned in actions.test.ts and the
// harness; here the audit must answer the version the player's own action did.

// Long enough between the two actions for a time that is clearly after one and before the other.
const pauseMs = 200;
const hourMs = 60 * 60 * 1_000;

describe("GET /api/audit", () => {
	it("rebuilds a played farm at a past time: the player's own hash, and no invariant broken", async () => {
		const [admin, player] = await Promise.all([signUpAdmin(), signUpPlayer()]);
		await act(player, plantWheat);
		const second = await act(player, plantPlot1);

		const response = await callApi(`/api/audit?farm=${player.id}&t=${String(second.at)}`, {
			player: admin,
		});

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({
			audit: {
				farm: player.id,
				t: second.at,
				seq: 2,
				rulesVersion: second.rulesVersion,
				hash: second.hash,
				faults: [],
			},
		});
		expectContractHeaders(response, ["load", "sim"]);
	});

	it("rebuilds the farm as it was before its later action", async () => {
		const [admin, player] = await Promise.all([signUpAdmin(), signUpPlayer()]);
		const first = await act(player, plantWheat);
		await new Promise((resolve) => setTimeout(resolve, pauseMs));
		const second = await act(player, plantPlot1);
		const between = second.at - pauseMs / 2;
		expect(between).toBeGreaterThan(first.at);

		const [atFirst, atBetween] = await Promise.all(
			[first.at, between].map(
				async (t) =>
					await callApi(`/api/audit?farm=${player.id}&t=${String(t)}`, { player: admin }),
			),
		);

		// The hash covers the farm's own clock too, so only the moment of an action has a known one.
		expect(atFirst?.body).toMatchObject({
			audit: { t: first.at, seq: 1, hash: first.hash, faults: [] },
		});
		expect(atBetween?.body).toMatchObject({ audit: { t: between, seq: 1, faults: [] } });
	});

	// MUST-16.3 (#879): a content release alone must not flag the farms that were played before it.
	it("doesn't flag an untouched farm that was played across a rules-version upgrade", async () => {
		const [admin, player] = await Promise.all([
			signUpAdmin(),
			signInReturningPlayer(recordedFarms.untouched),
		]);
		const harvested = await act(player, {
			action: { type: "harvest", plot: 0 },
			expectedSeq: 2,
		});
		expect(harvested.rulesVersion, "the version after the recorded log's 3").toBeGreaterThan(3);

		const response = await callApi(`/api/audit?farm=${player.id}&t=${String(harvested.at)}`, {
			player: admin,
		});

		expect(response.status).toBe(200);
		expect(response.body).toStrictEqual({
			audit: {
				farm: player.id,
				t: harvested.at,
				seq: 3,
				rulesVersion: harvested.rulesVersion,
				hash: harvested.hash,
				faults: [],
				mismatches: [],
			},
		});
		const snapshots = await editDatabase(
			(sql) => sql`select 1 from game.snapshots where farm_id = ${player.id}`,
		);
		expect(snapshots.count, "snapshots the audit compared").toBe(1);
	});

	it("refuses a time later than the server's with 400", async () => {
		const [admin, player] = await Promise.all([signUpAdmin(), signUpPlayer()]);
		const { at } = await act(player, plantWheat);

		const response = await callApi(`/api/audit?farm=${player.id}&t=${String(at + hourMs)}`, {
			player: admin,
		});

		expect(response.status).toBe(400);
		expect(response.body).toMatchObject({ error: "bad_request" });
		expect(response.body).not.toHaveProperty("audit");
		expectContractHeaders(response);
	});
});

/** An accepted action: the server time it took effect at, its rules version, and its answered hash. */
interface Accepted {
	readonly at: number;
	readonly rulesVersion: number;
	readonly hash: string;
}

/** Sends one action, checked 200. */
async function act(player: Player, body: object): Promise<Accepted> {
	const response = await callApi("/api/farm/actions", { player, body });
	expect(response.status).toBe(200);
	expect(response.body).toMatchObject({
		answer: { hash: expect.stringMatching(/^[0-9a-f]{64}$/) as unknown },
		farm: { at: expect.any(Number) as unknown, rulesVersion: expect.any(Number) as unknown },
	});

	const { answer, farm } = response.body as {
		answer: { hash: string };
		farm: { at: number; rulesVersion: number };
	};
	return { at: farm.at, rulesVersion: farm.rulesVersion, hash: answer.hash };
}
