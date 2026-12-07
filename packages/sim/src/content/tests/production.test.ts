import { describe, expect, it } from "vitest";

import { sliceContent } from "../index.js";
import {
	draftSlice,
	dropPenUpgrades,
	findCrop,
	findFacility,
	findLevel,
	findRecipe,
	listFailures,
} from "./draft.js";

describe("R11 cropYield", () => {
	it("rejects a crop that can yield 0, which would store a silo key with count 0 (#152)", () => {
		const content = draftSlice();
		findCrop(content, "wheat").baseYield = 0;

		expect(listFailures(content)).toEqual([["cropYield", "crops.wheat.baseYield"]]);
	});
});

describe("R14 inputProduced", () => {
	it("rejects cookies before the eggs they need: chickens at Level 5, bakery tier 2 at 4 (#189)", () => {
		const content = dropPenUpgrades(draftSlice());
		findLevel(content, 2).pens = [];
		findLevel(content, 5).pens = ["chickenPen"];

		expect(listFailures(content)).toEqual([
			["inputProduced", "facilities[1].recipes.cookies.inputs[1].good"],
		]);
	});

	it("rejects a pen unlocked before its feed: the feed mill at Level 3, chickens at 2 (#86)", () => {
		const content = draftSlice();
		findLevel(content, 2).facilities = [];
		findLevel(content, 3).facilities.push("feedMill");

		expect(listFailures(content)).toEqual([["inputProduced", "pens[0].feed"]]);
	});

	it("accepts the route at the same Level as what needs it", () => {
		const content = dropPenUpgrades(draftSlice());
		findLevel(content, 2).pens = [];
		findLevel(content, 4).pens.push("chickenPen");

		expect(listFailures(content)).toEqual([]);
	});

	// Rye flour is made from Level 2, but rye only grows from Level 5, so bread (Level 3) waits two
	// steps down the chain: each recipe's Level is the latest of its inputs' (#89's review).
	it("rejects an input whose own input is late: rye at Level 5, rye flour, bread at Level 3", () => {
		const content = draftSlice();
		content.crops["rye"] = { ...findCrop(content, "wheat") };
		findLevel(content, 5).crops.push("rye");
		findFacility(content, "feedMill").recipes["ryeFlour"] = {
			tier: 1,
			inputs: [{ good: "rye", amount: 2 }],
			output: { good: "ryeFlour", amount: 2 },
			seconds: 60,
			xp: 1,
		};
		findRecipe(content, "bakery", "bread").inputs = [{ good: "ryeFlour", amount: 3 }];

		expect(listFailures(content)).toEqual([
			["inputProduced", "facilities[0].recipes.ryeFlour.inputs[0].good"],
			["inputProduced", "facilities[1].recipes.bread.inputs[0].good"],
		]);
	});

	// Chicken feed from eggs and eggs from chicken feed: a cycle with no route in, so neither good
	// is ever produced, though each has a producer.
	it("rejects a cycle with no route into it", () => {
		const content = draftSlice();
		findRecipe(content, "feedMill", "chickenFeed").inputs = [{ good: "egg", amount: 2 }];

		expect(listFailures(content)).toEqual([
			["orderGoodProduced", "orderGoods[1].good"],
			["orderGoodProduced", "orderGoods[2].good"],
			["inputProduced", "facilities[0].recipes.chickenFeed.inputs[0].good"],
			["inputProduced", "facilities[1].recipes.cookies.inputs[1].good"],
			["inputProduced", "facilities[1].recipes.strawberryCake.inputs[1].good"],
			["inputProduced", "pens[0].feed"],
		]);
	});

	it("accepts a cycle once a route leads into it", () => {
		const content = draftSlice();
		const chickenFeed = findRecipe(content, "feedMill", "chickenFeed");
		findFacility(content, "feedMill").recipes["feedFromWheat"] = {
			...chickenFeed,
		};
		chickenFeed.inputs = [{ good: "egg", amount: 2 }];

		expect(listFailures(content)).toEqual([]);
	});
});

