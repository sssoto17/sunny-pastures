// The farm generator for any content (#1429), beside the slice's hand-tuned one (farms.ts): it reads
// the crops, recipes, pens, add-ons, tiers and order goods from the content it is given, so content
// a rules version adds is played without a change here. Pattern: Builder of fast-check arbitraries
// from content. Rejected: the steering policy (versions/tests/steer.ts), whose one farm a content
// takes about 900 actions, too many to play again in every generated run.
import fc from "fast-check";

import type { Action, Content } from "../../index.js";
import { delay, repeat } from "./farms.js";
import type { TimedAction } from "./farms.js";

/** Starts that fill the longest queue, and one more (refused: full, MUST-03.5). */
const mostStarts = 4;
/** The goods in one gift that `trade` claims: few, so a nearly full store still takes some. */
const shareSize = 2;
/** The most visits a run opens with, each some rounds of trading and then purchases. */
const mostVisits = 8;
/** The rounds a long visit trades before it buys: enough visits reach every kind of unlock (#1533). */
const longVisitRounds = 4;

/** `action` at the farm's time, or `wait` ms after it. */
const act = (action: Action, wait = 0): TimedAction => ({ action, delay: wait });

/** An index of a list of `length`, sometimes one out of its range. */
const indexUpTo = (length: number): fc.Arbitrary<number> =>
	fc.oneof(
		{ weight: 9, arbitrary: fc.nat({ max: length - 1 }) },
		{ weight: 1, arbitrary: fc.constantFrom(-1, length) },
	);

/** One of `ids`, sometimes one that isn't in content. */
const idOf = (ids: readonly string[]): fc.Arbitrary<string> =>
	fc.oneof(
		{ weight: 9, arbitrary: fc.constantFrom(...ids) },
		{ weight: 1, arbitrary: fc.constant("rye") },
	);

/**
 * One arbitrary for each action type. The mapped type makes a missing one a type error, so an action
 * added to the sim is generated before it builds.
 */
type ActionArbitraries = {
	readonly [Type in Action["type"]]: fc.Arbitrary<Extract<Action, { readonly type: Type }>>;
};

function buildActions(content: Content): ActionArbitraries {
	const plot = indexUpTo(countPlots(content));
	const facility = indexUpTo(content.facilities.length);
	const pen = indexUpTo(content.pens.length);
	const slot = indexUpTo(content.levels.reduce((total, row) => total + row.orderSlots, 0));
	const recipe = idOf(content.facilities.flatMap(({ recipes }) => Object.keys(recipes)));
	const addOn = fc.constantFrom("loop" as const, "collector" as const);
	const goods = fc.array(
		fc.record({
			good: idOf([...Object.keys(content.crops), ...listMade(content)]),
			amount: fc.oneof(
				{ weight: 6, arbitrary: fc.integer({ min: 1, max: 4 }) },
				{ weight: 1, arbitrary: fc.constantFrom(0, content.barn.capacity + 1) },
			),
		}),
		{ maxLength: 2 },
	);
	const type = <Type extends Action["type"]>(value: Type): fc.Arbitrary<Type> => fc.constant(value);
	return {
		plant: fc.record({ type: type("plant"), plot, crop: idOf(Object.keys(content.crops)) }),
		harvest: fc.record({ type: type("harvest"), plot }),
		buyPlot: fc.record({ type: type("buyPlot"), plot }),
		buyFacility: fc.record({ type: type("buyFacility"), facility }),
		buyTier: fc.record({ type: type("buyTier"), facility, tier: fc.integer({ min: 1, max: 4 }) }),
		startJob: fc.record({ type: type("startJob"), facility, recipe }),
		collect: fc.record({ type: type("collect"), facility }),
		buyAddOn: fc.record({ type: type("buyAddOn"), facility, addOn }),
		setAddOn: fc.record({ type: type("setAddOn"), facility, addOn, on: fc.boolean() }),
		setLoop: fc.record({ type: type("setLoop"), facility, recipe }),
		buyPen: fc.record({ type: type("buyPen"), pen }),
		feed: fc.record({ type: type("feed"), pen }),
		collectProducts: fc.record({ type: type("collectProducts"), pen }),
		upgradeTrough: fc.record({ type: type("upgradeTrough"), pen }),
		addAnimal: fc.record({ type: type("addAnimal"), pen }),
		upgradeStorage: fc.record({
			type: type("upgradeStorage"),
			store: fc.constantFrom("silo" as const, "barn" as const),
		}),
		deliver: fc.record({ type: type("deliver"), slot }),
		discard: fc.record({ type: type("discard"), slot }),
		sendGift: fc.record({ type: type("sendGift"), goods }),
		claimGift: fc.record({ type: type("claimGift"), goods }),
	};
}

