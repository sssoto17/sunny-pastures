import { describe, expect, it } from "vitest";

import {
	callApi,
	editDatabase,
	plantPlot1,
	plantWheat,
	signUpAdmin,
	signUpPlayer,
	type Player,
} from "../harness";
import { recordedFarms, signInReturningPlayer } from "../harness/returningPlayer";

// T10, editing a log or snapshot row directly in the database (spec MUST-16.4; ADR-0006, section 9;
// #879): the audit flags the farm. Each edit leaves a farm the rules allow, so no limit gives it
// away, and `faults` stays empty: only the comparison with what was stored beside the row can tell.
// The audit answers `mismatches`, a phrase each; their wording isn't part of the contract. Each farm
// is audited before the edit too, so the flag can only come from the edit.

describe("T10: a stored row edited directly in the database", () => {
	it("flags a farm whose logged action was changed to another the rules accept", async () => {
		const [admin, player] = await Promise.all([signUpAdmin(), signUpPlayer()]);
		await act(player, plantWheat);
		await act(player, plantPlot1);
		expect(await audit(admin, player)).toMatchObject({ seq: 2, faults: [], mismatches: [] });

		// The second wheat, moved to the third plot, which was as free as the second.
		const edited = await editDatabase(
			(sql) => sql`
				update game.actions set action = jsonb_set(action, '{plot}', '2')
				where farm_id = ${player.id} and seq = 2`,
		);
		expect(edited.count).toBe(1);

		expect(await audit(admin, player)).toMatchObject({
			seq: 2,
			faults: [],
			mismatches: [expect.any(String)],
		});
	});

	it("flags a farm whose snapshot was given more coins, within every limit", async () => {
		// The game stores a snapshot at every 100th action, and at a farm's first action under a new
		// rules version, which a returning player reaches in one.
		const [admin, player] = await Promise.all([
			signUpAdmin(),
			signInReturningPlayer(recordedFarms.snapshotEdited),
		]);
		await act(player, { action: { type: "harvest", plot: 0 }, expectedSeq: 2 });
		expect(await audit(admin, player)).toMatchObject({ seq: 3, faults: [], mismatches: [] });

		const edited = await editDatabase(
			(sql) => sql`
				update game.snapshots
				set state = jsonb_set(state, '{coins}', to_jsonb((state ->> 'coins')::int + 500))
				where farm_id = ${player.id}`,
		);
		expect(edited.count).toBe(1);

		// The edit reaches the player, so it is worth making: their farm now holds the coins.
		const farm = await callApi("/api/farm", { player });
		expect(farm.body).toMatchObject({ farm: { seq: 3, state: { coins: 546 } } });
		expect(await audit(admin, player)).toMatchObject({
			seq: 3,
			faults: [],
			mismatches: [expect.any(String)],
		});
	});
});

/** Sends one action, checked 200. */
async function act(player: Player, body: object): Promise<void> {
	const response = await callApi("/api/farm/actions", { player, body });
	expect(response.status).toBe(200);
}

/** The admin's audit of the player's farm at its last action's time, checked 200. */
async function audit(admin: Player, player: Player): Promise<unknown> {
	const loaded = await callApi("/api/farm", { player });
	expect(loaded.body).toMatchObject({ farm: { at: expect.any(Number) as unknown } });
	const { farm } = loaded.body as { farm: { at: number } };

	const response = await callApi(`/api/audit?farm=${player.id}&t=${String(farm.at)}`, {
		player: admin,
	});
	expect(response.status).toBe(200);
	expect(response.body).toHaveProperty("audit");

	return (response.body as { audit: unknown }).audit;
}
