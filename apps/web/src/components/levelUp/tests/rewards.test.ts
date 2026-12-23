import { describe, expect, it } from "vitest";

import { listRewards } from "../rewards";

const names = (level: number) => listRewards(level, level)[0]?.unlocks.map(({ name }) => name);

describe("listRewards", () => {
	it("reads Level 2 of the slice's Level table into its coins and unlocks", () => {
		expect(listRewards(2, 2)).toMatchObject([{ level: 2, coins: 20 }]);
		expect(names(2)).toEqual(expect.arrayContaining(["Feed mill", "Chicken pen"]));
	});

	it("names tiers and add-ons, as Level 5 unlocks them (#860)", () => {
		expect(names(5)).toEqual(expect.arrayContaining(["Bakery upgrade", "Dairy upgrade", "Loop"]));
	});

	it("names corn and the bakery, as Level 3 unlocks them (#857)", () => {
		expect(names(3)).toEqual(expect.arrayContaining(["Corn", "Bakery", "Feed mill upgrade"]));
	});

	it("names strawberries and the dairy, as Level 4 unlocks them (#861)", () => {
		expect(names(4)).toEqual(expect.arrayContaining(["Strawberries", "Dairy", "Cow pen"]));
	});

	it("names crops, as Level 1 unlocks wheat", () => {
		expect(names(1)).toEqual(["Wheat", "3 more orders", "New in orders"]);
	});

	it("lists each Level from the first to the last, in order", () => {
		expect(listRewards(2, 4).map((reward) => reward.level)).toEqual([2, 3, 4]);
	});

	it("lists nothing past the top Level", () => {
		expect(listRewards(6, 9)).toEqual([]);
	});

	it("marks upgrades with an arrow and counts with a number", () => {
		const marks = listRewards(4, 4)[0]?.unlocks.map(({ mark }) => mark);

		expect(marks).toEqual([null, null, null, "up", null, "+1", "up", "+2", "+2", null]);
	});

	it("shows what goes in and what comes out as pictures, for a producer", () => {
		const makings = listRewards(4, 4)[0]?.unlocks.map(({ making }) => making);

		expect(makings?.slice(0, 4)).toEqual([
			null, // strawberries wait for a later Level's cake
			{ from: ["milk"], to: "cream" },
			{ from: ["cowFeed"], to: "milk" },
			{ from: ["wheat", "egg"], to: "cookies" },
		]);
	});
});
