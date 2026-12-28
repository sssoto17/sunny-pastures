import { describe, expect, it } from "vitest";

import { readLevelUnlocks } from "@/client/unlocks";

import { phraseRecipeUnlock, phraseUnlock } from "../index";

/** Every unlock of Level `level` of the current content, as "name: line". */
function phraseLevel(level: number): readonly string[] {
	return (readLevelUnlocks(level)?.unlocks ?? []).map((unlock) => {
		const { name, line } = phraseUnlock(unlock, level);
		return `${name}: ${line}`;
	});
}

describe("phraseUnlock (#1486, decided in #1293)", () => {
	it("says what Level 2 brings", () => {
		expect(phraseLevel(2)).toEqual([
			"Feed mill: Turns wheat into feed for your chickens.",
			"Chicken pen: Three chickens that lay eggs when you feed them.",
			"One more order: The order board holds one more at a time.",
			"New in orders: Orders can now ask for chicken feed and eggs.",
		]);
	});

	it("says what Level 3 brings", () => {
		expect(phraseLevel(3)).toEqual([
			"Bakery: Bakes bread from your wheat.",
			"One more order: The order board holds one more at a time.",
			"New in orders: Orders can now ask for bread.",
		]);
	});

	it("says what Level 4 brings", () => {
		expect(phraseLevel(4)).toEqual([
			"Corn: A new crop, and later feed for cows.",
			"Bigger chicken trough: Holds 5 portions, so your chickens keep laying while you're away.",
			"New in orders: Orders can now ask for corn.",
		]);
	});

	it("says what Level 5 brings", () => {
		expect(phraseLevel(5)).toEqual([
			"Feed mill upgrade: Makes cow feed, works faster and queues 3 jobs.",
			"Bigger barn: Holds 75 goods instead of 50.",
			"One more order: The order board holds one more at a time.",
			"New in orders: Orders can now ask for cow feed.",
		]);
	});

	it("says what Level 6 brings", () => {
		expect(phraseLevel(6)).toEqual([
			"Auto Collect: An add-on that moves a building's finished goods to storage for you.",
			"One more chicken: Room for a fourth chicken, so more eggs each time.",
		]);
	});

	it("says what Level 7 brings", () => {
		expect(phraseLevel(7)).toEqual([
			"Cow pen: One cow that gives milk when you feed it.",
			"New in orders: Orders can now ask for milk.",
		]);
	});

	it("says what Level 8 brings", () => {
		expect(phraseLevel(8)).toEqual([
			"Bakery upgrade: Bakes cookies, works faster and queues 3 jobs.",
			"Bigger silo: Holds 75 crops instead of 50.",
			"New in orders: Orders can now ask for cookies.",
		]);
	});

	it("says what Level 9 brings", () => {
		expect(phraseLevel(9)).toEqual([
			"Dairy: Turns milk into cream.",
			"Bigger cow trough: Holds 3 portions, so your cows keep giving milk while you're away.",
			"One more order: The order board holds one more at a time.",
			"New in orders: Orders can now ask for cream.",
		]);
	});

	it("says what Level 10 brings", () => {
		expect(phraseLevel(10)).toEqual([
			"Loop: An add-on that starts a building's recipe again by itself.",
			"Bigger chicken trough: Holds 10 portions, so your chickens lay eggs for longer on their own.",
			"One more cow: Room for a second cow, so more milk each time.",
		]);
	});

	it("says what Level 11 brings", () => {
		expect(phraseLevel(11)).toEqual([
			"Strawberries: A new crop, and later the best part of a strawberry cake.",
			"Bigger barn: Holds 100 goods instead of 75.",
			"One more order: The order board holds one more at a time.",
		]);
	});

	it("says what Level 12 brings", () => {
		expect(phraseLevel(12)).toEqual([
			"Bakery upgrade: Bakes strawberry cakes and works faster.",
			"One more chicken: Room for a fifth chicken, so more eggs each time.",
			"New in orders: Orders can now ask for strawberry cakes.",
		]);
	});

	it("says what Level 13 brings", () => {
		expect(phraseLevel(13)).toEqual([
			"Dairy upgrade: Makes butter, works faster and queues 3 jobs.",
			"Bigger silo: Holds 100 crops instead of 75.",
			"New in orders: Orders can now ask for butter.",
		]);
	});

	it("says what Level 14 brings", () => {
		expect(phraseLevel(14)).toEqual([
			"Feed mill upgrade: Makes chicken feed and cow feed even faster.",
			"One more cow: Room for a third cow, so more milk each time.",
			"One more order: The order board holds one more at a time.",
		]);
	});

	it("says what Level 15 brings", () => {
		expect(phraseLevel(15)).toEqual([
			"Dairy upgrade: Makes cheese and works faster.",
			"Bigger cow trough: Holds 6 portions, so your cows give milk for longer on their own.",
			"New in orders: Orders can now ask for cheese.",
		]);
	});

	it("says what a crop becomes once its recipe is unlocked, and counts plots (#1533)", () => {
		expect(phraseUnlock({ kind: "crop", id: "corn" }, 5).line).toBe(
			"A new crop. It becomes feed for cows.",
		);
		expect(phraseUnlock({ kind: "crop", id: "strawberries" }, 12).line).toBe(
			"A new crop. It goes into strawberry cakes.",
		);
		expect(phraseUnlock({ kind: "plots", count: 2 }, 2)).toEqual({
			name: "2 more plots",
			line: "Buy them to grow more crops at once.",
		});
	});
});

describe("phraseRecipeUnlock (#1486)", () => {
	it("says where the new good is made, and which upgrade it takes", () => {
		expect(phraseRecipeUnlock("bakery", "strawberryCake", true)).toEqual({
			name: "Strawberry cake",
			line: "Baked in the bakery once you buy its next upgrade.",
		});
		expect(phraseRecipeUnlock("dairy", "cheese", false).line).toBe(
			"Made in the dairy once you buy its last upgrade.",
		);
	});
});