describe("R15 goodUsed", () => {
	it("accepts version 2's strawberry cake: strawberries, eggs and cream (MUST-03.6)", () => {
		const goods = findRecipe(draftSlice(), "bakery", "strawberryCake").inputs.map(
			({ good }) => good,
		);

		expect(goods).toEqual(["strawberries", "egg", "cream"]);
		expect(listFailures(draftSlice())).toEqual([]);
	});

	it("rejects strawberry cake without a dairy good (MUST-03.6)", () => {
		const content = draftSlice();
		findRecipe(content, "bakery", "strawberryCake").inputs.pop();

		expect(listFailures(content)).toEqual([
			["goodUsed", "facilities[1].recipes.strawberryCake.inputs"],
		]);
	});

	// Cookies still take eggs, so only the cake's mix fails.
	it("rejects strawberry cake without an animal good (MUST-03.6)", () => {
		const content = draftSlice();
		findRecipe(content, "bakery", "strawberryCake").inputs.splice(1, 1);

		expect(listFailures(content)).toEqual([
			["goodUsed", "facilities[1].recipes.strawberryCake.inputs"],
		]);
	});

	// No other recipe takes strawberries, so they go unused too.
	it("rejects strawberry cake without a crop (MUST-03.6)", () => {
		const content = draftSlice();
		findRecipe(content, "bakery", "strawberryCake").inputs.shift();

		expect(listFailures(content)).toEqual([
			["goodUsed", "crops.strawberries"],
			["goodUsed", "facilities[1].recipes.strawberryCake.inputs"],
		]);
	});

	// Milk is the cows' product, not one of the dairy's goods.
	it("rejects strawberry cake whose only dairy-side good is milk (MUST-03.6)", () => {
		const content = draftSlice();
		findRecipe(content, "bakery", "strawberryCake").inputs[2] = { good: "milk", amount: 1 };

		expect(listFailures(content)).toEqual([
			["goodUsed", "facilities[1].recipes.strawberryCake.inputs"],
		]);
	});

	it("rejects a crop no recipe takes (MUST-03.6)", () => {
		const content = draftSlice();
		content.crops["rye"] = { ...findCrop(content, "wheat") };
		findLevel(content, 3).crops.push("rye");

		expect(listFailures(content)).toEqual([["goodUsed", "crops.rye"]]);
	});
});

