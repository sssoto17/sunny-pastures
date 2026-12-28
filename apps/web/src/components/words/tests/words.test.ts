import { describe, expect, it } from "vitest";

import {
	capitalise,
	formatTimeLeft,
	hintWaitNote,
	joinWords,
	listGoods,
	nameAddOn,
	nameAnimal,
	nameBuy,
	nameFacilityOrPen,
	nameGood,
	nameLot,
	nameLotForSale,
	phraseChainLabel,
	phraseChainName,
	phraseChainTitle,
	phraseFeedCue,
	phraseFeedHint,
	phraseHint,
	phraseHintStatus,
	phraseLotMakes,
	phraseLotOpens,
	phraseMillCall,
	phraseMissing,
	phraseMoreUnlocks,
	phraseNoneLeft,
	phraseOrderWait,
	phrasePay,
	phrasePenLine,
	phrasePenOffer,
	phrasePenUpgrade,
	phraseReadyOrders,
	phraseShortOfCoins,
	phraseStallBell,
	phraseXpToLevel,
} from "../index";

describe("nameGood", () => {
	it("picks one or many by the English plural rules, so none of a good is many", () => {
		expect(nameGood("egg", 0)).toBe("eggs");
		expect(nameGood("egg", 1)).toBe("egg");
	});

	it("uses the id for a good with no name", () => {
		expect(nameGood("truffle", 2)).toBe("truffle");
	});

	it("names corn and cow feed (#857)", () => {
		expect(nameGood("corn", 2)).toBe("corn");
		expect(nameGood("cowFeed", 1)).toBe("cow feed");
	});

	it("names strawberries and strawberry cake, one and many (#861)", () => {
		expect(nameGood("strawberries", 1)).toBe("strawberry");
		expect(nameGood("strawberries", 3)).toBe("strawberries");
		expect(nameGood("strawberryCake", 1)).toBe("strawberry cake");
		expect(nameGood("strawberryCake", 2)).toBe("strawberry cakes");
	});
});

describe("listGoods", () => {
	it("names a store's goods by their count, in production order, an unnamed id last and as itself", () => {
		expect(listGoods({ truffle: 1, bread: 2, egg: 1, wheat: 5 })).toEqual([
			{ id: "wheat", name: "Wheat", count: 5 },
			{ id: "egg", name: "Egg", count: 1 },
			{ id: "bread", name: "Bread", count: 2 },
			{ id: "truffle", name: "truffle", count: 1 },
		]);
	});
});

describe("nameFacilityOrPen", () => {
	it("names a facility or pen by its content id, and an unknown id as itself", () => {
		expect(nameFacilityOrPen("feedMill")).toBe("Feed mill");
		expect(nameFacilityOrPen("cowPen")).toBe("Cow pen");
		expect(nameFacilityOrPen("windmill")).toBe("windmill");
	});
});

describe("nameLot", () => {
	it("numbers a plot from 1 and names a facility or pen by its content entry", () => {
		expect(nameLot("plot", 0)).toBe("Plot 1");
		expect(nameLot("facility", 1)).toBe("Bakery");
		expect(nameLot("pen", 0)).toBe("Chicken pen");
	});

	it("numbers a facility or pen past the content's", () => {
		expect(nameLot("pen", 9)).toBe("Pen 10");
	});
});

describe("nameLotForSale", () => {
	it("names a lot you can buy with its price, a locked one with the Level that opens it (#1288)", () => {
		expect(nameLotForSale("Feed mill", 30, null)).toBe("Buy Feed mill, 30 coins");
		expect(nameLotForSale("Feed mill", 1, null)).toBe("Buy Feed mill, 1 coin");
		expect(nameLotForSale("Bakery", null, 3)).toBe("Bakery, for sale, opens at Level 3");
		expect(nameLotForSale("Pen 10", null, null)).toBe("Pen 10, for sale");
	});
});

