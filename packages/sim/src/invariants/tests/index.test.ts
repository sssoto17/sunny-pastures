// Each invariant the audit checks (MUST-16.2) finds the fault it is for, and a farm the rules
// reached has none, upgrades included. The bounds from before #878 are tested where they were
// written, in versions/tests/check.test.ts: moving them would read as removed assertions.
import { describe, expect, it } from "vitest";

import { v3Content } from "../../content/index.js";
import { createSim, sliceContent } from "../../index.js";
import { listInvariantFaults } from "../index.js";

const newFarm = createSim(sliceContent).newFarm("farm-1");

describe("listInvariantFaults, a store with upgrades (#866)", () => {
	const farm = createSim(v3Content).newFarm("farm-1");
	const steps = v3Content.barn.upgrades.map(({ capacity }) => capacity);

	it.each(steps)("accepts a barn upgraded to %i and full", (capacity) => {
		const full = { ...farm, barnCapacity: capacity, barn: { egg: capacity } };

		expect(listInvariantFaults(full, v3Content)).toEqual([]);
	});

	it("finds a barn over the capacity it has bought", () => {
		const [first = 0] = steps;
		const over = { ...farm, barnCapacity: first, barn: { egg: first + 1 } };

		expect(listInvariantFaults(over, v3Content)).toEqual(["the barn holds more than its capacity"]);
	});

	it("finds a capacity no upgrade gives, such as one edited into a snapshot", () => {
		expect(listInvariantFaults({ ...farm, siloCapacity: 1_000_000 }, v3Content)).toEqual([
			"the silo has a capacity no upgrade gives",
		]);
	});
});

describe("listInvariantFaults, a farm's lists", () => {
	it("finds a facility or pen entry missing", () => {
		expect(listInvariantFaults({ ...newFarm, facilities: [], pens: [] }, sliceContent)).toEqual([
			"not one facility entry per content facility",
			"not one pen entry per content pen",
		]);
	});
});