/**
 * Every action type the content accepts, as the generator's table names them: a plot can be bought
 * only where a Level unlocks one, which version 11's don't (#1533).
 */
export const listActionTypes = (content: Content): string[] =>
	Object.keys(buildActions(content)).filter(
		(type) => type !== "buyPlot" || countPlots(content) > content.start.plots,
	);

/** The plots a farm of the last Level can have. */
const countPlots = ({ start, levels }: Content): number =>
	levels.reduce((total, row) => total + row.plots, start.plots);

/** The goods the content's recipes and pens make. */
const listMade = ({ facilities, pens }: Content): string[] => [
	...facilities.flatMap(({ recipes }) => Object.values(recipes).map(({ output }) => output.good)),
	...pens.map(({ product }) => product),
];

/**
 * Making `good` from the field up, whatever the content makes it from: each crop it takes planted and
 * harvested, each recipe on the way started and collected and each pen fed and collected from, each
 * wait as long as the content's. A step the farm hasn't bought or unlocked, or has no goods
 * for, is refused and skipped (MUST-01, 02, 03).
 */
function make(content: Content, good: string): TimedAction[] {
	const crop = content.crops[good];
	if (crop !== undefined) {
		const plots = Array.from({ length: content.start.plots }, (_plot, plot) => plot);
		return [
			...plots.map((plot) => act({ type: "plant", plot, crop: good })),
			...plots.map((plot, i) =>
				act({ type: "harvest", plot }, i === 0 ? crop.growSeconds * 1000 : 0),
			),
		];
	}

	const pen = content.pens.findIndex(({ product }) => product === good);
	const rule = content.pens[pen];
	if (rule !== undefined) {
		return [
			...make(content, rule.feed),
			...repeat({ type: "feed", pen }, rule.animals),
			act({ type: "collectProducts", pen }, rule.seconds * 1000),
		];
	}

	return content.facilities.flatMap(({ recipes }, facility) =>
		Object.entries(recipes)
			.filter(([, { output }]) => output.good === good)
			.flatMap(([recipe, { inputs, seconds }]) => [
				...inputs.flatMap((input) => make(content, input.good)),
				...repeat({ type: "startJob", facility, recipe }, 2),
				act({ type: "collect", facility }, seconds * 1000),
				act({ type: "collect", facility }, seconds * 1000),
			]),
	);
}

/** Every purchase the content has, each at the farm's time, buildings first. */
function listPurchases(content: Content): TimedAction[] {
	const firstPlot = content.start.plots;
	return [
		...content.facilities.map((_facility, facility) => act({ type: "buyFacility", facility })),
		...content.pens.map((_pen, pen) => act({ type: "buyPen", pen })),
		...content.facilities.flatMap(({ tiers }, facility) =>
			tiers.map((_tier, i) => act({ type: "buyTier", facility, tier: i + 2 })),
		),
		...content.facilities.flatMap((_facility, facility) =>
			(["collector", "loop"] as const).map((addOn) => act({ type: "buyAddOn", facility, addOn })),
		),
		...content.pens.flatMap((_pen, pen) => [
			act({ type: "upgradeTrough", pen }),
			act({ type: "addAnimal", pen }),
		]),
		...(["silo", "barn"] as const).map((store) => act({ type: "upgradeStorage", store })),
		...Array.from({ length: countPlots(content) - firstPlot }, (_plot, i) =>
			act({ type: "buyPlot", plot: firstPlot + i }),
		),
	];
}

/**
 * Trading on gifts: a round waits for the slots to refill, claims the most an order asks of each of
 * the board's goods and delivers every order. The orders' coins and XP reach the Levels that unlock
 * the content's later goods in few actions (MUST-04.4, 05.4).
 */