describe("phraseLotOpens", () => {
	it("says which Level opens a locked lot (#1288)", () => {
		expect(phraseLotOpens("Bakery", 3)).toBe("Bakery opens at Level 3");
	});
});

describe("phraseLotMakes", () => {
	it("says what a lot makes from what (#1288)", () => {
		expect(phraseLotMakes("wheat", "chickenFeed")).toBe("Makes chicken feed from wheat");
		expect(phraseLotMakes("chickenFeed", "egg")).toBe("Makes eggs from chicken feed");
	});
});

describe("nameBuy", () => {
	it("says the price a lot's Buy pays (#1288)", () => {
		expect(nameBuy(30)).toBe("Buy for 30 coins");
		expect(nameBuy(1)).toBe("Buy for 1 coin");
	});
});

describe("phraseShortOfCoins", () => {
	it("says how many coins Buy is short of, and how to earn them (#1288)", () => {
		expect(phraseShortOfCoins(10)).toBe("You need 10 more coins. Deliver orders to earn them.");
		expect(phraseShortOfCoins(1)).toBe("You need 1 more coin. Deliver orders to earn them.");
	});
});

describe("nameAnimal", () => {
	it("names a pen's animals, one and many, and an unknown pen's as animals", () => {
		expect(nameAnimal("cowPen", 1)).toBe("cow");
		expect(nameAnimal("chickenPen", 3)).toBe("chickens");
		expect(nameAnimal("goatPen", 2)).toBe("animals");
	});
});

describe("nameAddOn", () => {
	it("spells the add-ons as the glossary does", () => {
		expect(nameAddOn("loop")).toBe("Loop");
		expect(nameAddOn("collector")).toBe("Auto Collect");
	});
});

describe("formatTimeLeft", () => {
	it("keeps the two largest units and leaves out a zero second one", () => {
		expect(formatTimeLeft(3_661_000)).toBe("1 h 1 min");
		expect(formatTimeLeft(7_200_000)).toBe("2 h");
	});

	it("rounds a countdown up to the second and drops zero parts", () => {
		expect(formatTimeLeft(300_000)).toBe("5 min");
		expect(formatTimeLeft(239_001)).toBe("4 min");
		expect(formatTimeLeft(59_500)).toBe("1 min");
		expect(formatTimeLeft(45_000)).toBe("45 s");
		expect(formatTimeLeft(3_605_000)).toBe("1 h");
	});

	it("never goes below 0 s", () => {
		expect(formatTimeLeft(1_000 - 5_000)).toBe("0 s");
	});
});

describe("joinWords", () => {
	it("joins words as a sentence lists them, with no serial comma", () => {
		expect(joinWords([])).toBe("");
		expect(joinWords(["a"])).toBe("a");
		expect(joinWords(["a", "b"])).toBe("a and b");
		expect(joinWords(["a", "b", "c"])).toBe("a, b and c");
	});
});

describe("capitalise", () => {
	it("puts the first letter in upper case", () => {
		expect(capitalise("chicken feed")).toBe("Chicken feed");
		expect(capitalise("")).toBe("");
	});
});

describe("phraseXpToLevel and phraseMoreUnlocks (#1177)", () => {
	const none = {
		coins: 0,
		plots: 0,
		orderSlots: 0,
		hasOrderGoods: false,
		upgrades: 0,
	};

	it("says the XP card's nudge and its line under the pictures", () => {
		expect(phraseXpToLevel(1200, 4)).toBe("Earn 1,200 XP more to reach Level 4!");
		expect(phraseMoreUnlocks({ ...none, coins: 40, plots: 2, orderSlots: 2, upgrades: 2 })).toBe(
			"Plus 40 coins, more plots, order slots and upgrades.",
		);
		expect(phraseMoreUnlocks({ ...none, orderSlots: 1, upgrades: 1 })).toBe(
			"Plus an order slot and an upgrade.",
		);
		expect(phraseMoreUnlocks({ ...none, plots: 2, hasOrderGoods: true })).toBe(
			"Plus more plots and new orders.",
		);
		expect(phraseMoreUnlocks(none)).toBeNull();
	});
});

