import { describe, expect, it } from "vitest";

import { checkContent, v2Content } from "../index.js";
import type { Content } from "../index.js";
import { draftSlice, findLevel, listFailures } from "./draft.js";

describe("R24 startBarn", () => {
	function withStartBarn(barn: unknown): Content {
		const start = { ...v2Content.start, barn };
		return { ...v2Content, start };
	}

	it("rejects a starting good with count 0: a good has a key only while its count is above 0", () => {
		expect(listFailures(withStartBarn({ egg: 0 }))).toEqual([["startBarn", "start.barn.egg"]]);
	});

	it("rejects starting goods that don't fit the barn (MUST-06.4)", () => {
		expect(listFailures(withStartBarn({ egg: 30, bread: 21 }))).toEqual([
			["startBarn", "start.barn"],
		]);
	});

	it("rejects starting goods that aren't a map of goods to counts", () => {
		expect(listFailures(withStartBarn([]))).toEqual([["startBarn", "start.barn"]]);
	});

	it("accepts starting goods that fill the barn exactly", () => {
		expect(checkContent(withStartBarn({ egg: 30, bread: 20 }))).toEqual([]);
	});
});

describe("R30 orderFits", () => {
	// 4 + 4 + 3 = 11 barn goods: two kinds (4 + 4 = 8) would fit, but an order asks for up to 3.
	it("rejects a barn smaller than the largest order of barn goods (#87, O8)", () => {
		const content = draftSlice();
		content.barn.capacity = 10;

		expect(listFailures(content)).toEqual([["orderFits", "barn.capacity"]]);
	});

	// 6 wheat + 5 corn = 11 crops (#857).
	it("rejects a silo smaller than the largest order of crops (#87, O8)", () => {
		const content = draftSlice();
		content.silo.capacity = 10;

		expect(listFailures(content)).toEqual([["orderFits", "silo.capacity"]]);
	});

	it("accepts stores that hold the largest orders exactly", () => {
		const content = draftSlice();
		content.barn.capacity = 11;
		content.silo.capacity = 11;

		expect(listFailures(content)).toEqual([]);
	});
});

describe("the storage upgrades (MUST-05.5, 06.4; #866)", () => {
	it("accepts the current content's steps", () => {
		expect(listFailures(draftSlice())).toEqual([]);
	});

	it("rejects a step that doesn't raise the capacity (storageSize)", () => {
		const content = draftSlice();
		const steps = content.silo.upgrades ?? [];
		steps[1] = { price: 150, capacity: 75 };

		expect(listFailures(content)).toEqual([["storageSize", "silo.upgrades[1].capacity"]]);
	});

	it("rejects a step no Level lists, which is never reachable (listedSomewhere)", () => {
		const content = draftSlice();
		findLevel(content, 4).storageUpgrades = [];

		expect(listFailures(content)).toEqual([["listedSomewhere", "barn.upgrades[1]"]]);
	});

	it("rejects a listed step content doesn't define (unlockExists)", () => {
		const content = draftSlice();
		findLevel(content, 5).storageUpgrades?.push({ store: "barn", step: 3 });

		expect(listFailures(content)).toEqual([["unlockExists", "levels[4].storageUpgrades[1]"]]);
	});
});
