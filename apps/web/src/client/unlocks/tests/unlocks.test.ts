import { describe, expect, it } from "vitest";

import { createSim, currentContent, type FarmState, type LevelRow } from "@sunny-pastures/sim";

import { listHighlights, listOwnedSteps, readLevelUnlocks, type Unlock } from "../index";

describe("readLevelUnlocks", () => {
	it("lists one unlock per entry of each list the row holds, and its coins (#1425)", () => {
		currentContent.levels.forEach((row: LevelRow, i) => {
			const reached = readLevelUnlocks(i + 1);
			const lists = [
				row.crops,
				row.facilities,
				row.pens,
				row.tiers,
				row.addOns,
				row.penUpgrades ?? [],
				row.storageUpgrades ?? [],
			];
			const counts = [row.plots, row.orderSlots, row.orderGoods.length].filter((n) => n > 0);

			expect(reached).toMatchObject({ level: i + 1, coins: row.coins });
			expect(reached?.unlocks).toHaveLength(lists.flat().length + counts.length);
		});
	});

	it("keeps what each upgrade is of, and which step", () => {
		const { unlocks: at8 } = readLevelUnlocks(8) ?? { unlocks: [] };
		const { unlocks: at9 } = readLevelUnlocks(9) ?? { unlocks: [] };

		expect(at8).toContainEqual({ kind: "tier", facility: "bakery", tier: 2 });
		expect(at8).toContainEqual({ kind: "storageUpgrade", store: "silo", step: 1 });
		expect(at9).toContainEqual({ kind: "penUpgrade", pen: "cowPen", upgrade: "trough", step: 1 });
	});

	it("is null past the top Level", () => {
		expect(readLevelUnlocks(currentContent.levels.length + 1)).toBeNull();
	});
});

describe("listOwnedSteps (#1566)", () => {
	const newFarm = createSim(currentContent).newFarm("farm-test");
	const idle = { status: "idle" } as const;
	const withPens = (chickens: number, cows: number): FarmState => ({
		...newFarm,
		pens: [chickens, cows].map((count) => ({
			trough: 0,
			animals: Array.from({ length: count }, () => idle),
			products: 0,
		})),
	});

	it("is empty for no farm, a new one, and pens as they are bought", () => {
		expect(listOwnedSteps(null)).toEqual([]);
		expect(listOwnedSteps(newFarm)).toEqual([]);
		expect(listOwnedSteps(withPens(3, 1))).toEqual([]);
	});

	it("names each animal, trough and storage step the farm has, up to a full pen", () => {
		expect(listOwnedSteps(withPens(3, 2))).toEqual(["cowPen animals 1"]);
		expect(listOwnedSteps(withPens(3, 3))).toEqual(["cowPen animals 1", "cowPen animals 2"]);
		const upgraded = { trough: 0, troughCapacity: 5, animals: [idle, idle, idle], products: 0 };
		expect(listOwnedSteps({ ...newFarm, pens: [upgraded, null], barnCapacity: 75 })).toEqual([
			"chickenPen trough 1",
			"barn 1",
		]);
	});

	it("takes those steps, and nothing else, out of a Level's unlocks", () => {
		const read = (level: number, owned?: readonly string[]) =>
			readLevelUnlocks(level, owned)?.unlocks ?? [];
		const cow = { kind: "penUpgrade", pen: "cowPen", upgrade: "animals", step: 1 };
		const barn = { kind: "storageUpgrade", store: "barn", step: 1 };

		expect(read(10)).toContainEqual(cow);
		expect(read(10, ["cowPen animals 1"])).toEqual(
			read(10).filter((unlock) => unlock.kind !== "penUpgrade" || unlock.pen !== "cowPen"),
		);
		expect(read(5)).toContainEqual(barn);
		expect(read(5, ["barn 1"])).not.toContainEqual(barn);
	});
});

describe("listHighlights (#1533)", () => {
	const mill: Unlock = { kind: "tier", facility: "feedMill", tier: 3 };
	const dairy = (tier: number): Unlock => ({ kind: "tier", facility: "dairy", tier });
	const loop: Unlock = { kind: "addOn", id: "loop" };
	const cow: Unlock = { kind: "penUpgrade", pen: "cowPen", upgrade: "animals", step: 1 };
	const trough: Unlock = { kind: "penUpgrade", pen: "cowPen", upgrade: "trough", step: 1 };
	const listUnlocks = (unlocks: readonly Unlock[]) =>
		listHighlights(unlocks).map(({ unlock }) => unlock);

	it("gives every Level from 2 up something to stand for it", () => {
		for (const level of currentContent.levels.keys()) {
			expect(listHighlights(readLevelUnlocks(level + 1)?.unlocks ?? [])).not.toEqual([]);
		}
	});

	it("takes buildings, animals and crops first, then add-ons and new recipes, then an added animal", () => {
		const corn: Unlock = { kind: "crop", id: "corn" };
		const pen: Unlock = { kind: "pen", id: "cowPen" };

		expect(listUnlocks([corn, loop, cow, pen])).toEqual([pen, corn]);
		expect(listUnlocks([dairy(2), loop, cow])).toEqual([loop, dairy(2)]);
		expect(listUnlocks([trough, cow, mill])).toEqual([cow]);
		expect(listUnlocks([trough, mill])).toEqual([]);
	});

	it("shows a tier by its recipe, the highest tier's when a Level brings two", () => {
		const highlights = listHighlights([dairy(2), dairy(3)]);

		expect(highlights.map(({ recipe }) => recipe?.output.good)).toEqual(["cheese"]);
	});
});