function trade(content: Content): TimedAction[] {
	const slots = content.levels.reduce((total, row) => total + row.orderSlots, 0);
	const shares = listShares(content);
	const refillMs = Math.max(...content.levels.map((row) => row.refillSeconds.delivered)) * 1000;
	return [
		...Array.from({ length: Math.ceil(shares.length / shareSize) }, (_gift, i) =>
			act(
				{ type: "claimGift", goods: shares.slice(i * shareSize, (i + 1) * shareSize) },
				i === 0 ? refillMs : 0,
			),
		),
		...Array.from({ length: slots }, (_slot, slot) => act({ type: "deliver", slot })),
	];
}

/** The most an order asks of each good. */
const listShares = ({ orderGoods }: Content) =>
	orderGoods.map(({ good, max }) => ({ good, amount: max }));

/**
 * `rounds` of trading, after which the farm sends on the goods no order took: left in the stores,
 * they would leave no room for the next claims after a few rounds (#1533).
 */
function tradeRounds(content: Content, rounds: number): TimedAction[] {
	return [
		...Array.from({ length: rounds }, () => trade(content)).flat(),
		...listShares(content).map((share) => act({ type: "sendGift", goods: [share] })),
	];
}

/**
 * A plot of each crop sown, each pen fed once and each facility's first recipe started, after
 * gathering what the visit before left there.
 */
const tend = ({ crops, pens, facilities }: Content): TimedAction[] => [
	...Object.keys(crops).flatMap((crop, plot) => [
		act({ type: "harvest", plot }),
		act({ type: "plant", plot, crop }),
	]),
	...pens.flatMap(({ feed }, pen) => [
		act({ type: "collectProducts", pen }),
		act({ type: "claimGift", goods: [{ good: feed, amount: 1 }] }),
		act({ type: "feed", pen }),
	]),
	...facilities.flatMap(({ recipes }, facility) => [
		act({ type: "collect", facility }),
		...Object.entries(recipes)
			.slice(0, 1)
			.flatMap(([recipe, { inputs }]) => [
				act({ type: "claimGift", goods: inputs }),
				act({ type: "startJob", facility, recipe }),
			]),
	]),
];

/**
 * Switching one facility's add-ons (#1144): buy both, queue jobs, pick each recipe for its Loop in
 * turn with its inputs in store, so the Loop restarts it, wait, then switch each add-on off and on again.
 */
function switchAddOns(content: Content, facility: number, wait: number): TimedAction[] {
	const entries = Object.entries(content.facilities[facility]?.recipes ?? {});
	const recipes = entries.map(([recipe]) => recipe);
	const addOns = ["loop", "collector"] as const;
	return [
		act({ type: "buyFacility", facility }),
		...recipes.map((recipe) => act({ type: "startJob", facility, recipe })),
		...addOns.map((addOn) => act({ type: "buyAddOn", facility, addOn })),
		...entries.flatMap(([recipe, { inputs: goods }]) => [
			act({ type: "claimGift", goods }, wait),
			act({ type: "setLoop", facility, recipe }),
		]),
		...addOns.map((addOn) => act({ type: "setAddOn", facility, addOn, on: false })),
		act({ type: "collect", facility }, wait),
		...addOns.map((addOn) => act({ type: "setAddOn", facility, addOn, on: true }, wait)),
	];
}

/**
 * Cooking each recipe on gifts: claim its inputs, buy its facility up to the recipe's tier, start
 * jobs until its queue is full or its inputs are gone, and collect after a wait. It reaches the
 * recipes whose own chain (`make`) is too long for most runs.
 */
function listCooking(content: Content): ((wait: number) => TimedAction[])[] {
	return content.facilities.flatMap(({ recipes }, facility) =>
		Object.entries(recipes).map(([recipe, { inputs, tier, seconds }]) => (wait: number) => [
			act({ type: "buyFacility", facility }),
			...Array.from({ length: tier - 1 }, (_tier, i) =>
				act({ type: "buyTier", facility, tier: i + 2 }),
			),
			...inputs.map(({ good, amount }) =>
				act({ type: "claimGift", goods: [{ good, amount: amount * (mostStarts - 1) }] }),
			),
			...repeat({ type: "startJob", facility, recipe }, mostStarts),
			act({ type: "collect", facility }, seconds * 1000),
			act({ type: "collect", facility }, wait),
		]),
	);
}

/**
 * Runs that end with jobs of two facilities finishing on the same ms, their Collectors on and room in
 * the barn for one good (MUST-14.8): the shorter job starts later by the difference of their times,
 * and claims of halving amounts fill the barn whatever it held, before one good leaves it. Before
 * them the farm only trades, for the Levels and coins: a tier or a job bought on the way would move
 * the finishes apart. So each job is its facility's first, which may be shorter (#1439).
 */