describe("phraseMissing", () => {
	it("says what the farm still lacks, singular or plural by the count", () => {
		expect(phraseMissing("egg", 1)).toBe("Missing 1 egg");
		expect(phraseMissing("egg", 2)).toBe("Missing 2 eggs");
		expect(phraseMissing("wheat", 1200)).toBe("Missing 1,200 wheat");
	});
});

describe("phrasePay", () => {
	it("says what an order pays, one coin or many", () => {
		expect(phrasePay(28, 5)).toBe("Pays 28 coins and 5 XP");
		expect(phrasePay(1, 1)).toBe("Pays 1 coin and 1 XP");
	});
});

describe("phraseReadyOrders", () => {
	it("counts the orders ready to deliver, or says none are", () => {
		expect(phraseReadyOrders(2)).toBe("2 ready to deliver");
		expect(phraseReadyOrders(0)).toBe("None ready yet");
	});
});

describe("phraseStallBell (#1275)", () => {
	it("names the board and how many of its orders are ready, one or many", () => {
		expect(phraseStallBell(2)).toBe("Orders: 2 orders ready to deliver");
		expect(phraseStallBell(1)).toBe("Orders: 1 order ready to deliver");
	});
});

describe("phraseOrderWait", () => {
	it("says when the next order comes, in each place the board says it", () => {
		expect(phraseOrderWait("next", 34_000)).toBe("Next order in 34 s");
		expect(phraseOrderWait("new", 48_000)).toBe("New order in 48 s");
		expect(phraseOrderWait("discard", 240_000)).toBe("New one in 4 min.");
	});
});

