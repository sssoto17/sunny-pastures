import { describe, expect, it } from "vitest";

import { currentContent } from "@sunny-pastures/sim";

import { viewLevelUp, type LevelUpView, type Reward } from "../rewards";

const names = (rewards: readonly Reward[] = []) => rewards.map(({ name }) => name);

/** The level-up's places, as the Resolution's table lists them. */
function readPlaces(view: LevelUpView | null) {
	return { big: names(view?.big), small: names(view?.small) };
}

describe("viewLevelUp (#1486, decided in #1293)", () => {
	it("gives Level 2's buildings the big places", () => {
		expect(readPlaces(viewLevelUp(2, 2))).toEqual({
			big: ["Feed mill", "Chicken pen"],
			small: ["Bigger barn", "2 more plots", "One more order", "New in orders"],
		});
	});

	it("puts Level 3's crop beside its building", () => {
		expect(readPlaces(viewLevelUp(3, 3))).toEqual({
			big: ["Bakery", "Corn"],
			small: [
				"Feed mill upgrade",
				"Bigger chicken trough",
				"Bigger silo",
				"2 more plots",
				"One more order",
				"New in orders",
			],
		});
	});

	it("fills all three places at Level 4", () => {
		expect(readPlaces(viewLevelUp(4, 4))).toEqual({
			big: ["Dairy", "Cow pen", "Strawberries"],
			small: [
				"Bakery upgrade",
				"Auto Collect",
				"One more chicken",
				"Bigger cow trough",
				"Bigger barn",
				"2 more plots",
				"2 more orders",
				"New in orders",
			],
		});
	});

	it("shows the add-on and the new recipes at Level 5, each standing for its tier", () => {
		expect(readPlaces(viewLevelUp(5, 5))).toEqual({
			big: ["Loop", "Strawberry cake", "Cheese"],
			small: [
				"Feed mill upgrade",
				"Dairy upgrade",
				"Bigger chicken trough",
				"One more chicken",
				"Bigger cow trough",
				"One more cow",
				"Bigger silo",
				"2 more plots",
				"2 more orders",
				"New in orders",
			],
		});
	});

	it("makes one level-up of several Levels, the newest Level's things big and the counts added up", () => {
		const view = viewLevelUp(3, 4);
		const { big, small } = readPlaces(view);

		expect(view).toMatchObject({ level: 4, coins: 70 });
		expect(big).toEqual(["Dairy", "Cow pen", "Strawberries"]);
		expect(small.slice(0, 2)).toEqual(["Bakery", "Corn"]);
		expect(small.slice(-3)).toEqual(["4 more plots", "3 more orders", "New in orders"]);
		expect(view?.small.at(-1)?.line).toBe(
			"Orders can now ask for bread, corn, cow feed, milk and cream.",
		);
	});

	it("gives every reward of a jump over every Level its own key", () => {
		const view = viewLevelUp(2, currentContent.levels.length);
		const keys = [...(view?.big ?? []), ...(view?.small ?? [])].map(({ key }) => key);

		expect(new Set(keys).size).toBe(keys.length);
	});

	it("shows what goes in and what comes out as pictures, for a producer and a new recipe", () => {
		const at4 = viewLevelUp(4, 4);

		expect(at4?.big.map(({ making }) => making)).toEqual([
			{ from: ["milk"], to: "cream" },
			{ from: ["cowFeed"], to: "milk" },
			null, // strawberries wait for a later Level's cake
		]);
		expect(viewLevelUp(5, 5)?.big[1]?.making).toEqual({
			from: ["strawberries", "egg", "cream"],
			to: "strawberryCake",
		});
	});

	it("marks upgrades with an arrow and counts with a number", () => {
		const marks = viewLevelUp(4, 4)?.small.map(({ mark }) => mark);

		expect(marks).toEqual(["up", null, "+1", "up", "up", "+2", "+2", null]);
	});

	it("is null when no Level was gained, or past the top one", () => {
		expect(viewLevelUp(4, 3)).toBeNull();
		expect(viewLevelUp(8, 9)).toBeNull();
	});
});
