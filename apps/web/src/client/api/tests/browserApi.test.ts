import { afterEach, describe, expect, it, vi } from "vitest";

import { createBrowserApi } from "../index";

const session = {
	getAccessToken: () => Promise.resolve("browser-token"),
	refreshAccessToken: () => Promise.resolve("browser-token"),
};
vi.mock("../../session", () => ({ getBrowserSession: () => session }));

const farm = { seq: 0, at: 0, state: {}, rulesVersion: 1 };

describe("the browser calls", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("loads the farm through the global fetch with the session's token", async () => {
		const fetchFake = vi.fn(() => Promise.resolve(Response.json({ farm })));
		vi.stubGlobal("fetch", fetchFake);
		expect(await createBrowserApi().loadFarm()).toEqual({ ok: true, farm, name: null });
		expect(fetchFake).toHaveBeenCalledWith("/api/farm", expect.objectContaining({ method: "GET" }));
	});

	it("sends an action through the global fetch", async () => {
		const answer = { seq: 1, hash: "h", rebased: false, retries: 0 };
		vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ answer, farm })));
		const request = {
			action: { type: "harvest", plot: 0 },
			expectedSeq: 0,
			idempotencyKey: "k",
			report: null,
		} as const;
		expect(await createBrowserApi().sendAction(request)).toEqual({ ok: true, answer, farm });
	});
});
