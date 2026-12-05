import { describe, expect, it } from "vitest";

import { v2Content } from "../../content/index.js";
import { createSim } from "../../index.js";
import type { FarmState } from "../../index.js";
import { expectAccepted } from "./expectAccepted.js";
import { farmAt, xpOfLevel } from "./farmAt.js";
import { ownedFacility } from "./ownedFacility.js";

// Rules version 2's corn and cow feed (#857). Its Level thresholds, plots, facilities and pens are
// version 1's, so `farmAt` builds a version 2 farm too; farm-1's first yield draw has no bonus.
// Corn: seed price 4, 300 s to grow, yields 2 for 2 XP, unlocked at Level 3. Cow feed: 2 corn make
// 2 at feed mill tier 2, in 120 s at tier 1's rate, so 96 s.
const sim = createSim(v2Content);
const { corn } = v2Content.crops;
const growMs = corn.growSeconds * 1000;
const plantCorn = { type: "plant", plot: 0, crop: "corn" } as const;
const feedMill = 0;
const startCowFeed = { type: "startJob", facility: feedMill, recipe: "cowFeed" } as const;
const cowFeedMs = 96_000;

/** A Level 3 farm with corn in the silo and the feed mill at `tier`. */
const farmWithMill = (tier: number): FarmState => ({
	...farmAt(3, 0),
	silo: { corn: 3 },
	facilities: [ownedFacility([], { tier }), null],
});

describe("growing corn", () => {
	it("is refused below Level 3, where content unlocks it (MUST-01.1, 01.5)", () => {
		expect(sim.apply(farmAt(2, 50), plantCorn, 0)).toEqual({
			ok: false,
			reason: "The crop corn isn't unlocked: it unlocks at Level 3, and you're at Level 2.",
		});
	});

	it("costs its seed price to plant at Level 3 (MUST-01.1)", () => {
		const farm = expectAccepted(sim.apply(farmAt(3, 50), plantCorn, 1_000));

		expect(farm.coins).toBe(50 - corn.seedPrice);
		expect(farm.plots[0]).toEqual({ status: "growing", crop: "corn", readyAt: 1_000 + growMs });
	});

	it("is ready to harvest after its grow time, not a ms before (MUST-01.2)", () => {
		const planted = expectAccepted(sim.apply(farmAt(3, 50), plantCorn, 0));

		expect(sim.apply(planted, { type: "harvest", plot: 0 }, growMs - 1)).toEqual({
			ok: false,
			reason: "Plot 1 isn't ready to harvest.",
		});
		const farm = expectAccepted(sim.apply(planted, { type: "harvest", plot: 0 }, growMs));
		expect(farm.silo).toEqual({ corn: corn.baseYield });
		expect(farm.xp).toBe(xpOfLevel(3) + corn.xp);
	});
});

describe("making cow feed", () => {
	it("is refused at feed mill tier 1 (MUST-03.1)", () => {
		expect(sim.apply(farmWithMill(1), startCowFeed, 0)).toEqual({
			ok: false,
			reason: "The feedMill makes cowFeed from tier 2, and it is at tier 1.",
		});
	});

	it("takes 2 corn at tier 2 and puts 2 cow feed in the barn when collected (MUST-03.1, 03.4)", () => {
		const started = expectAccepted(sim.apply(farmWithMill(2), startCowFeed, 0));
		const collect = { type: "collect", facility: feedMill } as const;
		expect(sim.apply(started, collect, cowFeedMs - 1)).toEqual({
			ok: false,
			reason: "The feedMill has no finished job to collect.",
		});
		const farm = expectAccepted(sim.apply(started, collect, cowFeedMs));

		expect(started.silo).toEqual({ corn: 1 });
		expect(farm.barn).toEqual({ cowFeed: 2 });
		expect(farm.xp).toBe(xpOfLevel(3) + 2);
	});
});
