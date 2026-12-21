import { describe, expect, it } from "vitest";

import type { OwnedPen } from "@sunny-pastures/sim";

import { clientSim as sim } from "@/client/sim";
import { createHeldStore } from "@/client/store/tests/held";

import { listPenAnimals, readHerdCap, selectHerdSizes, stackByFeet } from "../animals";
import { decorations } from "../decorations";
import { findFootprintBox, lots, tileSize } from "../lots";

function holding(count: number): OwnedPen {
	return {
		trough: 0,
		animals: Array.from({ length: count }, () => ({ status: "idle" })),
		products: 0,
	};
}

function findPenLot(sprite: "chickenPen" | "cowPen") {
	const lot = lots.find((each) => each.sprite === sprite);
	if (lot === undefined) throw new Error(`There is no ${sprite} lot.`);

	return lot;
}

describe("listPenAnimals", () => {
	it("shows the chickens the pen holds, then a rooster and two chicks, from the animals/ art", () => {
		const files = listPenAnimals("chickenPen", 3).map((each) => [each.idle, each.eat]);

		expect(files).toEqual([
			...Array.from({ length: 3 }, () => [
				"animals/chicken/chicken-idle-side.webp",
				"animals/chicken/chicken-eat.webp",
			]),
			["animals/chicken/rooster-idle-side.webp", "animals/chicken/rooster-eat.webp"],
			["animals/chicken/chick-idle-side.webp", "animals/chicken/chick-eat.webp"],
			["animals/chicken/chick-idle-side.webp", "animals/chicken/chick-eat.webp"],
		]);
	});

	it("shows as many cows as the cow pen holds, with no extras", () => {
		const cows = listPenAnimals("cowPen", 2);

		expect(cows.map((each) => each.idle)).toEqual(Array(2).fill("animals/cow/cow-idle-side.webp"));
		expect(cows.map((each) => each.eat)).toEqual(Array(2).fill("animals/cow/cow-eat.webp"));
	});

	it("stops at the pen's cap, and shows none while the pen holds none", () => {
		expect(readHerdCap("chickenPen")).toBe(5);
		expect(readHerdCap("cowPen")).toBe(3);
		expect(listPenAnimals("chickenPen", 99)).toHaveLength(5 + 3);
		expect(listPenAnimals("cowPen", 99)).toHaveLength(3);
		expect(listPenAnimals("chickenPen", 0)).toEqual([]);
		expect(listPenAnimals("cowPen", 0)).toEqual([]);
	});

	it("draws a cow far bigger than a chicken, a rooster bigger and a chick smaller", () => {
		const [chicken, , , , , rooster, chick] = listPenAnimals("chickenPen", 5);
		const [cow] = listPenAnimals("cowPen", 1);

		expect(cow?.side).toBeGreaterThan(2 * (chicken?.side ?? Infinity));
		expect(rooster?.side).toBeGreaterThan(chicken?.side ?? Infinity);
		expect(chick?.side).toBeLessThan(chicken?.side ?? 0);
	});

	it("stands every animal inside its pen's footprint, each at its own spot and loop offset", () => {
		for (const pen of ["chickenPen", "cowPen"] as const) {
			const box = findFootprintBox(findPenLot(pen));
			const herd = listPenAnimals(pen, 99);
			for (const { x, y } of herd) {
				// Inside the footprint's diamond: its centre's distances, as fractions, sum to under 1.
				const across = Math.abs(x - (box.x + box.width / 2)) / (box.width / 2);
				const down = Math.abs(y - (box.y + box.height / 2)) / (box.height / 2);
				expect(across + down).toBeLessThan(1);
			}
			expect(new Set(herd.map(({ x, y }) => `${String(x)},${String(y)}`)).size).toBe(herd.length);
			expect(new Set(herd.map(({ key }) => key)).size).toBe(herd.length);
		}
		const offsets = listPenAnimals("chickenPen", 3).map((each) => each.offset);
		expect(new Set(offsets).size).toBe(offsets.length);
	});
});

describe("selectHerdSizes", () => {
	const farm = sim.newFarm("farm-animals");

	it("counts the animals each bought pen holds, and none for an unbought pen", () => {
		const store = createHeldStore({ ...farm, pens: [holding(4), null] });

		expect(selectHerdSizes(store.getState())).toEqual({ chickenPen: 4, cowPen: 0 });
	});

	it("counts none before the farm loads", () => {
		const store = createHeldStore(farm);
		store.setState({ predicted: null });

		expect(selectHerdSizes(store.getState())).toEqual({ chickenPen: 0, cowPen: 0 });
	});
});

describe("stackByFeet", () => {
	const chickenParts = decorations.filter((each) => each.owner === "chickenPen" && each.isPart);

	it("draws an animal after the parts behind it and before the parts in front of it", () => {
		const stacked = stackByFeet(chickenParts, listPenAnimals("chickenPen", 5));
		const ys = stacked.map((each) => each.y);

		expect(ys).toEqual(ys.toSorted((a, b) => a - b));
		const trough = stacked.findIndex((each) => each.key.startsWith("props/feed_trough_1"));
		const behind = stacked.slice(0, trough).filter((each) => "idle" in each);
		expect(behind.length).toBeGreaterThan(0);
		expect(stacked.slice(trough).some((each) => "idle" in each)).toBe(true);
	});

	it("gives an animal the depth of its feet's rounded col + row, as a prop's", () => {
		for (const each of [...listPenAnimals("chickenPen", 5), ...listPenAnimals("cowPen", 3)]) {
			// A grid point's y is (col + row + 1) half tiles down (`findPoint`).
			const sum = each.y / (tileSize.height / 2) - 1;
			expect(each.depth).toBe(Math.floor(sum + 1e-9));
		}
	});

	it("keeps the first list behind on a tie", () => {
		const stacked = stackByFeet([{ y: 1, key: "prop" }], [{ y: 1, key: "animal" }]);

		expect(stacked.map((each) => each.key)).toEqual(["prop", "animal"]);
	});
});