describe("R16 sliceRecipes", () => {
	it("rejects cookies at bakery tier 3 (MUST-03.1)", () => {
		const content = draftSlice();
		findRecipe(content, "bakery", "cookies").tier = 3;

		expect(listFailures(content)).toEqual([["sliceRecipes", "facilities[1].recipes.cookies.tier"]]);
	});

	// Without the recipe, no route makes bread for its orders either (#87's O4).
	it("rejects a bakery with no bread (MUST-03.1)", () => {
		const content = draftSlice();
		delete findFacility(content, "bakery").recipes["bread"];

		expect(listFailures(content)).toEqual([
			["orderGoodProduced", "orderGoods[3].good"],
			["sliceRecipes", "facilities[1].recipes"],
		]);
	});

	// At tier 1 the recipe unlocks at Level 2, before corn at Level 3 (R14).
	it("rejects cow feed at feed mill tier 1 (MUST-03.1)", () => {
		const content = draftSlice();
		findRecipe(content, "feedMill", "cowFeed").tier = 1;

		expect(listFailures(content)).toEqual([
			["inputProduced", "facilities[0].recipes.cowFeed.inputs[0].good"],
			["sliceRecipes", "facilities[0].recipes.cowFeed.tier"],
		]);
	});

	// Without the recipe, no route makes cow feed, so none makes the cows' milk, the dairy's goods
	// or the cake's cream either, and no recipe takes corn.
	it("rejects a feed mill with no cow feed (MUST-03.1)", () => {
		const content = draftSlice();
		delete findFacility(content, "feedMill").recipes["cowFeed"];

		expect(listFailures(content)).toEqual([
			["orderGoodProduced", "orderGoods[5].good"],
			["orderGoodProduced", "orderGoods[6].good"],
			["orderGoodProduced", "orderGoods[7].good"],
			["orderGoodProduced", "orderGoods[8].good"],
			["orderGoodProduced", "orderGoods[9].good"],
			["inputProduced", "facilities[1].recipes.strawberryCake.inputs[2].good"],
			["inputProduced", "facilities[2].recipes.cream.inputs[0].good"],
			["inputProduced", "facilities[2].recipes.butter.inputs[0].good"],
			["inputProduced", "facilities[2].recipes.cheese.inputs[0].good"],
			["inputProduced", "pens[1].feed"],
			["goodUsed", "crops.corn"],
			["sliceRecipes", "facilities[0].recipes"],
		]);
	});

	// Version 1's case (#856): nothing names cow feed, milk or cream, so none of them is asked for.
	it("asks for no cow feed and no dairy from version 1's content, which never names them", () => {
		expect(listFailures(sliceContent)).toEqual([]);
	});

	// Tier 2 unlocks with tier 3 at Level 5, so butter's cream is still made in time.
	it("rejects cream at dairy tier 2 (MUST-03.1)", () => {
		const content = draftSlice();
		findRecipe(content, "dairy", "cream").tier = 2;

		expect(listFailures(content)).toEqual([["sliceRecipes", "facilities[2].recipes.cream.tier"]]);
	});

	// Without a cream recipe, no route makes cream for its orders, butter or strawberry cake, and
	// the cake takes no dairy good (R15).
	it("rejects a cream recipe that makes butter (MUST-03.1)", () => {
		const content = draftSlice();
		findRecipe(content, "dairy", "cream").output.good = "butter";

		expect(listFailures(content)).toEqual([
			["orderGoodProduced", "orderGoods[7].good"],
			["inputProduced", "facilities[1].recipes.strawberryCake.inputs[2].good"],
			["inputProduced", "facilities[2].recipes.butter.inputs[0].good"],
			["goodUsed", "facilities[1].recipes.strawberryCake.inputs"],
			["sliceRecipes", "facilities[2].recipes.cream.output.good"],
		]);
	});

	// Without cream, no route makes it for its orders, butter or strawberry cake, so none makes
	// butter either, and the cake takes no dairy good (R15).
	it("rejects a dairy with no cream (MUST-03.1)", () => {
		const content = draftSlice();
		delete findFacility(content, "dairy").recipes["cream"];

		expect(listFailures(content)).toEqual([
			["orderGoodProduced", "orderGoods[7].good"],
			["orderGoodProduced", "orderGoods[8].good"],
			["inputProduced", "facilities[1].recipes.strawberryCake.inputs[2].good"],
			["inputProduced", "facilities[2].recipes.butter.inputs[0].good"],
			["goodUsed", "facilities[1].recipes.strawberryCake.inputs"],
			["sliceRecipes", "facilities[2].recipes"],
		]);
	});

	it("rejects milk with no dairy (MUST-03.1)", () => {
		const content = draftSlice();
		content.facilities = content.facilities.filter(({ id }) => id !== "dairy");
		findLevel(content, 4).facilities = [];
		dropDairyTiers(content);

		expect(listFailures(content)).toEqual([
			["orderGoodProduced", "orderGoods[7].good"],
			["orderGoodProduced", "orderGoods[8].good"],
			["orderGoodProduced", "orderGoods[9].good"],
			["inputProduced", "facilities[1].recipes.strawberryCake.inputs[2].good"],
			["goodUsed", "pens[1].product"],
			["goodUsed", "facilities[1].recipes.strawberryCake.inputs"],
			["sliceRecipes", "facilities"],
		]);
	});

	// Milk alone asks for the dairy: with its goods named nowhere but the cake's cream, only the
	// dairy, its milk input and the cake's cream fail.
	it("rejects milk with no dairy when no order names a dairy good (MUST-03.1)", () => {
		const content = draftSlice();
		content.facilities = content.facilities.filter(({ id }) => id !== "dairy");
		content.orderGoods = content.orderGoods.filter(
			({ good }) => !["cream", "butter", "cheese"].includes(good),
		);
		findLevel(content, 4).facilities = [];
		findLevel(content, 4).orderGoods = ["milk"];
		findLevel(content, 5).orderGoods = [];
		dropDairyTiers(content);

		expect(listFailures(content)).toEqual([
			["inputProduced", "facilities[1].recipes.strawberryCake.inputs[2].good"],
			["goodUsed", "pens[1].product"],
			["goodUsed", "facilities[1].recipes.strawberryCake.inputs"],
			["sliceRecipes", "facilities"],
		]);
	});
});

