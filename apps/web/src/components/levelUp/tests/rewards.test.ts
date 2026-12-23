import { describe, expect, it } from "vitest";

import { listRewards } from "../rewards";

describe("listRewards", () => {
	it("reads Level 2 of the slice's Level table into its coins and unlocks", () => {
		expect(listRewards(2, 2)).toEqual([
			{
				level: 2,
				coins: 20,
				unlocks: [
					"Feed mill, unlocked to buy",
					"Chicken pen, unlocked to buy",
					"Barn upgrade 1, unlocked to buy",
					"2 more plots to buy",
					"1 more order slot on the order board",
					"Orders may now ask for chicken feed and eggs",
				],
			},
		]);
	});

	it("names tiers, add-ons, butter and cheese, as Level 5 unlocks them (#860)", () => {
		expect(listRewards(5, 5)).toEqual([
			{
				level: 5,
				coins: 50,
				unlocks: [
					"Feed mill tier 3, unlocked to buy",
					"Bakery tier 3, unlocked to buy",
					"Dairy tier 2, unlocked to buy",
					"Dairy tier 3, unlocked to buy",
					"The Loop add-on, unlocked to buy",
					"Chicken pen: larger trough, unlocked to buy",
					"Chicken pen: add a chicken, unlocked to buy",
					"Silo upgrade 2, unlocked to buy",
					"2 more plots to buy",
					"2 more order slots on the order board",
					"Orders may now ask for butter and cheese",
				],
			},
		]);
	});

	it("names corn and cow feed, as Level 3 unlocks them (#857)", () => {
		expect(listRewards(3, 3)[0]?.unlocks).toEqual([
			"Corn, unlocked to plant",
			"Bakery, unlocked to buy",
			"Feed mill tier 2, unlocked to buy",
			"Chicken pen: larger trough, unlocked to buy",
			"Silo upgrade 1, unlocked to buy",
			"2 more plots to buy",
			"1 more order slot on the order board",
			"Orders may now ask for bread, corn and cow feed",
		]);
	});

	it("names strawberries and the dairy, as Level 4 unlocks them (#861)", () => {
		expect(listRewards(4, 4)[0]?.unlocks).toEqual([
			"Strawberries, unlocked to plant",
			"Dairy, unlocked to buy",
			"Cow pen, unlocked to buy",
			"Bakery tier 2, unlocked to buy",
			"The Auto Collect add-on, unlocked to buy",
			"Chicken pen: add a chicken, unlocked to buy",
			"Barn upgrade 2, unlocked to buy",
			"2 more plots to buy",
			"2 more order slots on the order board",
			"Orders may now ask for milk and cream",
		]);
	});

	it("names crops, as Level 1 unlocks wheat", () => {
		expect(listRewards(1, 1)[0]?.unlocks).toEqual([
			"Wheat, unlocked to plant",
			"3 more order slots on the order board",
			"Orders may now ask for wheat",
		]);
	});

	it("lists each Level from the first to the last, in order", () => {
		expect(listRewards(2, 4).map((reward) => reward.level)).toEqual([2, 3, 4]);
	});

	it("lists nothing past the top Level", () => {
		expect(listRewards(6, 9)).toEqual([]);
	});
});
