import { describe, expect, it } from "vitest";

import { currentContent, type LevelRow } from "@sunny-pastures/sim";

import { readLevelUnlocks } from "../index";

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
		const { unlocks } = readLevelUnlocks(3) ?? { unlocks: [] };

		expect(unlocks).toContainEqual({ kind: "tier", facility: "feedMill", tier: 2 });
		expect(unlocks).toContainEqual({ kind: "storageUpgrade", store: "silo", step: 1 });
		expect(unlocks).toContainEqual(
			expect.objectContaining({ kind: "penUpgrade", upgrade: "trough", step: 1 }),
		);
	});

	it("is null past the top Level", () => {
		expect(readLevelUnlocks(currentContent.levels.length + 1)).toBeNull();
	});
});
