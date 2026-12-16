import { describe, expect, it } from "vitest";

import type { Job, OwnedFacility } from "@sunny-pastures/sim";

import { findHead } from "../view";

const start = 1_000_000;
const bakery = 1;
/** Bread at tier 1: 300 s. */
const breadMs = 300_000;
const running = (recipe: string, readyAt: number): Job => ({ status: "running", recipe, readyAt });
const done = (recipe: string): Job => ({ status: "done", recipe });
const noAddOns = { loop: false, collector: false } as const;

function owned(jobs: readonly Job[], more: Partial<OwnedFacility> = {}): OwnedFacility {
	return { tier: 1, jobs, lastRecipe: null, addOns: noAddOns, ...more };
}

describe("findHead", () => {
	it("says what the running job makes, its time left and how far it is", () => {
		const bake = owned([running("bread", start + breadMs / 4), running("bread", start + breadMs)]);

		expect(findHead(bake, bakery, start)).toEqual({
			good: "bread",
			line: "Making bread · 1 min 15 s",
			progress: 0.75,
		});
	});

	it("says goods are ready when only done jobs wait, and idle with none", () => {
		expect(findHead(owned([done("bread")]), bakery, start).line).toBe("Goods ready to collect");
		expect(findHead(owned([]), bakery, start)).toEqual({ good: null, line: "Idle", progress: 0 });
	});
});
