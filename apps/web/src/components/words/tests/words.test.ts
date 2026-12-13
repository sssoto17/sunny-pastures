import { describe, expect, it } from "vitest";

import {
	capitalise,
	formatTimeLeft,
	joinWords,
	listGoods,
	nameAddOn,
	nameBuilding,
	nameGood,
	nameLot,
} from "../index";

describe("nameGood", () => {
	it("uses the singular for one, and the id for a good with no name", () => {
		expect(nameGood("egg", 1)).toBe("egg");
		expect(nameGood("egg", 0)).toBe("eggs");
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

	it("names strawberries after corn and strawberry cake after cookies (#861)", () => {
		const goods = listGoods({ strawberryCake: 1, cookies: 2, strawberries: 3, corn: 4 });

		expect(goods.map(({ name, count }) => `${name}: ${String(count)}`)).toEqual([
			"Corn: 4",
			"Strawberries: 3",
			"Cookies: 2",
			"Strawberry cake: 1",
		]);
	});
});

describe("nameBuilding", () => {
	it("names a facility or pen by its content id, and an unknown id as itself", () => {
		expect(nameBuilding("feedMill")).toBe("Feed mill");
		expect(nameBuilding("cowPen")).toBe("Cow pen");
		expect(nameBuilding("windmill")).toBe("windmill");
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

describe("nameAddOn", () => {
	it("spells the add-ons as the glossary does", () => {
		expect(nameAddOn("loop")).toBe("Loop");
		expect(nameAddOn("collector")).toBe("Collector");
	});
});

describe("formatTimeLeft", () => {
	it("rounds up to the second and shows at most two units", () => {
		expect(formatTimeLeft(45_000)).toBe("45 s");
		expect(formatTimeLeft(400)).toBe("1 s");
		expect(formatTimeLeft(90_500)).toBe("1 min 31 s");
		expect(formatTimeLeft(3_930_000)).toBe("1 h 5 min");
	});

	it("leaves out a zero second unit", () => {
		expect(formatTimeLeft(120_000)).toBe("2 min");
		expect(formatTimeLeft(3_605_000)).toBe("1 h");
	});

	it("never goes below 0 s", () => {
		expect(formatTimeLeft(0)).toBe("0 s");
		expect(formatTimeLeft(-5_000)).toBe("0 s");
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
