// The content check's rules on crops and recipes (MUST-01, 03, 10.4; ADR-0003, sections 12 and
// 17).
import { fail } from "./failure.js";
import type { Content, ContentFailure } from "./index.js";
import { mapEarliestLevels, readUnlockLevels } from "./routes.js";

/** The dairy's goods: content naming any of them asks for MUST-03.1's whole dairy row (#860). */
const dairyGoods = ["milk", "cream", "butter", "cheese"] as const;

/**
 * MUST-03.1's eight recipes at their tiers (#861). The slice's (`needs: null`) are always required.
 * A later one is required once content names one of its `needs` goods (`listNamedGoods`): version
 * 1's content, frozen before corn and cows (#856), and version 2's, frozen before strawberries
 * (#926), still pass, as the check must on every version (ADR-0006, "Consequences"; #857, #859,
 * #860).
 */
const specRecipes = [
	{ facility: "feedMill", recipe: "chickenFeed", tier: 1, needs: null },
	{ facility: "feedMill", recipe: "cowFeed", tier: 2, needs: ["cowFeed"] },
	{ facility: "bakery", recipe: "bread", tier: 1, needs: null },
	{ facility: "bakery", recipe: "cookies", tier: 2, needs: null },
	{
		facility: "bakery",
		recipe: "strawberryCake",
		tier: 3,
		needs: ["strawberries", "strawberryCake"],
	},
	{ facility: "dairy", recipe: "cream", tier: 1, needs: dairyGoods },
	{ facility: "dairy", recipe: "butter", tier: 2, needs: dairyGoods },
	{ facility: "dairy", recipe: "cheese", tier: 3, needs: dairyGoods },
] as const;

/** R11 (#152): a harvest yields at least 1, or it would store a silo key with count 0. */
export function checkCrops(content: Content): ContentFailure[] {
	return Object.entries(content.crops).flatMap(([id, crop]) =>
		crop.baseYield >= 1
			? []
			: [
					fail(
						"cropYield",
						`crops.${id}.baseYield`,
						crop.baseYield,
						"a harvest yields at least 1 (#152).",
					),
				],
	);
}

/**
 * R14 (MUST-03.6, 10.4; #164, #189): every recipe input and every pen's feed is producible by some
 * route unlocked no later than the recipe (its facility's and tier's Level) or the pen.
 */
export function checkRoutes(content: Content): ContentFailure[] {
	const unlocks = readUnlockLevels(content);
	const earliest = mapEarliestLevels(content, unlocks);
	const isLate = (good: string, level: number): boolean => (earliest.get(good) ?? Infinity) > level;
	const why = (level: number): string =>
		`no route makes it by Level ${String(level)}, when it is needed (MUST-10.4).`;
	const recipes = content.facilities.flatMap((facility, i) =>
		Object.entries(facility.recipes).flatMap(([id, recipe]) => {
			const level = unlocks.recipe(facility, recipe);
			return level === null
				? []
				: recipe.inputs.flatMap(({ good }, k) =>
						isLate(good, level)
							? [
									fail(
										"inputProduced",
										`facilities[${String(i)}].recipes.${id}.inputs[${String(k)}].good`,
										good,
										why(level),
									),
								]
							: [],
					);
		}),
	);
	const pens = content.pens.flatMap((pen, i) => {
		const level = unlocks.pen(pen.id);
		return level !== null && isLate(pen.feed, level)
			? [fail("inputProduced", `pens[${String(i)}].feed`, pen.feed, why(level))]
			: [];
	});
	return [...recipes, ...pens];
}

/**
 * R15 (MUST-03.6): every crop and every animal product is an input to some recipe, and strawberry
 * cake needs goods from crops, from animals and from the dairy (#861). Content with no strawberry
 * cake, such as versions 1 and 2's, has no mix to check; R16 asks for the cake once strawberries are
 * named.
 */
