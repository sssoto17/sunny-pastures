import { afterEach, describe, expect, it, vi } from "vitest";

import { stubRefusingStorage } from "@/client/mark/tests/storage";

import { markNudged, shouldNudge } from "../nudge";

// The nudge's mark when the browser blocks storage (#1318): it nudges again, and throws nothing.

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("shouldNudge", () => {
	it("still nudges, and marking throws nothing, when the browser blocks storage", () => {
		stubRefusingStorage();

		expect(() => {
			markNudged();
		}).not.toThrow();
		expect(shouldNudge(3, "anonymous")).toBe(true);
	});
});
