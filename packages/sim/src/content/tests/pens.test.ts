import { describe, expect, it } from "vitest";

import { v2Content } from "../index.js";
import {
	draftSlice,
	dropPenUpgrades,
	findFacility,
	findLevel,
	findPen,
	findRecipe,
	listFailures,
} from "./draft.js";

describe("R21 penSize", () => {
	it.each([
		["no animals", "animals", 0],
		["a trough of 2 portions at the start (MUST-02.5)", "troughCapacity", 2],
	] as const)("rejects a pen with %s", (_name, field, value) => {
		const content = dropPenUpgrades(draftSlice());
		findPen(content, "chickenPen")[field] = value;

		expect(listFailures(content)).toEqual([["penSize", `pens[0].${field}`]]);
	});
});

describe("R22 penGoods", () => {
	it.each([
		["eats a crop", { feed: "wheat", product: "egg" }, "pens[2].feed"],
		["produces a crop", { feed: "chickenFeed", product: "wheat" }, "pens[2].product"],
	])("rejects a pen that %s, which storage/ would send to the silo (#86)", (_name, goods, path) => {
		const content = dropPenUpgrades(draftSlice());
		content.pens.push({
			...findPen(content, "chickenPen"),
			id: "duckPen",
			...goods,
		});
		findLevel(content, 3).pens.push("duckPen");

		expect(listFailures(content)).toEqual([["penGoods", path]]);
	});
});

describe("R23 animals", () => {
	it("rejects a slice with no chickens (MUST-02.1)", () => {
		const content = dropPenUpgrades(draftSlice());
		findPen(content, "chickenPen").id = "henHouse";
		findLevel(content, 2).pens = ["henHouse"];

		expect(listFailures(content)).toEqual([["animals", "pens"]]);
	});

	it("rejects chickens that eat something other than chicken feed (MUST-02.1)", () => {
		const content = draftSlice();
		findFacility(content, "feedMill").recipes["mash"] = {
			...findRecipe(content, "feedMill", "chickenFeed"),
			output: { good: "mash", amount: 2 },
		};
		findPen(content, "chickenPen").feed = "mash";

		expect(listFailures(content)).toEqual([["animals", "pens[0].feed"]]);
	});
});

describe("R23 animals, cows", () => {
	it("rejects content that names cow feed and milk but has no cows (MUST-02.1)", () => {
		const content = draftSlice();
		findPen(content, "cowPen").id = "byre";
		findLevel(content, 4).pens = ["byre"];

		expect(listFailures(content)).toEqual([["animals", "pens"]]);
	});

	it("rejects cows that eat chicken feed (MUST-02.1)", () => {
		const content = draftSlice();
		findPen(content, "cowPen").feed = "chickenFeed";

		expect(listFailures(content)).toEqual([["animals", "pens[1].feed"]]);
	});

	// Without milk, no route makes milk or the dairy's goods for their orders, or their inputs,
	// strawberry cake's cream among them.
	it("rejects cows that produce eggs (MUST-02.1)", () => {
		const content = draftSlice();
		findPen(content, "cowPen").product = "egg";

		expect(listFailures(content)).toEqual([
			["orderGoodProduced", "orderGoods[6].good"],
			["orderGoodProduced", "orderGoods[7].good"],
			["orderGoodProduced", "orderGoods[8].good"],
			["orderGoodProduced", "orderGoods[9].good"],
			["inputProduced", "facilities[1].recipes.strawberryCake.inputs[2].good"],
			["inputProduced", "facilities[2].recipes.cream.inputs[0].good"],
			["inputProduced", "facilities[2].recipes.butter.inputs[0].good"],
			["inputProduced", "facilities[2].recipes.cheese.inputs[0].good"],
			["animals", "pens[1].product"],
		]);
	});
});

describe("pen upgrades (MUST-05.5, 06.3; #862)", () => {
	it("finds no failure in rules version 2's content", () => {
		expect(listFailures(v2Content)).toEqual([]);
	});

	it("rejects a trough step that doesn't raise the capacity (penSize)", () => {
		const content = draftSlice();
		const trough = findPen(content, "chickenPen").upgrades?.trough ?? [];
		trough[1] = { price: 80, capacity: 2 };

		expect(listFailures(content)).toEqual([["penSize", "pens[0].upgrades.trough[1].capacity"]]);
	});

	it("rejects a step no Level lists, which is never reachable (listedSomewhere)", () => {
		const content = draftSlice();
		findLevel(content, 5).penUpgrades = [{ pen: "chickenPen", upgrade: "trough", step: 2 }];

		expect(listFailures(content)).toEqual([["listedSomewhere", "pens[0].upgrades.animals[1]"]]);
	});

	it("rejects a Level listing a step content doesn't have (unlockExists)", () => {
		const content = draftSlice();
		findLevel(content, 5).penUpgrades?.push({ pen: "chickenPen", upgrade: "animals", step: 3 });

		expect(listFailures(content)).toEqual([["unlockExists", "levels[4].penUpgrades[2]"]]);
	});

	it("rejects step 2 unlocked before step 1 (penUpgradeOrder)", () => {
		const content = draftSlice();
		findLevel(content, 3).penUpgrades?.push({ pen: "chickenPen", upgrade: "animals", step: 2 });
		findLevel(content, 5).penUpgrades = [{ pen: "chickenPen", upgrade: "trough", step: 2 }];

		expect(listFailures(content)).toEqual([["penUpgradeOrder", "levels[2].penUpgrades[1]"]]);
	});

	it("rejects a step unlocked before its pen (penUpgradeOrder)", () => {
		const content = draftSlice();
		findLevel(content, 3).penUpgrades = [];
		findLevel(content, 1).penUpgrades = [{ pen: "chickenPen", upgrade: "trough", step: 1 }];

		expect(listFailures(content)).toEqual([["penUpgradeOrder", "levels[0].penUpgrades[0]"]]);
	});
});
