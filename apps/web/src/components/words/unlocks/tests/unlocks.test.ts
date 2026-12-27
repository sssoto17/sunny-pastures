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
	it.each([
		[
			2,
			"Feed mill: Turns wheat into feed for your chickens.",
			"Chicken pen: Three chickens that lay eggs when you feed them.",
			"One more order: The order board holds one more at a time.",
			"New in orders: Orders can now ask for chicken feed and eggs.",
		],
		[
			4,
			"Corn: A new crop, and later feed for cows.",
			"Bigger chicken trough: Holds 5 portions, so your chickens keep laying while you're away.",
			"New in orders: Orders can now ask for corn.",
		],
		[
			5,
			"Feed mill upgrade: Makes cow feed, works faster and queues 3 jobs.",
			"Bigger barn: Holds 75 goods instead of 50.",
			"One more order: The order board holds one more at a time.",
			"New in orders: Orders can now ask for cow feed.",
		],
		[
			6,
			"Auto Collect: An add-on that moves a building's finished goods to storage for you.",
			"One more chicken: Room for a fourth chicken, so more eggs each time.",
		],
		[
			7,
			"Cow pen: Two cows that give milk when you feed them.",
			"New in orders: Orders can now ask for milk.",
		],
		[
			8,
			"Bakery upgrade: Bakes cookies, works faster and queues 3 jobs.",
			"Bigger silo: Holds 75 crops instead of 50.",
			"New in orders: Orders can now ask for cookies.",
		],
		[
			9,
			"Dairy: Turns milk into cream.",
			"Bigger cow trough: Holds 3 portions, so your cows keep giving milk while you're away.",
			"One more order: The order board holds one more at a time.",
			"New in orders: Orders can now ask for cream.",
		],
		[
			10,
			"Loop: An add-on that starts a building's recipe again by itself.",
			"Bigger chicken trough: Holds 10 portions, so your chickens lay eggs for longer on their own.",
		],
		[
			11,
			"Strawberries: A new crop, and later the best part of a strawberry cake.",
			"Bigger barn: Holds 100 goods instead of 75.",
			"One more order: The order board holds one more at a time.",
		],
		[
			14,
			"Feed mill upgrade: Makes chicken feed and cow feed even faster.",
			"One more cow: Room for a third cow, so more milk each time.",
			"One more order: The order board holds one more at a time.",
		],
	] as const)("says what Level %i brings", (level, ...lines) => {
		expect(phraseLevel(level)).toEqual(lines);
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
