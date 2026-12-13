import { describe, expect, it } from "vitest";

import { capitalise, formatTimeLeft, joinWords, nameGood } from "../index";

describe("nameGood", () => {
	it("picks one or many by the English plural rules, so none of a good is many", () => {
		expect(nameGood("egg", 0)).toBe("eggs");
		expect(nameGood("egg", 1)).toBe("egg");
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