describe("the pen's words (#1056)", () => {
	it("phrasePenLine says the next egg's time, eggs waiting, or none on the way", () => {
		expect(phrasePenLine("chickenPen", 80_000, 0)).toBe("Laying · next in 1 min 20 s");
		expect(phrasePenLine("chickenPen", null, 2)).toBe("Eggs ready to collect");
		expect(phrasePenLine("chickenPen", null, 0)).toBe("No eggs on the way");
		expect(phrasePenLine("cowPen", null, 0)).toBe("No milk on the way");
	});

	it("phraseFeedHint counts the hungry animals, one and many", () => {
		expect(phraseFeedHint("chickenPen", 1)).toBe(
			"1 chicken is hungry: drag the feed across them on the map.",
		);
		expect(phraseFeedHint("cowPen", 2)).toBe(
			"2 cows are hungry: drag the feed across them on the map.",
		);
	});

	it("phraseFeedCue names the barn's feed, or opens the pen without it", () => {
		expect(phraseFeedCue("chickenPen", 4)).toBe(
			"Feed the chickens: 4 chicken feed in the barn. Tap to feed, or drag it across the chickens.",
		);
		expect(phraseFeedCue("cowPen", null)).toBe("No cow feed left: open the cow pen.");
		expect(phraseNoneLeft("chickenFeed")).toBe("No chicken feed left.");
	});

	it("phraseChainLabel labels each stop", () => {
		expect(phraseChainLabel({ stop: "crop", good: "wheat", need: null })).toBe("Wheat");
		expect(phraseChainLabel({ stop: "crop", good: "corn", need: 2 })).toBe("Need 2");
		expect(phraseChainLabel({ stop: "mill", state: "idle" })).toBe("Feed mill");
		expect(phraseChainLabel({ stop: "mill", state: "make" })).toBe("Make feed");
		expect(phraseChainLabel({ stop: "mill", state: "buy" })).toBe("Buy the mill");
		expect(phraseChainLabel({ stop: "mill", state: 46_000 })).toBe("Ready in 46 s");
		expect(phraseChainLabel({ stop: "feed", good: "cowFeed", isCalling: false })).toBe("Cow feed");
		expect(phraseChainLabel({ stop: "feed", good: "cowFeed", isCalling: true })).toBe("Feed!");
	});

	it("phraseChainTitle and phrasePenOffer name the panel's chain and upgrades", () => {
		expect(phraseChainTitle("cowFeed")).toBe("Where cow feed comes from");
		expect(phrasePenOffer("cowPen", "trough")).toBe("Larger trough");
		expect(phrasePenOffer("cowPen", "animals")).toBe("Add a cow");
	});

	it("phrasePenUpgrade says what the pen has and what the next step brings (#1527)", () => {
		expect(phrasePenUpgrade("chickenPen", "trough", 5, 10)).toEqual({
			title: "Trough",
			step: "Holds 5 → 10 portions",
			stepLabel: "Holds 5 now, 10 after.",
			help: "Feeds them while you're away.",
		});
		expect(phrasePenUpgrade("cowPen", "animals", 2, 3)).toEqual({
			title: "Cows",
			step: "2 → 3 in the pen",
			stepLabel: "2 in the pen now, 3 after.",
			help: "More milk, one more to feed.",
		});
	});

	it("phrasePenUpgrade says only what the pen has at the most (#1527)", () => {
		expect(phrasePenUpgrade("cowPen", "trough", 6, null)).toMatchObject({
			step: "Holds 6 portions",
			stepLabel: "Holds 6 portions.",
		});
		expect(phrasePenUpgrade("chickenPen", "animals", 5, null)).toMatchObject({
			step: "5 in the pen",
			help: "Each makes its own eggs.",
		});
	});

	it("phraseChainName names each stop for assistive tech", () => {
		expect(phraseChainName("wheat", 8, "Wheat")).toBe("Wheat: 8.");
		expect(phraseChainName("wheat", 1, "Need 2")).toBe("Wheat: 1. Need 2.");
		expect(phraseChainName("chickenFeed", 3, "Feed!")).toBe("Chicken feed: 3. Feed!");
		expect(phraseChainName("feedMill", null, "Feed mill")).toBe("Feed mill. Go to the feed mill.");
		expect(phraseChainName("feedMill", null, "Make feed")).toBe(
			"Feed mill: Make feed. Go to the feed mill.",
		);
	});

	it("phraseMillCall names the panel's one red", () => {
		const mill = { facility: "feedMill", good: "chickenFeed" };
		expect(phraseMillCall({ kind: "buy", ...mill })).toBe("Buy the feed mill");
		expect(phraseMillCall({ kind: "make", ...mill })).toBe("Make chicken feed");
		expect(phraseMillCall({ kind: "coming", amount: 2, ms: 46_000 })).toBe("2 ready in 46 s");
		expect(phraseMillCall({ kind: "ready", amount: 2, facility: "feedMill" })).toBe(
			"2 ready at the feed mill",
		);
	});
});

describe("the onboarding hints' words (#1294)", () => {
	it("says what to do next on the tag", () => {
		expect(phraseHint("plant")).toBe("Tap a plot to plant wheat");
		expect(phraseHint("bubbles")).toBe("Tap the wheat to plant it, or drag it across the field");
		expect(phraseHint("more")).toBe("Plant the other plots too");
		expect(phraseHint("harvest")).toBe("Ripe! Tap it, or swipe across the field");
		expect(phraseHint("deliver")).toBe("You can deliver an order");
		expect(phraseHint("buy")).toBe("Buy your first building");
	});

	it("counts down while every plot grows, with a note that it grows while away", () => {
		expect(phraseHint("wait", 113_000)).toBe("Ready in 1 min 53 s");
		expect(hintWaitNote).toBe("It grows while you're away too");
	});

	it("tells a screen reader each step in sentences, the wait without its countdown", () => {
		expect(phraseHintStatus("harvest")).toBe(
			"Harvest your wheat. Tap a ripe plot, or swipe across them.",
		);
		expect(phraseHintStatus("wait")).toBe("Your wheat is growing. It grows while you're away too.");
	});
});