describe("R16 sliceRecipes, the dairy's butter and cheese (#860)", () => {
	it("accepts version 2's dairy: cream at tier 1, butter at tier 2, cheese at tier 3", () => {
		const dairy = findFacility(draftSlice(), "dairy");

		expect(dairy.tiers).toHaveLength(2);
		expect(Object.entries(dairy.recipes).map(([id, { tier }]) => [id, tier])).toEqual([
			["cream", 1],
			["butter", 2],
			["cheese", 3],
		]);
		expect(listFailures(draftSlice())).toEqual([]);
	});

	it("rejects butter at dairy tier 3 (MUST-03.1)", () => {
		const content = draftSlice();
		findRecipe(content, "dairy", "butter").tier = 3;

		expect(listFailures(content)).toEqual([["sliceRecipes", "facilities[2].recipes.butter.tier"]]);
	});

	it("rejects cheese at dairy tier 2 (MUST-03.1)", () => {
		const content = draftSlice();
		findRecipe(content, "dairy", "cheese").tier = 2;

		expect(listFailures(content)).toEqual([["sliceRecipes", "facilities[2].recipes.cheese.tier"]]);
	});

	// The dairy row is asked for whole: milk alone names the dairy, so a dairy with no butter fails
	// even once no order names butter.
	it("rejects a dairy with no butter, even when nothing else names butter (MUST-03.1)", () => {
		const content = draftSlice();
		delete findFacility(content, "dairy").recipes["butter"];
		content.orderGoods = content.orderGoods.filter(({ good }) => good !== "butter");
		findLevel(content, 5).orderGoods = ["cheese"];

		expect(listFailures(content)).toEqual([["sliceRecipes", "facilities[2].recipes"]]);
	});

	it("rejects a cheese recipe that makes butter (MUST-03.1)", () => {
		const content = draftSlice();
		findRecipe(content, "dairy", "cheese").output.good = "butter";

		expect(listFailures(content)).toEqual([
			["orderGoodProduced", "orderGoods[9].good"],
			["sliceRecipes", "facilities[2].recipes.cheese.output.good"],
		]);
	});
});

// MUST-03.1's table in full: its eight recipes (the issue's "nine" counts one more than the spec
// lists), each required in version 2 and each held to its tier.
describe("R16 sliceRecipes, MUST-03.1's table (#861)", () => {
	const table = [
		["feedMill", "chickenFeed", 1],
		["feedMill", "cowFeed", 2],
		["bakery", "bread", 1],
		["bakery", "cookies", 2],
		["bakery", "strawberryCake", 3],
		["dairy", "cream", 1],
		["dairy", "butter", 2],
		["dairy", "cheese", 3],
	] as const;

	it.each(table)("rejects version 2 with no %s %s recipe", (facility, recipe) => {
		const content = draftSlice();
		const owner = findFacility(content, facility);
		owner.recipes = Object.fromEntries(
			Object.entries(owner.recipes).filter(([id]) => id !== recipe),
		);
		const i = content.facilities.findIndex(({ id }) => id === facility);

		expect(listFailures(content)).toContainEqual([
			"sliceRecipes",
			`facilities[${String(i)}].recipes`,
		]);
	});

	it.each(table)("rejects version 2's %s %s off its tier %i", (facility, recipe, tier) => {
		const content = draftSlice();
		findRecipe(content, facility, recipe).tier = tier === 1 ? 2 : tier - 1;
		const i = content.facilities.findIndex(({ id }) => id === facility);

		expect(listFailures(content)).toContainEqual([
			"sliceRecipes",
			`facilities[${String(i)}].recipes.${recipe}.tier`,
		]);
	});

	it("rejects strawberry cake at bakery tier 2, where cookies are (MUST-03.1)", () => {
		const content = draftSlice();
		findRecipe(content, "bakery", "strawberryCake").tier = 2;

		expect(listFailures(content)).toEqual([
			["sliceRecipes", "facilities[1].recipes.strawberryCake.tier"],
		]);
	});

	// Strawberries are a crop, so they name the cake even with the recipe gone, and go unused.
	it("rejects a bakery with no strawberry cake while strawberries grow (MUST-03.1)", () => {
		const content = draftSlice();
		delete findFacility(content, "bakery").recipes["strawberryCake"];

		expect(listFailures(content)).toEqual([
			["goodUsed", "crops.strawberries"],
			["sliceRecipes", "facilities[1].recipes"],
		]);
	});
});

describe("R16 sliceRecipes, without a bakery", () => {
	// Without the bakery, no route makes bread for its orders and no recipe takes eggs or
	// strawberries.
	it("rejects a slice with no bakery once, not once per recipe (#72 D1)", () => {
		const content = draftSlice();
		content.facilities = content.facilities.filter(({ id }) => id !== "bakery");
		findLevel(content, 3).facilities = [];
		findLevel(content, 4).tiers = [];
		findLevel(content, 5).tiers = findLevel(content, 5).tiers.filter(
			({ facility }) => facility !== "bakery",
		);

		expect(listFailures(content)).toEqual([
			["orderGoodProduced", "orderGoods[3].good"],
			["goodUsed", "crops.strawberries"],
			["goodUsed", "pens[0].product"],
			["sliceRecipes", "facilities"],
		]);
	});
});

/** Takes the dairy's tiers off Level 5, for a draft with no dairy to unlock them for. */
function dropDairyTiers(content: ReturnType<typeof draftSlice>): void {
	findLevel(content, 5).tiers = findLevel(content, 5).tiers.filter(
		({ facility }) => facility !== "dairy",
	);
}
