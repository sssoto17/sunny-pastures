import { describe, expect, it } from "vitest";

import {
	callApi,
	expectContractHeaders,
	loadFarm,
	signUpPlayer,
	type ApiResponse,
	type Player,
} from "../harness";

// T7, action spam (spec MUST-16; ADR-0007 section 6, "Attack tests"; #871): the 11th action on one
// farm within a second gets 429 `rate_limited`, and nothing is committed. The limit is 10 actions
// per farm per second (#340), counted from the farm's log, so the 10 before it must be accepted.
//
// A new farm accepts only 9 actions at one moment (6 plants and 3 discards), so the burst is 5
// harvests and 5 replants of ripe wheat, with a 6th harvest as the 11th action: one the rules
// would accept, so its 429 can only be the limit. The API has no clock header and no test-only
// clock route (either would be a T1 hole), so the wheat ripens in real time, as in T4: the wait is
// read from the last plant's own answer (`readyAt - at`, both server times), plus a margin.

// The limit and wheat's grow time, written out (#340; M3's content); readGrowMs checks the latter.
const limit = 10;
const wheatGrowMs = 120_000;
const ripeningMarginMs = 3_000;
const plots = [0, 1, 2, 3, 4, 5];

describe("T7: action spam on one farm", () => {
	it(
		"refuses the 11th action within a second with 429, and the farm's seq and state are unchanged",
		async () => {
			const player = await signUpPlayer();
			let seq = 0;
			let ripeningMs = 0;
			for (const plot of plots) {
				const planted = await act(player, { type: "plant", plot, crop: "wheat" }, seq++);
				ripeningMs = readGrowMs(planted.body, plot);
			}
			await new Promise((resolve) => setTimeout(resolve, ripeningMs + ripeningMarginMs));

			// 10 accepted actions, back to back: harvest and replant plots 0 to 4.
			const burst = plots.slice(0, limit / 2).flatMap((plot) => [
				{ type: "harvest", plot },
				{ type: "plant", plot, crop: "wheat" },
			]);
			const answered: ApiResponse[] = [];
			for (const action of burst) answered.push(await act(player, action, seq++));
			const tenth = answered.at(-1);
			const key = { "Idempotency-Key": crypto.randomUUID() };
			const eleventh = { action: { type: "harvest", plot: 5 }, expectedSeq: seq };

			const refused = await callApi("/api/farm/actions", { player, headers: key, body: eleventh });

			expect(refused.status).toBe(429);
			expect(refused.body).toStrictEqual({
				error: "rate_limited",
				message: "Too many requests. Wait a moment, then try again.",
			});
			expect(refused.headers.get("Retry-After")).toBe("1");
			expectContractHeaders(refused, ["load", "sim", "commit"]);
			// The 10 really were within one second of server time, so the limit, not luck, refused it.
			expect(readAt(tenth?.body) - readAt(answered[0]?.body)).toBeLessThan(1_000);

			// Nothing committed: the farm reads as the 10th action left it, at seq 16.
			const loaded = await loadFarm(player);
			expect(loaded.body).toStrictEqual({ farm: readFarm(tenth?.body) });
			expect(loaded.body).toMatchObject({ farm: { seq: plots.length + limit } });

			// A limit, not a ban: after Retry-After, the client's resend with the same key commits.
			await new Promise((resolve) => setTimeout(resolve, 1_000));
			const resent = await callApi("/api/farm/actions", { player, headers: key, body: eleventh });
			expect(resent.status).toBe(200);
			expect(resent.body).toMatchObject({
				answer: { seq: plots.length + limit + 1 },
				farm: { seq: plots.length + limit + 1 },
			});
		},
		// The grow time, the margin, the Retry-After wait and a few dozen round trips.
		wheatGrowMs + ripeningMarginMs + 30_000,
	);
});

/** Sends `action` at `expectedSeq` with a fresh key, checked 200. */
async function act(player: Player, action: object, expectedSeq: number): Promise<ApiResponse> {
	const response = await callApi("/api/farm/actions", { player, body: { action, expectedSeq } });
	expect(response.status, `${JSON.stringify(action)} at seq ${String(expectedSeq)}`).toBe(200);

	return response;
}

// How long the wheat just planted on `plot` takes to ripen, in ms: its `readyAt` less the farm's
// `at`, both the server's.
function readGrowMs(body: unknown, plot: number): number {
	expect(body).toHaveProperty(["farm", "state", "plots", plot, "readyAt"], expect.any(Number));
	const { farm } = body as { farm: { state: { plots: { readyAt: number }[] } } };

	const growMs = (farm.state.plots[plot]?.readyAt ?? 0) - readAt(body);
	// M3's wheat grows for 120 s; a different number means the content moved, not the attack.
	expect(growMs).toBe(wheatGrowMs);
	return growMs;
}

// The server time an answered action took effect at: its farm's `at`.
function readAt(body: unknown): number {
	expect(body).toHaveProperty(["farm", "at"], expect.any(Number));

	return (body as { farm: { at: number } }).farm.at;
}

function readFarm(body: unknown): unknown {
	expect(body).toHaveProperty("farm");

	return (body as { farm: unknown }).farm;
}
