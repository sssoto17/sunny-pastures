import { describe, expect, it } from "vitest";

import {
	callApi,
	loadFarm,
	plantWheat,
	signUpAdmin,
	signUpPlayer,
	type ApiRequest,
} from "../harness";
import { linkPlayer } from "../harness/linkedPlayer";

// T12, finding out which accounts exist (spec MUST-16; ADR-0007 section 4, "Account linking";
// #1250): no game route takes an email, and no answer or error body contains one.

describe("T12: finding out which accounts exist", () => {
	it.each<[string, string, ApiRequest & { readonly body: object }]>([
		["an action", "/api/farm/actions", { body: plantWheat }],
		["a display name", "/api/player", { method: "PUT", body: { name: "Clover" } }],
	])(
		"refuses %s sent with an email, alike for a real account and none",
		async (_what, path, good) => {
			const [asker, owner] = await Promise.all([signUpPlayer(), signUpPlayer().then(linkPlayer)]);
			const before = await loadFarm(asker);
			const ask = (email: string) =>
				callApi(path, { ...good, player: asker, body: { ...good.body, email } });

			const real = await ask(owner.email);
			const none = await ask(`${crypto.randomUUID()}@example.com`);

			expect(real.status).toBe(400);
			expect(real.body).toMatchObject({ error: "bad_request" });
			expect(none.status).toBe(400);
			expect(none.text).toBe(real.text);
			expect((await loadFarm(asker)).text).toBe(before.text);
		},
	);

	it("answers a linked player with no email on any game route, errors included", async () => {
		const [player, admin] = await Promise.all([signUpPlayer().then(linkPlayer), signUpAdmin()]);
		const actions = "/api/farm/actions";
		const harvest = { action: { type: "harvest", plot: 5 }, expectedSeq: 1 };
		const requests: [status: number, path: string, request: ApiRequest][] = [
			[200, "/api/health", {}],
			[200, "/api/farm", { player }],
			[200, actions, { player, body: plantWheat }],
			[200, "/api/player", { player, method: "PUT", body: { name: "Clover" } }],
			[200, `/api/audit?farm=${player.id}&t=0`, { player: admin }],
			[400, `/api/farm?email=${player.email}`, { player }],
			[400, actions, { player, body: { ...plantWheat, email: player.email } }],
			[400, "/api/player", { player, method: "PUT", body: { name: "", email: player.email } }],
			[401, `/api/farm?email=${player.email}`, {}],
			[403, `/api/audit?farm=${player.email}&t=0`, { player }],
			[400, `/api/audit?farm=${player.email}&t=0`, { player: admin }],
			[413, actions, { player, body: player.email.repeat(200) }],
			[415, actions, { player, headers: { "Content-Type": "text/plain" }, body: player.email }],
			[422, actions, { player, body: harvest }],
		];

		for (const [status, path, request] of requests) {
			const response = await callApi(path, request);

			const route = path.replace(/\?.*/, "");
			expect(response.status, route).toBe(status);
			expect(response.text.includes("@"), `an @ in ${route}'s ${String(status)}`).toBe(false);
		}
	});
});
