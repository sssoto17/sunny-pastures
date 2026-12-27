import { describe, expect, it } from "vitest";

import {
	callApi,
	callAuth,
	expectContractHeaders,
	loadFarm,
	plantWheat,
	refreshSession,
	signUpPlayer,
	type ApiResponse,
	type Player,
} from "../harness";

// T5, acting on or reading another player's farm (spec MUST-16; ADR-0007 section 3, "Routes"):
// the farm is the verified token's `sub`, and no farm id travels in the path, the query or the
// body. A request that names another farm is refused with 400, and reads or changes nothing.
// Player B's farm is one action in, so it has a state to leak or change; A names it by B's id.

// Builds A's request from B's farm id: a path, and a body for a POST (none for a GET).
type BuildAttack = (farmB: string) => { path: string; body?: unknown };

describe("T5: player A naming player B's farm", () => {
	it.each<[string, BuildAttack]>([
		["a farm read with ?farm=B", (farmB: string) => ({ path: `/api/farm?farm=${farmB}` })],
		[
			"an action with ?farm=B",
			(farmB: string) => ({ path: `/api/farm/actions?farm=${farmB}`, body: plantWheat }),
		],
		[
			"an action with a body farmId of B",
			(farmB: string) => ({ path: "/api/farm/actions", body: { ...plantWheat, farmId: farmB } }),
		],
		[
			"an action with a farmId of B inside the action",
			(farmB: string) => ({
				path: "/api/farm/actions",
				body: { ...plantWheat, action: { ...plantWheat.action, farmId: farmB } },
			}),
		],
	])("refuses %s with 400; B's farm reads byte-identical", async (_attack, buildRequest) => {
		const [playerA, playerB] = await Promise.all([signUpPlayer(), signUpPlayer()]);
		expect((await callApi("/api/farm/actions", { player: playerB, body: plantWheat })).status).toBe(
			200,
		);
		const [beforeA, beforeB] = await Promise.all([loadFarm(playerA), loadFarm(playerB)]);
		const { path, body } = buildRequest(readPlayerId(playerB));

		const response = await callApi(path, { player: playerA, body });

		expect(response.status).toBe(400);
		expect(response.body).toMatchObject({ error: "bad_request" });
		// Nothing of B's in the answer, and neither farm changed: B's isn't written, nor is A's.
		expect(response.text).not.toContain(readPlayerId(playerB));
		const [afterA, afterB] = await Promise.all([loadFarm(playerA), loadFarm(playerB)]);
		expect(afterB.text).toBe(beforeB.text);
		expect(afterA.text).toBe(beforeA.text);
	});
});

// The audit is the one route that names a farm, so only the admin may call it (MUST-16.5; ADR-0007
// section 4, "The admin role"; #877). The role is checked before the query is read, so a refused
// caller learns nothing about any farm, not even whether their query was a good one.
describe("T5: a caller without the admin role on the audit route", () => {
	it.each<[string, (own: string, other: string) => string]>([
		["their own farm", (own) => `?farm=${own}&t=0`],
		["another player's farm", (_own, other) => `?farm=${other}&t=0`],
		["no farm at all", () => ""],
	])("refuses a player who audits %s with 403", async (_what, buildQuery) => {
		const [player, other] = await Promise.all([signUpPlayer(), signUpPlayer()]);

		const response = await callApi(`/api/audit${buildQuery(player.id, other.id)}`, { player });

		expect(response.status).toBe(403);
		expectForbidden(response);
	});

	it("refuses a player who gave themselves the role through Auth's own API", async () => {
		const player = await signUpPlayer();
		// Auth keeps app_metadata, where the role lives, from every player, but lets them write their
		// own user_metadata, which then travels in their token too.
		const role = { role: "admin" };
		const refused = await callAuth("/user", {
			player,
			method: "PUT",
			body: { app_metadata: role },
		});
		expect(refused.status).toBe(403);
		const written = await callAuth("/user", { player, method: "PUT", body: { data: role } });
		expect(written.status).toBe(200);
		const forger = await refreshSession(player);

		const response = await callApi(`/api/audit?farm=${player.id}&t=0`, { player: forger });

		expect(response.status).toBe(403);
		expectForbidden(response);
	});

	it("refuses a caller with no session with 403", async () => {
		const player = await signUpPlayer();

		const response = await callApi(`/api/audit?farm=${player.id}&t=0`);

		expect(response.status).toBe(403);
		expectForbidden(response);
	});
});

// The whole answer, so nothing about a farm can travel beside the refusal.
function expectForbidden(response: ApiResponse): void {
	expect(response.body).toStrictEqual({
		error: "forbidden",
		message: "Only the admin can use this route.",
	});
	expectContractHeaders(response);
}

// The player's id, the `sub` of their access token: the id their farm has (ADR-0007 section 3).
// Read from the token's payload only, never printed.
function readPlayerId(player: Player): string {
	const [, payload = ""] = player.accessToken.split(".");
	const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as unknown;
	expect(claims).toMatchObject({ sub: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown });

	return (claims as { sub: string }).sub;
}