export function checkGoodsUsed(content: Content): ContentFailure[] {
	const recipes = content.facilities.flatMap((facility) => Object.values(facility.recipes));
	const inputs = new Set(recipes.flatMap(({ inputs }) => inputs.map(({ good }) => good)));
	const crops = Object.keys(content.crops);
	const products = content.pens.map(({ product }) => product);
	const unused = [
		...crops.map((id) => [`crops.${id}`, id] as const),
		...products.map((good, i) => [`pens[${String(i)}].product`, good] as const),
	].flatMap(([path, good]) =>
		inputs.has(good)
			? []
			: [
					fail(
						"goodUsed",
						path,
						good,
						"every crop and animal product is an input to a recipe (MUST-03.6).",
					),
				],
	);
	const dairy = content.facilities.find(({ id }) => id === "dairy")?.recipes ?? {};
	// The dairy's outputs, not `dairyGoods`: milk comes from cows, so it is no dairy good here.
	const dairyOutputs = Object.values(dairy).map(({ output }) => output.good);
	const mixed = content.facilities.flatMap((facility, i) => {
		const goods = facility.recipes["strawberryCake"]?.inputs.map(({ good }) => good) ?? [];
		const takesAny = (kind: readonly string[]): boolean =>
			kind.some((good) => goods.includes(good));
		return goods.length === 0 || [crops, products, dairyOutputs].every(takesAny)
			? []
			: [
					fail(
						"goodUsed",
						`facilities[${String(i)}].recipes.strawberryCake.inputs`,
						goods,
						"strawberry cake needs goods from crops, from animals and from the dairy (MUST-03.6).",
					),
				];
	});
	return [...unused, ...mixed];
}

/**
 * R16 (MUST-03.1): each facility makes the spec's eight recipes at the spec's tiers: the feed mill
 * chicken feed at tier 1 and cow feed at tier 2 once content names cow feed (#857), the bakery
 * bread at tier 1, cookies at tier 2 and strawberry cake at tier 3 once content names strawberries
 * or the cake (#861), and the dairy cream at tier 1, butter at tier 2 and cheese at tier 3 once
 * content names a dairy good (#859, #860). A facility one of those needs is there, and a recipe
 * makes the good it is named for.
 */
export function checkSliceRecipes(content: Content): ContentFailure[] {
	const ids = content.facilities.map(({ id }) => id);
	const required = filterRequired(specRecipes, content);
	const missing = [...new Set(required.map(({ facility }) => facility))].flatMap((id) =>
		ids.includes(id)
			? []
			: [fail("sliceRecipes", "facilities", ids, `content has a ${id} (MUST-03.1; #72 D1).`)],
	);
	const recipes = required.flatMap((spec) => {
		const i = ids.indexOf(spec.facility);
		const facility = content.facilities[i];
		if (facility === undefined) return [];

		const at = `facilities[${String(i)}].recipes`;
		const recipe = facility.recipes[spec.recipe];
		if (recipe === undefined) {
			return [
				fail(
					"sliceRecipes",
					at,
					Object.keys(facility.recipes),
					`the ${spec.facility} makes ${spec.recipe} (MUST-03.1).`,
				),
			];
		}

		return [
			...(recipe.tier === spec.tier
				? []
				: [
						fail(
							"sliceRecipes",
							`${at}.${spec.recipe}.tier`,
							recipe.tier,
							`${spec.recipe} is a tier-${String(spec.tier)} recipe (MUST-03.1).`,
						),
					]),
			...(recipe.output.good === spec.recipe
				? []
				: [
						fail(
							"sliceRecipes",
							`${at}.${spec.recipe}.output.good`,
							recipe.output.good,
							`the ${spec.recipe} recipe makes ${spec.recipe}.`,
						),
					]),
		];
	});
	return [...missing, ...recipes];
}

/**
 * The spec rows content requires (R16, R23): a row with `needs: null` always, and a later one once
 * content names one of its `needs` goods (`listNamedGoods`), so every frozen version still passes
 * (ADR-0006, "Consequences").
 */
export function filterRequired<Spec extends { readonly needs: readonly string[] | null }>(
	specs: readonly Spec[],
	content: Content,
): Spec[] {
	const named = listNamedGoods(content);
	return specs.filter(({ needs }) => needs === null || needs.some((good) => named.has(good)));
}

/**
 * The goods content asks for or makes somewhere other than a recipe's output: crops, orders, recipe
 * inputs, pens' feed and products. A spec rule that waits for its good keys on this (R16, R23).
 */
function listNamedGoods(content: Content): ReadonlySet<string> {
	const recipes = content.facilities.flatMap((facility) => Object.values(facility.recipes));
	return new Set([
		...Object.keys(content.crops),
		...content.orderGoods.map(({ good }) => good),
		...recipes.flatMap(({ inputs }) => inputs.map(({ good }) => good)),
		...content.pens.flatMap(({ feed, product }) => [feed, product]),
	]);
}
