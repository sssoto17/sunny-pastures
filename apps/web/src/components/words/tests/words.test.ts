import { describe, expect, it } from "vitest";

import {
	capitalise,
	formatTimeLeft,
	joinWords,
	listGoods,
	nameAddOn,
	nameFacilityOrPen,
	nameGood,
} from "../index";

describe("nameGood", () => {
	it("picks one or many by the English plural rules, so none of a good is many", () => {
		expect(nameGood("egg", 0)).toBe("eggs");
		expect(nameGood("egg", 1)).toBe("egg");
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

describe("nameAddOn", () => {
	it("spells the add-ons as the glossary does", () => {
		expect(nameAddOn("loop")).toBe("Loop");
		expect(nameAddOn("collector")).toBe("Collector");
	});
});

describe("formatTimeLeft", () => {
	it("keeps the two largest units and leaves out a zero second one", () => {
		expect(formatTimeLeft(3_661_000)).toBe("1 h 1 min");
		expect(formatTimeLeft(7_200_000)).toBe("2 h");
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
