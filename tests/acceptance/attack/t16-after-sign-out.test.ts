import { describe, expect, it } from "vitest";

import { callApi, callAuth, loadFarm, plantWheat, refreshSession, signUpPlayer } from "../harness";
import { linkPlayer, signInElsewhere, signOut } from "../harness/linkedPlayer";

// T16, using a session after sign-out (spec MUST-16; ADR-0007 section 4, "Account linking"; #1250):
// the refresh token is refused at once. The access token lives on for up to an hour, an accepted
// trade-off (ADR-0007 section 4, Q2), and reaches only its own farm. Signing out ends this browser's
// session only.

describe("T16: a session used after its browser signed out", () => {
	it("can't be refreshed", async () => {
		const player = await linkPlayer(await signUpPlayer());
		await signOut(player);

		const response = await callAuth("/token?grant_type=refresh_token", {
			body: { refresh_token: player.refreshToken },
		});

		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(response.status).toBeLessThan(500);
		expect(readKeys(response.body)).not.toContain("access_token");
	});

	it("reaches only its own farm with the access token it still holds", async () => {
		const [player, other] = await Promise.all([signUpLinked(), signUpLinked()]);
		await callApi("/api/farm/actions", { player: other, body: plantWheat });
		const [own, otherBefore] = await Promise.all([loadFarm(player), loadFarm(other)]);
		await signOut(player);

		expect((await loadFarm(player)).text).toBe(own.text);

		const read = await callApi(`/api/farm?farm=${other.id}`, { player });
		const write = await callApi("/api/farm/actions", {
			player,
			body: { ...plantWheat, farmId: other.id },
		});
		const audit = await callApi(`/api/audit?farm=${other.id}&t=0`, { player });
		expect([read.status, write.status, audit.status]).toStrictEqual([400, 400, 403]);
		expect((await loadFarm(other)).text).toBe(otherBefore.text);
	});

	it("leaves the player's other browser signed in", async () => {
		const player = await signUpLinked();
		const elsewhere = await signInElsewhere(player);
		await signOut(player);

		const refreshed = await refreshSession(elsewhere);

		expect(refreshed.id).toBe(player.id);
		expect((await loadFarm(refreshed)).status).toBe(200);
	});
});

async function signUpLinked() {
	return await linkPlayer(await signUpPlayer());
}

// The names of an answer's fields, so a failed check can't print a token.
function readKeys(body: unknown): string[] {
	return typeof body === "object" && body !== null ? Object.keys(body) : [];
}
