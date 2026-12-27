import { describe, expect, it } from "vitest";

import {
	nameStore,
	phraseCapacityStep,
	phraseCoinStep,
	phraseFed,
	phraseGoodOrigin,
	phraseOrderAsk,
	phraseStoreContents,
	phraseUpgrade,
	phraseUpgradeQuestion,
	phraseUpgradeRefusal,
} from "../index";

describe("the Storage dialog's words (#1265)", () => {
	it("names each store as the glossary does", () => {
		expect(nameStore("barn")).toBe("Barn");
		expect(nameStore("silo")).toBe("Silo");
	});

	it("says what lands in each store", () => {
		expect(phraseStoreContents("barn")).toBe("What your buildings and animals make lands here.");
		expect(phraseStoreContents("silo")).toBe("The crops you harvest land here.");
	});

	it("says where a good comes from and which store keeps it, read from content", () => {
		expect(phraseGoodOrigin("wheat", "silo")).toBe("From a plot, kept in the silo");
		expect(phraseGoodOrigin("egg", "barn")).toBe("From the chicken pen, kept in the barn");
		expect(phraseGoodOrigin("bread", "barn")).toBe("From the bakery, kept in the barn");
		expect(phraseGoodOrigin("jam", "barn")).toBe("Kept in the barn");
	});

	it("says what the orders ask of a good, and whether the farm has enough", () => {
		expect(phraseOrderAsk(3, 9)).toBe("Ask for 3, you have enough");
		expect(phraseOrderAsk(3, 1)).toBe("Ask for 3, you need 2 more");
		expect(phraseOrderAsk(0, 4, true)).toBe("None ask for it now");
		expect(phraseOrderAsk(0, 4, false)).toBe("None ask for it yet");
	});

	it("names an upgrade, and adds why it can't be bought", () => {
		expect(phraseUpgrade("barn", 100, 150, null)).toBe(
			"Upgrade the barn to hold 100 for 150 coins",
		);
		expect(phraseUpgrade("silo", 75, 60, "Reach Level 3 to unlock")).toBe(
			"Upgrade the silo to hold 75 for 60 coins: Reach Level 3 to unlock",
		);
	});

	it("asks the upgrade's question up to its price, and whole for a screen reader", () => {
		expect(phraseUpgradeQuestion("barn", 100, 150)).toEqual({
			lead: "Upgrade the barn to hold 100 for",
			label: "Upgrade the barn to hold 100 for 150 coins?",
		});
	});

	it("names the animals a feed feeds", () => {
		expect(phraseFed(["chickens"])).toBe("The chickens");
		expect(phraseFed(["chickens", "cows"])).toBe("The chickens and cows");
	});

	it("says a locked upgrade's Level, and a short one's coins as the sim's refusal does", () => {
		expect(phraseUpgradeRefusal({ kind: "locked", level: 4 })).toBe("Reach Level 4 to unlock");
		expect(phraseUpgradeRefusal({ kind: "coins", short: 112 })).toBe("Needs 112 more coins.");
		expect(phraseUpgradeRefusal({ kind: "locked", level: null })).toBe(
			"No Level unlocks this yet.",
		);
	});

	it("reads the capacity and coin steps aloud as now and after", () => {
		expect(phraseCapacityStep(75, 100)).toBe("Holds 75 now, 100 after");
		expect(phraseCoinStep(240, 90)).toBe("240 coins now, 90 after");
		expect(phraseCoinStep(1, 0)).toBe("1 coin now, 0 after");
	});
});
