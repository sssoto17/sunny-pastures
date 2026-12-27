import { describe, expect, it } from "vitest";

import { callApi, loadFarm, plantPlot1, plantWheat, signUpAdmin, signUpPlayer } from "./harness";
import { linkPlayer, signInElsewhere } from "./harness/linkedPlayer";

// MUST-20.1 and 20.2 (ADR-0007 section 4, "Account linking"; #1250): linking keeps the player's id,
// so the farm, its log and its snapshots are unchanged, and signing in to the linked account in
// another browser opens the same farm. The state hash is the server's own, from the admin's audit.

describe("a player who links an account", () => {
	it("opens the same farm, with the same state hash, in another browser", async () => {
		const anonymous = await signUpPlayer();
		await callApi("/api/player", { player: anonymous, method: "PUT", body: { name: "Clover" } });
		const planted = await callApi("/api/farm/actions", { player: anonymous, body: plantWheat });
		expect(planted.status).toBe(200);
		const hash = readHash(planted.body);
		const before = await loadFarm(anonymous);

		const linked = await linkPlayer(anonymous);
		const elsewhere = await signInElsewhere(linked);

		// Not one session read twice: the other browser has its own, for the same player.
		expect(elsewhere.refreshToken === linked.refreshToken).toBe(false);
		expect(elsewhere.id).toBe(anonymous.id);
		expect((await loadFarm(linked)).text).toBe(before.text);
		expect((await loadFarm(elsewhere)).text).toBe(before.text);
		const audit = await callApi(
			`/api/audit?farm=${elsewhere.id}&t=${String(readAt(before.body))}`,
			{
				player: await signUpAdmin(),
			},
		);
		expect(audit.body).toMatchObject({ audit: { seq: 1, hash, faults: [], mismatches: [] } });
	});

	it("plays on in the other browser, and the first one reads the farm it left", async () => {
		const linked = await linkPlayer(await signUpPlayer());
		await callApi("/api/farm/actions", { player: linked, body: plantWheat });
		const elsewhere = await signInElsewhere(linked);

		const played = await callApi("/api/farm/actions", { player: elsewhere, body: plantPlot1 });

		expect(played.status).toBe(200);
		expect(played.body).toMatchObject({ answer: { seq: 2, rebased: false } });
		const { farm } = played.body as { farm: unknown };
		expect((await loadFarm(linked)).body).toMatchObject({ farm });
	});
});

function readHash(body: unknown): string {
	expect(body).toHaveProperty(["answer", "hash"], expect.any(String));

	return (body as { answer: { hash: string } }).answer.hash;
}

// The server time the farm was last written at, which the audit rebuilds it at.
function readAt(body: unknown): number {
	expect(body).toHaveProperty(["farm", "at"], expect.any(Number));

	return (body as { farm: { at: number } }).farm.at;
}