export function buildTyingActions(content: Content): fc.Arbitrary<TimedAction[]> {
	const jobs = content.facilities.flatMap(({ recipes }, facility) =>
		Object.entries(recipes)
			.filter(([, { tier }]) => tier === 1)
			.map(([recipe, { inputs, seconds, firstJobSeconds = seconds }]) => ({
				facility,
				recipe,
				inputs,
				seconds: firstJobSeconds,
			})),
	);
	const pairs = jobs.flatMap((long) =>
		jobs
			.filter((short) => short.facility !== long.facility && short.seconds <= long.seconds)
			.map((short) => [long, short] as const),
	);
	const filler = content.pens[0]?.product ?? "";
	const visits = fc.integer({ min: mostVisits / 2, max: mostVisits });
	return fc
		.tuple(visits, fc.constantFrom(...pairs))
		.map(([count, [long, short]]) => [
			...Array.from({ length: count }, () => tradeRounds(content, longVisitRounds)).flat(),
			...[long, short].flatMap(({ facility, inputs }) => [
				act({ type: "buyFacility", facility }),
				act({ type: "buyAddOn", facility, addOn: "collector" }),
				act({ type: "claimGift", goods: inputs }),
			]),
			act({ type: "startJob", facility: long.facility, recipe: long.recipe }),
			act(
				{ type: "startJob", facility: short.facility, recipe: short.recipe },
				(long.seconds - short.seconds) * 1000,
			),
			...[64, 32, 16, 8, 4, 2, 1].map((amount) =>
				act({ type: "claimGift", goods: [{ good: filler, amount }] }),
			),
			act({ type: "sendGift", goods: [{ good: filler, amount: 1 }] }),
		]);
}

/** Runs of actions at times over `content`, played from a new farm as `timedActions` are. */
export function buildTimedActions(content: Content): fc.Arbitrary<TimedAction[]> {
	const actions = buildActions(content);
	const action: fc.Arbitrary<Action> = fc.oneof(...Object.values(actions));
	const facility = fc.nat({ max: content.facilities.length - 1 });
	const made = fc.constantFrom(...listMade(content));
	const cooking = fc.constantFrom(...listCooking(content));
	const purchases = fc.shuffledSubarray(listPurchases(content));
	const wait = delay.map(Math.abs);
	const chunk = fc.oneof(
		{ weight: 2, arbitrary: fc.array(fc.record({ action, delay }), { maxLength: 12 }) },
		{ weight: 3, arbitrary: made.map((good) => make(content, good)) },
		{ weight: 3, arbitrary: fc.tuple(cooking, wait).map(([cook, ms]) => cook(ms)) },
		{ weight: 2, arbitrary: purchases },
		{
			weight: 2,
			arbitrary: fc.tuple(facility, wait).map(([i, ms]) => switchAddOns(content, i, ms)),
		},
		{ weight: 2, arbitrary: fc.constant([...trade(content), act({ type: "discard", slot: 0 })]) },
		// A claim passed on, so a send is accepted whenever its claim was (SHOULD-09.2, 09.3).
		{
			weight: 1,
			arbitrary: actions.claimGift.map((claim) => [
				act(claim),
				act({ ...claim, type: "sendGift" }),
			]),
		},
	);
	// Most runs stay short and buy as soon as they can. One in eight trades on to the later Levels
	// and uses what it buys, since every run doing so would take the properties past their time limit.
	const visits = (
		minLength: number,
		maxLength: number,
		visit: (buys: TimedAction[]) => TimedAction[],
	) =>
		fc
			.array(purchases, { minLength, maxLength, size: "max" })
			.map((bought) => bought.flatMap(visit));
	const opening = fc.oneof(
		{ weight: 7, arbitrary: visits(0, mostVisits / 2, (buys) => [...trade(content), ...buys]) },
		{
			weight: 1,
			arbitrary: visits(mostVisits - 1, mostVisits, (buys) => [
				...tradeRounds(content, longVisitRounds),
				...buys,
				...tend(content),
			]),
		},
	);
	return fc
		.tuple(opening, fc.array(chunk, { maxLength: 8 }))
		.map(([first, chunks]) => [...first, ...chunks.flat()]);
}
