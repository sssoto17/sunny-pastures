import { describe, expect, it } from "vitest";

import { callApi, expectContractHeaders, loadFarm, signUpPlayer, type Player } from "./harness";

// PUT /api/player and the name on GET /api/farm (#872; MUST-08.1, MUST-09.1): a new player picks a
// display name, which isn't unique, and reads it back with the farm. A blank or oversized name is
// refused with 400 and writes nothing (T8).
function setName(player: Player, name: unknown) {
	return callApi("/api/player", { player, method: "PUT", body: { name } });
}

describe("PUT /api/player", () => {
	it("lets a new player, who has no name yet, set one and read it back with the farm", async () => {
		const player = await signUpPlayer();
		expect((await loadFarm(player)).body).toMatchObject({
			farm: { seq: 0 },
			player: { name: null },
		});

		const response = await setName(player, "  Clover   Hill ");

		expect(response.status).toBe(200);
		expect(response.body).toStrictEqual({ player: { name: "Clover Hill" } });
		expectContractHeaders(response);
		expect((await loadFarm(player)).body).toMatchObject({ player: { name: "Clover Hill" } });
	});

	it("lets the player change the name later", async () => {
		const player = await signUpPlayer();
		await setName(player, "Clover");

		expect((await setName(player, "Bramble")).status).toBe(200);

		expect((await loadFarm(player)).body).toMatchObject({ player: { name: "Bramble" } });
	});

	it("refuses a blank or oversized name with 400, and keeps the name the player had", async () => {
		const player = await signUpPlayer();
		await setName(player, "Clover");

		for (const name of ["", "    ", "x".repeat(25), 42]) {
			const response = await setName(player, name);
			expect(response.status).toBe(400);
			expect(response.body).toMatchObject({ error: "bad_request" });
			expectContractHeaders(response);
		}

		expect((await loadFarm(player)).body).toMatchObject({ player: { name: "Clover" } });
	});

	it("takes the same name from two players: names don't have to be unique", async () => {
		const [first, second] = await Promise.all([signUpPlayer(), signUpPlayer()]);

		const answers = await Promise.all([setName(first, "Sam"), setName(second, "Sam")]);

		expect(answers.map((answer) => answer.status)).toStrictEqual([200, 200]);
		expect((await loadFarm(first)).body).toMatchObject({ player: { name: "Sam" } });
		expect((await loadFarm(second)).body).toMatchObject({ player: { name: "Sam" } });
	});

	it("answers 401 to a request with no session, and sets nothing", async () => {
		const response = await callApi("/api/player", { method: "PUT", body: { name: "Sam" } });

		expect(response.status).toBe(401);
		expect(response.body).toMatchObject({ error: "unauthorized" });
	});
});
