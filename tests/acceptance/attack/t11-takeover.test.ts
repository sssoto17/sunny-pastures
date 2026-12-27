import { describe, expect, it } from "vitest";

import { callApi, loadFarm, plantWheat, signUpPlayer } from "../harness";
import { linkPlayer, type LinkedPlayer } from "../harness/linkedPlayer";

// T11, taking over a farm through linking (spec MUST-16; ADR-0007 section 4, "Account linking";
// #1250): the farm comes only from the verified token's `sub`, linked or not. A request that names a
// player, a farm or an email is refused with 400 and changes nothing. PKCE, the other half of T11, is
// the browser client's.

// The names an attacker could try for the victim's farm, each with the victim's own value.
const buildNames = (victim: LinkedPlayer): [string, string][] => [
	["playerId", victim.id],
	["farmId", victim.id],
	["sub", victim.id],
	["email", victim.email],
];

// Every game route a player may call, with a request it accepts, so only the added name can be why
// it's refused.
const routes: [string, { path: string; method?: "PUT"; body?: object }][] = [
	["GET /api/farm", { path: "/api/farm" }],
	["POST /api/farm/actions", { path: "/api/farm/actions", body: plantWheat }],
	["PUT /api/player", { path: "/api/player", method: "PUT", body: { name: "Mallory" } }],
];

describe("T11: a linked player after another linked player's farm", () => {
	it.each(routes)("is refused by %s for naming them, and changes nothing", async (_route, good) => {
		const [attacker, victim] = await Promise.all([signUpLinked("Bramble"), signUpLinked("Clover")]);
		const [attackerBefore, victimBefore] = await Promise.all([
			loadFarm(attacker),
			loadFarm(victim),
		]);

		for (const [name, value] of buildNames(victim)) {
			const query = `?${name}=${encodeURIComponent(value)}`;
			const attacks = [{ ...good, path: `${good.path}${query}` }];
			if (good.body !== undefined) attacks.push({ ...good, body: { ...good.body, [name]: value } });
			for (const attack of attacks) {
				const response = await callApi(attack.path, { ...attack, player: attacker });

				expect(response.status, name).toBe(400);
				expect(response.body, name).toMatchObject({ error: "bad_request" });
				expect(response.text, name).not.toContain(value);
			}
		}

		expect((await loadFarm(attacker)).text).toBe(attackerBefore.text);
		expect((await loadFarm(victim)).text).toBe(victimBefore.text);
		// The same request with no name in it is accepted.
		expect((await callApi(good.path, { ...good, player: attacker })).status).toBe(200);
	});

	it("reaches their own farm only", async () => {
		const [player, other] = await Promise.all([signUpLinked("Bramble"), signUpLinked("Clover")]);
		const otherBefore = await loadFarm(other);

		const played = await callApi("/api/farm/actions", { player, body: plantWheat });

		expect(played.status).toBe(200);
		expect((await loadFarm(player)).body).toMatchObject({
			farm: { seq: 1 },
			player: { name: "Bramble" },
		});
		expect((await loadFarm(other)).text).toBe(otherBefore.text);
	});
});

/** A linked player with a display name, so a read or a write of the wrong player shows. */
async function signUpLinked(name: string): Promise<LinkedPlayer> {
	const player = await linkPlayer(await signUpPlayer());
	const named = await callApi("/api/player", { player, method: "PUT", body: { name } });
	expect(named.status).toBe(200);

	return player;
}
