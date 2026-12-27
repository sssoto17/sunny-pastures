import { describe, expect, it } from "vitest";

import { createSim, currentContent, sliceContent } from "../../index.js";
import type { Content, FarmState } from "../../index.js";
import { expectAccepted } from "./expectAccepted.js";

const sim = createSim(sliceContent);
const { wheat } = sliceContent.crops;

describe("planting", () => {
	it("costs the seed price and grows until exactly its grow time after planting (MUST-01.1, 01.2)", () => {
		const farm = expectAccepted(
			sim.apply(sim.newFarm("farm-1"), { type: "plant", plot: 2, crop: "wheat" }, 5_000),
		);

		expect(farm.time).toBe(5_000);
		expect(farm.coins).toBe(48);
		expect(farm.plots[2]).toEqual({ status: "growing", crop: "wheat", readyAt: 125_000 });
	});

	it("grows wheat quickly at Level 1 only, from the content's first-level time (#1439)", () => {
		const quick = createSim({
			...sliceContent,
			crops: { wheat: { ...wheat, firstLevelGrowSeconds: 12 } },
		});
		const readyAtXp = (xp: number) => {
			const farm = { ...quick.newFarm("farm-1"), xp };
			return expectAccepted(quick.apply(farm, { type: "plant", plot: 2, crop: "wheat" }, 5_000))
				.plots[2];
		};

		expect(readyAtXp(0)).toMatchObject({ readyAt: 17_000 });
		expect(readyAtXp(9)).toMatchObject({ readyAt: 17_000 });
		expect(readyAtXp(10)).toMatchObject({ readyAt: 125_000 });
	});

	describe("a crop that ripens together at Level 1 (#1514)", () => {
		const together = createSim(currentContent);
		const grow = (crop: string, readyAt: number) => ({ status: "growing", crop, readyAt }) as const;
		const empty = { status: "empty" } as const;
		const plantAt = (farm: FarmState, plot: number, at: number) =>
			expectAccepted(together.apply(farm, { type: "plant", plot, crop: "wheat" }, at));

		it("has the whole field ripe at one moment, a grow time after the last planting", () => {
			const farm = [0, 1, 2, 3, 4, 5].reduce(
				(planted, plot) => plantAt(planted, plot, 1_000 + plot * 2_000),
				together.newFarm("farm-1"),
			);

			const statusesAt = (to: number) =>
				new Set(together.advance(farm, to).plots.map(({ status }) => status));
			expect(statusesAt(22_999)).toEqual(new Set(["growing"]));
			expect(statusesAt(23_000)).toEqual(new Set(["ready"]));
		});

		it("leaves a ripe plot ripe, and another crop at its own time", () => {
			const plots = [{ status: "ready", crop: "wheat" } as const, grow("corn", 90_000), empty];
			const farm = plantAt({ ...together.newFarm("farm-1"), plots }, 2, 5_000);

			expect(farm.plots).toEqual([plots[0], plots[1], grow("wheat", 17_000)]);
		});

		it("keeps every plot's own time from Level 2", () => {
			const plots = [grow("wheat", 90_000), empty];
			const farm = plantAt({ ...together.newFarm("farm-1"), xp: 10, plots }, 1, 5_000);

			expect(farm.plots).toEqual([plots[0], grow("wheat", 125_000)]);
		});
	});

	it.each([
		["the plot isn't empty", { plot: 0, crop: "wheat" }, "Plot 1 isn't empty."],
		["the plot doesn't exist", { plot: 6, crop: "wheat" }, "There is no plot 7."],
		["the plot isn't a whole number", { plot: 0.5, crop: "wheat" }, "There is no plot 1.5."],
		["the crop isn't in the content", { plot: 1, crop: "toString" }, "There is no crop toString."],
	])("is refused if %s", (_name, target, reason) => {
		const farm = expectAccepted(
			sim.apply(sim.newFarm("farm-1"), { type: "plant", plot: 0, crop: "wheat" }, 0),
		);

		expect(sim.apply(farm, { type: "plant", ...target }, 0)).toEqual({ ok: false, reason });
	});

	it("spends the last coins when the farm has exactly the seed price (MUST-01.1)", () => {
		const exact = { ...sim.newFarm("farm-1"), coins: wheat.seedPrice };
		const farm = expectAccepted(sim.apply(exact, { type: "plant", plot: 0, crop: "wheat" }, 0));

		expect(farm.coins).toBe(0);
		expect(farm.plots[0]?.status).toBe("growing");
	});

	it("is refused if the farm has too few coins (MUST-01.1)", () => {
		const poor = { ...sim.newFarm("farm-1"), coins: wheat.seedPrice - 1 };

		expect(sim.apply(poor, { type: "plant", plot: 0, crop: "wheat" }, 0)).toEqual({
			ok: false,
			reason: "Planting wheat costs 2 coins, and the farm has 1.",
		});
	});

	it("is refused at a time before the farm's (D7, MUST-14.7)", () => {
		const farm = expectAccepted(
			sim.apply(sim.newFarm("farm-1"), { type: "plant", plot: 0, crop: "wheat" }, 1_000),
		);

		expect(sim.apply(farm, { type: "plant", plot: 1, crop: "wheat" }, 999)).toEqual({
			ok: false,
			reason: "The action is at 999 ms, before the farm's time of 1000 ms.",
		});
	});

	it("throws a RangeError if the crop would be ready past the largest safe time (D7, D16)", () => {
		const late = { ...sim.newFarm("farm-1"), time: Number.MAX_SAFE_INTEGER - 1 };

		expect(() => sim.apply(late, { type: "plant", plot: 0, crop: "wheat" }, late.time)).toThrow(
			RangeError,
		);
	});

	it.each([0.5, NaN, 2 ** 53, -Infinity])(
		"throws on a time that isn't a safe integer: %s (D7)",
		(at) => {
			expect(() =>
				sim.apply(sim.newFarm("farm-1"), { type: "plant", plot: 0, crop: "wheat" }, at),
			).toThrow(RangeError);
		},
	);

	describe("a crop that isn't unlocked (MUST-01.1)", () => {
		// Test content: the slice has only wheat, at Level 1. Corn unlocks at Level 2; rye at none.
		const [level1, level2, ...rest] = sliceContent.levels;
		const content: Content = {
			...sliceContent,
			crops: { ...sliceContent.crops, corn: wheat, rye: wheat },
			levels: [level1, { ...level2, crops: ["corn"] }, ...rest],
		};
		const cornSim = createSim(content);
		const plantCorn = { type: "plant", plot: 0, crop: "corn" } as const;

		it("is refused below the Level that unlocks it", () => {
			const farm = { ...cornSim.newFarm("farm-1"), xp: level2.xp - 1 };

			expect(cornSim.apply(farm, plantCorn, 0)).toEqual({
				ok: false,
				reason: "The crop corn isn't unlocked: it unlocks at Level 2, and you're at Level 1.",
			});
		});

		it("is planted from the Level that unlocks it", () => {
			const farm = { ...cornSim.newFarm("farm-1"), xp: level2.xp };

			expect(expectAccepted(cornSim.apply(farm, plantCorn, 0)).plots[0]?.status).toBe("growing");
		});

		it("is refused if no Level unlocks it", () => {
			const farm = { ...cornSim.newFarm("farm-1"), xp: 1_000_000 };

			expect(cornSim.apply(farm, { ...plantCorn, crop: "rye" }, 0)).toEqual({
				ok: false,
				reason: "The crop rye isn't unlocked at any Level.",
			});
		});
	});
});
