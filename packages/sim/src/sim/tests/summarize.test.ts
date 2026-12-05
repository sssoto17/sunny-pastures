// The away summary's sim part (MUST-07.3, #863): what advancing a farm did, read from the same
// loop and order as `advance` (MUST-10.6), with properties over generated farms (MUST-14.1, 14.3).
import fc from "fast-check";
import { describe, expect, inject, it, vi } from "vitest";

import { createSim, sliceContent, stateHash } from "../../index.js";
import type { AwaySummary, FarmState } from "../../index.js";
import { delay, farmId, play, timedActions } from "../../state/tests/farms.js";
import { requireProvided } from "../../state/tests/provided.js";
import { farmAt } from "./farmAt.js";
import { ownedFacility } from "./ownedFacility.js";
import { richContent } from "./richContent.js";
import { bakery, feedMill } from "./sliceJobs.js";

const params = requireProvided("fastCheck", inject("fastCheck"));
vi.setConfig({ testTimeout: inject("propertyTimeout") });

const sim = createSim(sliceContent);
const running = (recipe: string, readyAt: number) =>
	({ status: "running", recipe, readyAt }) as const;

/**
 * A Level 5 farm at time 0 with its board filled: wheat ripening at 100 s, bread baking until 30 s,
 * a chicken laying at 45 s, an order slot refilling at 90 s, and a feed mill with a Loop and a
 * Collector, its two slots taken by feed jobs ending at 60 s, with wheat for one more.
 */
function makeAwayFarm(): FarmState {
	const base = sim.advance(farmAt(5, 0), 0);
	const both = { lastRecipe: "chickenFeed", addOns: { loop: true, collector: true } };
	return {
		...base,
		silo: { wheat: 2 },
		plots: base.plots.map((plot, index) =>
			index === 0 ? { status: "growing", crop: "wheat", readyAt: 100_000 } : plot,
		),
		facilities: [
			ownedFacility([running("chickenFeed", 60_000), running("chickenFeed", 60_000)], both),
			ownedFacility([running("bread", 30_000)]),
		],
		pens: [{ trough: 0, animals: [{ status: "producing", readyAt: 45_000 }], products: 0 }],
		board: base.board.map((slot, index) =>
			index === 0 ? { status: "empty", refillAt: 90_000 } : slot,
		),
	};
}

describe("summarize", () => {
	it("reports ripened crops, finished jobs, animal products, Loop restarts, Collector moves and order refills, in time order", () => {
		const { state, summary } = sim.summarize(makeAwayFarm(), 130_000);
		const refilled = state.board[0];
		if (refilled?.status !== "open") throw new Error("Slot 1 should have refilled.");

		expect(summary.timeline).toEqual([
			{ at: 30_000, kind: "finishJob", facility: bakery, good: "bread", amount: 1 },
			{ at: 45_000, kind: "produce", pen: 0, good: "egg", amount: 1 },
			{ at: 60_000, kind: "finishJob", facility: feedMill, good: "chickenFeed", amount: 4 },
			{ at: 60_000, kind: "moveGoods", facility: feedMill, good: "chickenFeed", amount: 4 },
			{ at: 60_000, kind: "restartRecipe", facility: feedMill, recipe: "chickenFeed" },
			{ at: 90_000, kind: "refillSlot", slot: 0, order: refilled.order },
			{ at: 100_000, kind: "ripen", plot: 0, crop: "wheat" },
			{ at: 120_000, kind: "finishJob", facility: feedMill, good: "chickenFeed", amount: 2 },
			{ at: 120_000, kind: "moveGoods", facility: feedMill, good: "chickenFeed", amount: 2 },
		]);
		expect(summary.produced).toEqual({ bread: 1, egg: 1, chickenFeed: 6 });
	});

	it("reports nothing for a time before the farm's, and returns the farm itself (D7)", () => {
		const farm = { ...makeAwayFarm(), time: 5_000 };

		expect(sim.summarize(farm, 4_000)).toEqual({
			state: farm,
			summary: { produced: {}, timeline: [] },
		});
	});
});

/** Two summaries one after the other, as one: counts added, timelines in turn. */
function join(first: AwaySummary, second: AwaySummary): AwaySummary {
	const produced = { ...first.produced };
	for (const [good, amount] of Object.entries(second.produced)) {
		produced[good] = (produced[good] ?? 0) + amount;
	}
	return { produced, timeline: [...first.timeline, ...second.timeline] };
}

describe.each([
	["the slice", sliceContent],
	["rich test content", richContent],
])("summarize over %s", (_name, content) => {
	const contentSim = createSim(content);

	it("MUST-14.1: the summary to t2 equals the summaries to t1 and then t2, joined", () => {
		fc.assert(
			fc.property(farmId, timedActions, delay, delay, (id, played, first, second) => {
				const { final } = play(contentSim, id, played);
				const t1 = final.time + Math.abs(first);
				const t2 = t1 + Math.abs(second);
				const half = contentSim.summarize(final, t1);

				expect(contentSim.summarize(final, t2).summary).toEqual(
					join(half.summary, contentSim.summarize(half.state, t2).summary),
				);
			}),
			params,
		);
	});

	it("MUST-14.3: it is deterministic, and leaves advance's farm and its input unchanged", () => {
		fc.assert(
			fc.property(farmId, timedActions, delay, (id, played, wait) => {
				const { final } = play(contentSim, id, played);
				const to = final.time + Math.abs(wait);
				const copy = JSON.parse(JSON.stringify(final)) as FarmState;
				const { state, summary } = contentSim.summarize(final, to);

				expect(final).toEqual(copy);
				expect(stateHash(state)).toBe(stateHash(contentSim.advance(final, to)));
				expect(createSim(content).summarize(copy, to).summary).toEqual(summary);
			}),
			params,
		);
	});
});
