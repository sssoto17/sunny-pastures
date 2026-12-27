import { describe, expect, it, vi } from "vitest";

import type { Api } from "@/server/api";

import { PUT, runtime } from "../route";

const api = vi.hoisted(() => ({ putPlayer: vi.fn<Api["putPlayer"]>() }));

// A Humble Object (#329, decisions 1 and 5): the route hands its request to `getApi()` and returns
// what comes back. The handler itself is tested in server/api.
vi.mock("@/server/api", () => ({ getApi: () => api }));

describe("PUT /api/player's route file", () => {
	it("runs on Node, for postgres.js's TCP connection (ADR-0007, section 2, Q6)", () => {
		expect(runtime).toBe("nodejs");
	});

	it("hands the request to putPlayer and returns its response unchanged", async () => {
		const request = new Request("http://app.test/api/player", { method: "PUT" });
		const response = new Response("player");
		api.putPlayer.mockResolvedValue(response);

		expect(await PUT(request)).toBe(response);
		expect(api.putPlayer).toHaveBeenCalledExactlyOnceWith(request);
	});
});
