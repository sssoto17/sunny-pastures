import { describe, expect, it } from "vitest";

import { readLevelUnlocks } from "@/client/unlocks";

import { phraseUnlock } from "../index";

/** Every unlock of Level `level` of the current content, as "name: line". */
function phraseLevel(level: number): readonly string[] {
	return (readLevelUnlocks(level)?.unlocks ?? []).map((unlock) => {
		const { name, line } = phraseUnlock(unlock);
		return `${name}: ${line}`;
	});
}

describe("phraseUnlock (#1486, decided in #1293)", () => {
	it("says what Level 2 brings", () => {
		expect(phraseLevel(2)).toEqual([
			"Feed mill: Turns wheat into feed for your chickens.",
			"Chicken pen: Three chickens that lay eggs when you feed them.",
			"Bigger barn: Holds 75 goods instead of 50.",
			"2 more plots: Buy them to grow more crops at once.",
			"One more order: The order board holds one more at a time.",
			"New in orders: Orders can now ask for chicken feed and eggs.",
		]);
	});

	it("says what Level 3 brings", () => {
		expect(phraseLevel(3)).toEqual([
			"Corn: A new crop.",
			"Bakery: Bakes bread from your wheat.",
			"Feed mill upgrade: Makes cow feed, works faster and queues 3 jobs.",
			"Bigger chicken trough: Holds 2 portions, so your chickens keep laying while you're away.",
			"Bigger silo: Holds 75 crops instead of 50.",
			"2 more plots: Buy them to grow more crops at once.",
			"One more order: The order board holds one more at a time.",
			"New in orders: Orders can now ask for bread, corn and cow feed.",
		]);
	});

	it("says what Level 4 brings", () => {
		expect(phraseLevel(4)).toEqual([
			"Strawberries: A new crop.",
			"Dairy: Turns milk into cream.",
			"Cow pen: Two cows that give milk when you feed them.",
			"Bakery upgrade: Bakes cookies, works faster and queues 3 jobs.",
			"Auto Collect: An add-on that moves a building's finished goods to storage for you.",
			"One more chicken: Room for a fourth chicken, so more eggs each time.",
			"Bigger barn: Holds 100 goods instead of 75.",
			"2 more plots: Buy them to grow more crops at once.",
			"2 more orders: The order board holds 2 more at a time.",
			"New in orders: Orders can now ask for milk and cream.",
		]);
	});
});
