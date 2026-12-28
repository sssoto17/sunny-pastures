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
			small: ["One more order", "New in orders"],
		});
	});

	it("puts a building, a crop or an animal over its Level's upgrades", () => {
		expect(readPlaces(viewLevelUp(4, 4))).toEqual({
			big: ["Corn"],
			small: ["Bigger chicken trough", "New in orders"],
		});
		expect(readPlaces(viewLevelUp(9, 9))).toEqual({
			big: ["Dairy"],
			small: ["Bigger cow trough", "One more order", "New in orders"],
		});
	});

	it("shows an add-on, or the new recipe for its tier, at a Level with nothing new to build (#1533)", () => {
		expect(readPlaces(viewLevelUp(10, 10))).toEqual({
			big: ["Loop"],
			small: ["Bigger chicken trough", "One more cow"],
		});
		expect(readPlaces(viewLevelUp(12, 12))).toEqual({
			big: ["Strawberry cake"],
			small: ["One more chicken", "New in orders"],
		});
	});

	it("leaves out a second cow the farm already has (#1566)", () => {
		expect(readPlaces(viewLevelUp(10, 10, ["cowPen animals 1"]))).toEqual({
			big: ["Loop"],
			small: ["Bigger chicken trough"],
		});
	});

	it("shows the third cow big at Level 14, which has no recipe of its own (#1533)", () => {
		expect(readPlaces(viewLevelUp(14, 14))).toEqual({
			big: ["One more cow"],
			small: ["Feed mill upgrade", "One more order"],
		});
	});

	it("gives every Level a big picture", () => {
		const levels = currentContent.levels.map((_row, i) => i + 1).slice(1);

		expect(levels.filter((level) => viewLevelUp(level, level)?.big.length === 0)).toEqual([]);
	});

	it("makes one level-up of several Levels, the newest Level's things big and the counts added up", () => {
		const view = viewLevelUp(2, 5);
		const { big, small } = readPlaces(view);

		expect(view).toMatchObject({ level: 5, coins: 120 });
		expect(big).toEqual(["Cow feed"]);
		expect(small.slice(0, 4)).toEqual(["Feed mill", "Chicken pen", "Bakery", "Corn"]);
		expect(small.slice(-2)).toEqual(["3 more orders", "New in orders"]);
		expect(view?.small.at(-1)?.line).toBe(
			"Orders can now ask for chicken feed, eggs, bread, corn and cow feed.",
		);
	});

	it("gives every reward of a jump over every Level its own key", () => {
		const view = viewLevelUp(2, currentContent.levels.length);
		const keys = [...(view?.big ?? []), ...(view?.small ?? [])].map(({ key }) => key);

		expect(new Set(keys).size).toBe(keys.length);
	});

	it("shows what goes in and what comes out as pictures, for a producer and a new recipe", () => {
		const making = (level: number) => viewLevelUp(level, level)?.big[0]?.making;

		expect(making(9)).toEqual({ from: ["milk"], to: "cream" });
		expect(making(7)).toEqual({ from: ["cowFeed"], to: "milk" });
		expect(making(11)).toBeNull(); // strawberries wait for a later Level's cake
		expect(making(12)).toEqual({
			from: ["strawberries", "egg", "cream"],
			to: "strawberryCake",
		});
	});

	it("marks upgrades with an arrow and counts with a number", () => {
		const marks = (level: number) => viewLevelUp(level, level)?.small.map(({ mark }) => mark);

		expect(marks(9)).toEqual(["up", "+1", null]);
		expect(marks(12)).toEqual(["+1", null]);
	});

	it("is null when no Level was gained, or past the top one", () => {
		expect(viewLevelUp(4, 3)).toBeNull();
		expect(viewLevelUp(16, 17)).toBeNull();
	});
});
