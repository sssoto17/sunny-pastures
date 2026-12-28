// The property harness (ADR-0003, section 9, D10): MUST-01.2, MUST-02, MUST-04, MUST-14.1-14.7,
// idempotent advance and the JSON round trip, over the slice, the current rules version's
// content (#1429) and test content that reaches every Level, so generated farms run jobs (#84), keep chickens (#86) and trade on the
// order board (#87), with fast-check's fixed seed from the root config.
import fc from "fast-check";
import { afterAll, chai, describe, expect, inject, it, vi } from "vitest";

import { capacityOf, createSim, currentContent, sliceContent, stateHash } from "../../index.js";
import type {
	Action,
	Content,
	Crop,
	FarmState,
	GoodCount,
	Job,
	Order,
	OwnedFacility,
	OwnedPen,
	Sim,
} from "../../index.js";
import { assertSafeIntegers } from "../../state/index.js";
import { buildTimedActions, listActionTypes } from "../../state/tests/contentFarms.js";
import {
	delay,
	farmId,
	listEndTimes,
	play,
	reachMargin,
	replay,
	timedActions as sliceActions,
} from "../../state/tests/farms.js";
import type { Transition } from "../../state/tests/farms.js";
import { requireProvided } from "../../state/tests/provided.js";
import { listDrawFaults } from "./orderTerms.js";
import { ownedFacility } from "./ownedFacility.js";
import { richContent } from "./richContent.js";
import { readTerms } from "./terms.js";
import type { CapacityStep, Offer, Terms } from "./terms.js";

const params = requireProvided("fastCheck", inject("fastCheck"));
// #200: the timeout scales with the run count; Vitest resets it after this file.
vi.setConfig({ testTimeout: inject("propertyTimeout") });
// #357: D10 compares every farm of a run, so over the rich content it takes about half the
// property timeout on CI (median 8.0 s of 15 s over 48 runs) and timed out in 5 of them on slow
// runners (cut off at 15.0 to 15.6 s). Twice the timeout gives those runners about 2x without
// lowering the run count; it applies to both contents, as the test does.
// MUST-14.5's action check takes it too: median 9.5 s over 14 runs on 23 and 24 Dec 2026, and cut
// off at 15.0 to 16.1 s in 3 of them.
const slowPropertyTimeout = 2 * inject("propertyTimeout");

// #678: at 1,000 runs MUST-14.5 makes about 1.3 million expect calls a content, and it took 14.3 to
// 15.5 s of its 15 s on CI. Chai's proxy, which only turns a misspelt matcher into an error, cost
// about 1.6 µs of each call's 2.7. Every matcher here is a typed method call, so tsc still fails a
// misspelt one, called or not, and calling one that doesn't exist still throws. Restored after
// this file.
const isProxyUsedBefore = chai.config.useProxy;
chai.config.useProxy = false;
afterAll(() => {
	chai.config.useProxy = isProxyUsedBefore;
});

const { wheat } = sliceContent.crops;

/** The slice's numbers, for the reach tests over the slice's variants (terms.test.ts). */
const sliceTerms = readTerms(sliceContent);
const { levelAt } = sliceTerms;

/** The goods a store holds, in all. */
const sumCounts = (goods: Readonly<Record<string, number>>): number =>
	Object.values(goods).reduce((total, count) => total + count, 0);
/** The capacity steps bought: those the stored capacity has reached, none while it has none. */
const countSteps = (steps: readonly CapacityStep[], capacity = 0): number =>
	steps.filter((step) => step.capacity <= capacity).length;
/** The test content's egg XP: enough that collecting one egg crosses a Level (MUST-05.4). */
const richEggXp = 31;

/**
 * Test content where collecting eggs crosses Levels and fills the barn (#86): 9 XP a harvest
 * reaches the pen's Level in two harvests, 31 XP an egg crosses a Level with each collect, and a
 * 5-good barn fills with a feed job's 2 chicken feed and a few eggs.
 */
const eggContent: Content = {
	...sliceContent,
	start: { ...sliceContent.start, coins: 2_000 },
	silo: { capacity: 100_000 },
	barn: { capacity: 5 },
	crops: { wheat: { ...wheat, xp: 9 } },
	pens: sliceContent.pens.map((pen) => ({ ...pen, xp: richEggXp })),
};

/**
 * MUST-14.5 with no action between `from` and `to`: goods, XP, coins and queues change only by the
 * Collector's moves and the Loop's restarts, each in a facility that has it on (MUST-06.5, 06.6).
 * Walked one job finish at a time: only then are the jobs moved and restarted plain from the queues,
 * since a good can be both made and taken in between (cream, #1429). MUST-14.1 makes the walk the
 * same as one advance.
 */
function expectAutomated(sim: Sim, from: FarmState, to: FarmState, terms: Terms): void {
	let farm = from;
	let isChanged = from.facilities.some((owned) => owned?.jobs[0]?.status === "done");
	for (;;) {
		// Goods that waited for barn room move a ms after a change that made it (ADR-0003 §16).
		const next = Math.min(...listJobEnds(farm), isChanged ? farm.time + 1 : Infinity);
		if (next >= to.time) break;

		const stepped = sim.advance(farm, next);
		expectSteps(farm, stepped, terms);
		isChanged = stepped.facilities !== farm.facilities;
		farm = stepped;
	}
	expectSteps(farm, to, terms);
}

/** Whether an add-on is bought and not switched off, apart from the rules' own `isOn` (#1144). */
const isRunning = ({ addOns, enabled }: OwnedFacility, addOn: "loop" | "collector"): boolean =>
	addOns[addOn] && enabled?.[addOn] !== false;

const listJobEnds = (farm: FarmState): number[] =>
	farm.facilities.flatMap((owned) =>
		(owned?.jobs ?? []).flatMap((job) => (job.status === "running" ? [job.readyAt] : [])),
	);

/**
 * Whether no job finished and nothing the add-ons change did, by identity: true for most steps, and
 * one check in place of ten, since the count of `expect` calls sets this property's time (#678).
 */
const isUntouched = (from: FarmState, to: FarmState): boolean =>
	to.facilities.length === from.facilities.length &&
	to.facilities.every((owned, i) => owned === from.facilities[i]) &&
	listJobEnds(to).every((end) => end > to.time) &&
	(["silo", "barn", "xp", "coins"] as const).every((key) => to[key] === from[key]) &&
	to.streams.yields === from.streams.yields;

/** `expectAutomated` up to the first job finish after `from`: jobs move or restart once at most. */
function expectSteps(from: FarmState, to: FarmState, terms: Terms): void {
	if (isUntouched(from, to)) return;

	const made: GoodCount[] = [];
	const taken: GoodCount[] = [];
	let xp = 0;
	expect(to.facilities).toHaveLength(from.facilities.length);
	to.facilities.forEach((owned, i) => {
		const had = from.facilities[i] ?? null;
		if (had === null || owned === null) {
			expect(owned).toBe(had);
			return;
		}

		// A job kept is done, or still running to the finish it had; the Collector takes the oldest
		// done jobs, and the Loop adds running ones behind.
		const isLeft = (job: Job): boolean => job.status === "running" && job.readyAt > to.time;
		const isDone = (job: Job): boolean => job.status === "done";
		const kept = had.jobs.filter(isLeft).length + owned.jobs.filter(isDone).length;
		const moved = had.jobs.length - kept;
		const restarts = owned.jobs.length - kept;
		expect(moved).toBeGreaterThanOrEqual(0);
		if (moved > 0) expect(isRunning(had, "collector")).toBe(true);
		if (restarts > 0) expect(isRunning(had, "loop")).toBe(true);
		const looped = had.loopRecipe ?? had.lastRecipe ?? "";
		const recipe = terms.recipes.get(looped);
		for (const job of had.jobs.slice(0, moved)) {
			const collected = terms.recipes.get(job.recipe);
			if (collected !== undefined) made.push(collected.output);
			xp += collected?.xp ?? NaN;
		}
		const jobs = had.jobs
			.slice(moved)
			.map((job): Job => (isLeft(job) ? job : { status: "done", recipe: job.recipe }));
		for (let k = 0; k < restarts; k += 1) {
			taken.push(...(recipe?.inputs ?? []));
			const lastRecipe = k === 0 ? had.lastRecipe : looped;
			jobs.push(queueBehind({ jobs, tier: had.tier, lastRecipe }, looped, to.time, terms));
		}
		// Each restart ends the recipe's time at the facility's tier after the later of now and the
		// job before it (ADR-0006 §7; #85), and nothing else of the facility changes.
		expect(owned).toEqual({ ...had, jobs, lastRecipe: restarts > 0 ? looped : had.lastRecipe });
	});
	expect(storesOf(to)).toEqual(moveGoods(moveGoods(from, made, 1, terms), taken, -1, terms));
	expect(to.streams.yields).toBe(from.streams.yields);
	expect(to.xp).toBe(from.xp + xp);
	expect(to.coins).toBe(from.coins + terms.paidAt(to.xp) - terms.paidAt(from.xp));
}

/**
 * A job of `recipe` started at `at` behind the facility's jobs, taking the recipe's time at its tier
 * (MUST-03.3). The first job it ever starts takes the recipe's first time and is marked so, when the
 * recipe has one (#1439).
 */
function queueBehind(
	{ jobs, tier, lastRecipe }: Pick<OwnedFacility, "jobs" | "tier" | "lastRecipe">,
	recipe: string,
	at: number,
	terms: Terms,
): Job {
	const made = terms.recipes.get(recipe);
	const last = jobs[jobs.length - 1];
	const from = last?.status === "running" ? Math.max(at, last.readyAt) : at;
	const firstMs = lastRecipe === null ? (made?.firstMs ?? null) : null;
	const readyAt = from + (firstMs ?? made?.ms[tier - 1] ?? NaN);
	return { status: "running", recipe, readyAt, ...(firstMs === null ? {} : { isFirst: true }) };
}

/** What `action`, on a facility, did to it alone: the parts of the farm the add-ons would run on. */
function writeAddOnAction(farm: FarmState, action: Action, terms: Terms): FarmState | null {
	if (!("facility" in action)) return null;
	const owned = farm.facilities[action.facility] ?? null;
	if (owned === null) return null;

	const replace = (facility: OwnedFacility): FarmState["facilities"] =>
		farm.facilities.map((current, i) => (i === action.facility ? facility : current));
	const { addOns, enabled = addOns, lastRecipe } = owned;
	if (action.type === "setAddOn") {
		const set = { ...enabled, [action.addOn]: action.on };
		return { ...farm, facilities: replace({ ...owned, enabled: set }) };
	}
	if (action.type === "buyAddOn") {
		const bought = { ...owned, addOns: { ...addOns, [action.addOn]: true } };
		const loops = action.addOn === "loop" && lastRecipe !== null ? { loopRecipe: lastRecipe } : {};
		const switched = { ...bought, enabled: { ...enabled, [action.addOn]: true }, ...loops };
		return {
			...farm,
			coins: farm.coins - terms.addOns[action.addOn].price,
			facilities: replace(terms.isSwitched ? switched : bought),
		};
	}
	const isPick =
		action.type === "setLoop" ||
		(action.type === "startJob" && terms.isSwitched && isRunning(owned, "loop"));
	if (!isPick) return null;

	const jobs = listStarted(owned.jobs);
	const refunds = owned.jobs
		.slice(jobs.length)
		.flatMap(({ recipe }) => terms.recipes.get(recipe)?.inputs ?? []);
	return {
		...farm,
		...moveGoods(farm, refunds, 1, terms),
		facilities: replace({ ...owned, jobs, loopRecipe: action.recipe }),
	};
}

/** The jobs that stay when a Loop's recipe is picked: the done ones and the one that runs (#1144). */
function listStarted(jobs: readonly Job[]): readonly Job[] {
	const running = jobs.findIndex(({ status }) => status === "running");
	return running === -1 ? jobs : jobs.slice(0, running + 1);
}

/**
 * `action` alone on `farm`, already at `at`, without the automated steps apply runs after it:
 * applied with every add-on off, so nothing moves or restarts after it, then with the add-ons
 * back. An action that reads or sets the add-ons is written out instead (`writeAddOnAction`), and
 * `expectAutomated` from it to the real farm checks what was written.
 */
function actAlone(sim: Sim, farm: FarmState, action: Action, at: number, terms: Terms): FarmState {
	const written = writeAddOnAction(farm, action, terms);
	if (written !== null) return written;

	const off = { loop: false, collector: false };
	const without = farm.facilities.map((owned) => owned && { ...owned, addOns: off });
	const result = sim.apply({ ...farm, facilities: without }, action, at);
	if (!result.ok) throw new Error(`the action alone was refused: ${result.reason}`);

	const facilities = result.state.facilities.map((owned, i) => {
		const had = farm.facilities[i] ?? null;
		// One the action left alone is the farm's own object again, so checks can tell.
		return owned === without[i] ? had : owned && { ...owned, addOns: had?.addOns ?? off };
	});
	return { ...result.state, facilities };
}

/** The test content's cookies XP: from Level 4 (60 to 99 XP), one collect crosses Level 5. */
const cookieXp = 40;

/** `recipe` with the test content's cookies XP if it is the cookies. */
const setCookieXp = <Recipe extends { readonly xp: number }>(id: string, recipe: Recipe): Recipe =>
	id === "cookies" ? { ...recipe, xp: cookieXp } : recipe;

/**
 * Test content where farms bake cookies (#85): 12 XP a harvest reaches the bakery's tier 2 at
 * Level 4 in the start's six harvests (72 XP), and stays below Level 5 with the feed and eggs, so
 * collecting cookies crosses a Level (#197); a 12-good barn holds chicken feed, eggs and cookies
 * together.
 */
const cookieContent: Content = {
	...sliceContent,
	start: { ...sliceContent.start, coins: 2_000 },
	silo: { capacity: 100_000 },
	barn: { capacity: 12 },
	crops: { wheat: { ...wheat, xp: 12 } },
	facilities: sliceContent.facilities.map((facility) => ({
		...facility,
		recipes: Object.fromEntries(
			Object.entries(facility.recipes).map(([id, recipe]) => [id, setCookieXp(id, recipe)]),
		),
	})),
};

/** The open order in `slot` of a farm already advanced to an action's time: the one it acted on. */
const findOrder = (advanced: FarmState, slot: number): Order | null => {
	const found = advanced.board[slot];
	return found?.status === "open" ? found.order : null;
};

/** A planted crop's time, quicker at Level 1 (#1439), apart from the rules' own `growMsOf`. */
const growMsAt = (crop: Crop | undefined, isFirstLevel: boolean): number =>
	((isFirstLevel ? crop?.firstLevelGrowSeconds : null) ?? crop?.growSeconds ?? NaN) * 1000;

/** A time at or after the farm's, from the generated delays (never before: see 14.7). */
const addDelay = (farm: FarmState, wait: number): number => farm.time + Math.abs(wait);

/** The portions in a pen: in its trough, eaten or waiting as products. */
const countPortions = (pen: OwnedPen | null): number =>
	pen === null
		? 0
		: pen.trough +
			pen.products +
			pen.animals.filter((animal) => animal.status === "producing").length;

/** `goods` with `change` more of `good`, keyed as the stores are: no key at 0 (state/). */
const changeGood = (goods: FarmState["barn"], good: string, change: number): FarmState["barn"] => {
	const count = (goods[good] ?? 0) + change;
	const others = Object.entries(goods).filter(([key]) => key !== good);
	return Object.fromEntries(count > 0 ? [...others, [good, count]] : others);
};

type Stores = Pick<FarmState, "silo" | "barn">;

const storesOf = ({ silo, barn }: FarmState): Stores => ({ silo, barn });

/**
 * The silo and the barn of `farm` with each of `goods` moved in (`sign` 1) or out (-1): crops are
 * the silo's, and every other good is the barn's (MUST-06.4).
 */
const moveGoods = (
	farm: Stores,
	goods: readonly GoodCount[],
	sign: 1 | -1,
	terms: Terms,
): Stores => {
	let { silo, barn } = farm;
	for (const { good, amount } of goods) {
		if (Object.hasOwn(terms.crops, good)) silo = changeGood(silo, good, sign * amount);
		else barn = changeGood(barn, good, sign * amount);
	}
	return { silo, barn };
};

/** An accepted action alone, for the oracle: the farm it found, already at `at`, and left. */
interface Acted {
	readonly before: FarmState;
	readonly after: FarmState;
	/** `after` with the automated steps apply runs behind it: the farm the player gets. */
	readonly settled: FarmState;
	readonly at: number;
	readonly terms: Terms;
}

/**
 * MUST-14.5's oracle: what each action type changes, and only that (Pattern: a dispatch table keyed
 * by action type, in place of one function with a branch per type; #1429). A type without an entry fails the build.
 */
type Oracle = {
	readonly [Type in Action["type"]]: (
		acted: Acted,
		action: Extract<Action, { readonly type: Type }>,
	) => void;
};

const oracle: Oracle = {
	plant: ({ before, after, at, terms }, { plot, crop }) => {
		const price = terms.crops[crop]?.seedPrice ?? NaN;
		expect(before.plots[plot]).toEqual({ status: "empty" });
		const isFirstLevel = terms.levelAt(before.xp) === 1;
		const readyAt = at + growMsAt(terms.crops[crop], isFirstLevel);
		expect(after.plots[plot]).toEqual({ status: "growing", crop, readyAt });
		// At Level 1 the plots of a crop that ripens together take the new plot's time (#1514).
		const isTogether = isFirstLevel && terms.crops[crop]?.firstLevelRipensTogether === true;
		const others = before.plots.map((other) =>
			isTogether && other.status === "growing" && other.crop === crop
				? { ...other, readyAt }
				: other,
		);
		expect(after.plots.filter((_plot, i) => i !== plot)).toEqual(
			others.filter((_plot, i) => i !== plot),
		);
		expect(after).toEqual({ ...before, coins: before.coins - price, plots: after.plots });
	},
	// A harvest gives its crop's yield, with or without the bonus, and its XP, with the level-up coins
	// of the Levels it reaches (MUST-01.3, 01.4, 05.4).
	harvest: (acted, { plot }) => {
		const { before, after, terms } = acted;
		const ripe = before.plots[plot];
		const id = ripe?.status === "ready" ? ripe.crop : "";
		const crop = terms.crops[id];
		const gained = (after.silo[id] ?? 0) - (before.silo[id] ?? 0);
		expect([crop?.baseYield, (crop?.baseYield ?? NaN) + (crop?.bonusYield ?? NaN)]).toContain(
			gained,
		);
		expect(storesOf(after)).toEqual({
			...storesOf(before),
			silo: changeGood(before.silo, id, gained),
		});
		expect(after.plots[plot]).toEqual({ status: "empty" });
		expectGained(acted, crop?.xp ?? NaN);
	},
	buyPlot: (acted, { plot }) => {
		const { before, after, terms } = acted;
		const extra = plot - (terms.mostPlots[0] ?? NaN);
		const level = terms.mostPlots.findIndex((most) => most > plot) + 1;
		expectBought(acted, { price: terms.plotPrices[extra] ?? NaN, level });
		expect(plot).toBe(before.plots.length);
		expect(after.plots).toEqual([...before.plots, { status: "empty" }]);
	},
	buyFacility: (acted, { facility }) => {
		expectBought(acted, acted.terms.tiers[facility]?.[0]);
		expect(acted.before.facilities[facility]).toBeNull();
		expect(acted.after.facilities[facility]).toEqual(ownedFacility());
	},
	// The next tier, for its price, once its Level is reached; nothing else changes, the jobs' stored
	// finishes included (MUST-06.2, 06.7).
	buyTier: (acted, { facility, tier }) => {
		const owned = acted.before.facilities[facility];
		expect(tier).toBe((owned?.tier ?? NaN) + 1);
		expectBought(acted, acted.terms.tiers[facility]?.[tier - 1]);
		expect(acted.after.facilities[facility]).toEqual({ ...owned, tier });
	},
	// The inputs leave storage, and the job ends the recipe's time (`queueBehind`) after the later of now
	// and the job before it (MUST-03.2, 03.3, 06.2). While the Loop is on it is a pick.
	startJob: (acted, { facility, recipe }) => {
		const { before, after, at, terms } = acted;
		const owned = before.facilities[facility] ?? null;
		if (terms.isSwitched && owned !== null && isRunning(owned, "loop")) {
			oracle.setLoop(acted, { type: "setLoop", facility, recipe });
			return;
		}

		const made = terms.recipes.get(recipe);
		const jobs = owned?.jobs ?? [];
		const tier = owned?.tier ?? NaN;
		expect(made?.facility).toBe(facility);
		expect(tier).toBeGreaterThanOrEqual(made?.tier ?? NaN);
		expect(jobs.length).toBeLessThan(terms.tiers[facility]?.[tier - 1]?.slots ?? NaN);
		expect(storesOf(after)).toEqual(moveGoods(before, made?.inputs ?? [], -1, terms));
		const job = queueBehind(owned ?? ownedFacility(), recipe, at, terms);
		expect(after.facilities[facility]).toEqual({
			...owned,
			jobs: [...jobs, job],
			lastRecipe: recipe,
		});
		expect(after.xp).toBe(before.xp);
		expect(after.coins).toBe(before.coins);
	},
	// The oldest job, done by the action's time, gives its goods to the barn and its XP (MUST-03.4,
	// 05.2, 05.4).
	collect: (acted, { facility }) => {
		const { before, after, terms } = acted;
		const owned = before.facilities[facility];
		const [job, ...jobs] = owned?.jobs ?? [];
		const made = terms.recipes.get(job?.recipe ?? "");
		expect(job?.status).toBe("done");
		expect(made?.facility).toBe(facility);
		expect(after.facilities[facility]).toEqual({ ...owned, jobs });
		expect(storesOf(after)).toEqual(moveGoods(before, made ? [made.output] : [], 1, terms));
		expectGained(acted, made?.xp ?? NaN);
	},
	// The real farm after each of the next three has what was bought, set or picked: `after` is written
	// out (`writeAddOnAction`), and `expectAutomated` finds only moves and restarts between the two.
	buyAddOn: (acted, { facility, addOn }) => {
		const [owned, bought] = [acted.before.facilities[facility], acted.settled.facilities[facility]];
		expectBought(acted, acted.terms.addOns[addOn]);
		expect(owned?.addOns[addOn]).toBe(false);
		expect(bought?.addOns).toEqual({ ...owned?.addOns, [addOn]: true });
		expect(bought && isRunning(bought, addOn)).toBe(true);
		expect([bought?.tier, bought?.lastRecipe]).toEqual([owned?.tier, owned?.lastRecipe]);
	},
	// Only the switch of an add-on the facility has moves, in content with switches (#1144).
	setAddOn: ({ before, after, settled, terms }, { facility, addOn, on: isSwitchedOn }) => {
		const [owned, set] = [before.facilities[facility], settled.facilities[facility]];
		expect(terms.isSwitched).toBe(true);
		expect(owned?.addOns[addOn]).toBe(true);
		expect(set?.addOns).toEqual(owned?.addOns);
		expect(set?.tier).toBe(owned?.tier);
		expect(set?.enabled).toEqual({ ...owned?.enabled, [addOn]: isSwitchedOn });
		expect({ ...after, facilities: before.facilities }).toEqual(before);
	},
	// A Loop that is on loops the picked recipe, one its facility makes at its tier (#1144).
	setLoop: ({ before, after, settled, terms }, { facility, recipe }) => {
		const owned = before.facilities[facility] ?? null;
		const made = terms.recipes.get(recipe);
		expect(terms.isSwitched).toBe(true);
		expect(owned !== null && isRunning(owned, "loop")).toBe(true);
		expect(made?.facility).toBe(facility);
		expect(owned?.tier).toBeGreaterThanOrEqual(made?.tier ?? NaN);
		expect(settled.facilities[facility]?.loopRecipe).toBe(recipe);
		expect(settled.facilities[facility]?.addOns).toEqual(owned?.addOns);
		expect(settled.facilities[facility]?.tier).toBe(owned?.tier);
		expect(after.xp).toBe(before.xp);
		expect(after.coins).toBe(before.coins);
	},
	// The order's goods leave storage, whole, and it pays its coins and XP with the level-up coins of
	// the Levels it reaches; its slot waits the delivered delay of the Level reached (MUST-04.4, 04.5,
	// 05.4).
	deliver: (acted, { slot }) => {
		const { before, after, at, terms } = acted;
		const order = findOrder(before, slot);
		expect(order).not.toBeNull();
		expect(storesOf(after)).toEqual(moveGoods(before, order?.goods ?? [], -1, terms));
		expectGained(acted, order?.xp ?? NaN, order?.coins ?? NaN);
		const others = (farm: FarmState): unknown[] =>
			farm.board.filter((_open, i) => i !== slot && i < before.board.length);
		expect(others(after)).toEqual(others(before));
		expect(after.board[slot]).toEqual({
			status: "empty",
			refillAt: at + (terms.deliveredMs[terms.levelAt(after.xp) - 1] ?? NaN),
		});
	},
	// Only the slot changes: it waits the discarded delay of the farm's Level (MUST-04.5).
	discard: ({ before, after, at, terms }, { slot }) => {
		expect(findOrder(before, slot)).not.toBeNull();
		const refillAt = at + (terms.discardedMs[terms.levelAt(before.xp) - 1] ?? NaN);
		const emptied = { status: "empty", refillAt };
		const board = before.board.map((current, i) => (i === slot ? emptied : current));
		expect(after).toEqual({ ...before, board });
	},
	// A gift moves exactly its goods, out as it is sent and in as it is claimed, and nothing else: no
	// coins, no XP (SHOULD-09.2, 09.3, #865).
	sendGift: ({ before, after, terms }, { goods }) => {
		expect(after).toEqual({ ...before, ...moveGoods(before, goods, -1, terms) });
	},
	claimGift: ({ before, after, terms }, { goods }) => {
		expect(after).toEqual({ ...before, ...moveGoods(before, goods, 1, terms) });
	},
	// A feeding fills the trough as far as the barn's feed goes: one portion into a one-portion trough
	// (MUST-02.2, 02.5), more into an upgraded one (MUST-06.3).
	feed: ({ before, after, terms }, { pen: i }) => {
		const [pen, rule] = [before.pens[i], terms.pens[i]];
		const feed = rule?.feed ?? "";
		const room = (pen?.troughCapacity ?? rule?.troughCapacity ?? NaN) - (pen?.trough ?? NaN);
		const filled = Math.min(room, before.barn[feed] ?? 0);
		expect(filled).toBeGreaterThan(0);
		expect(after.barn).toEqual(changeGood(before.barn, feed, -filled));
		expect(after.silo).toEqual(before.silo);
		expect(after.pens[i]?.products).toBe(pen?.products);
		expect(after.xp).toBe(before.xp);
		expect(after.coins).toBe(before.coins);
	},
	// Every product waiting at the action's time goes to the barn, or as many as it has room for in
	// content that collects what fits (#1566), for the content's XP each, with the level-up coins of
	// the Levels it reaches (MUST-02.4, 05.2, 05.4).
	collectProducts: (acted, { pen }) => {
		const { before, after, terms } = acted;
		const waiting = before.pens[pen]?.products ?? 0;
		const rule = terms.pens[pen];
		const held = Object.values(before.barn).reduce((sum, count) => sum + count, 0);
		const room = (before.barnCapacity ?? terms.stores.barn.capacity) - held;
		const moved = terms.collectsWhatFits ? Math.min(waiting, room) : waiting;
		expect(moved).toBeGreaterThan(0);
		expect(after.barn).toEqual(changeGood(before.barn, rule?.product ?? "", moved));
		expect(after.silo).toEqual(before.silo);
		expect(after.pens[pen]).toEqual({ ...before.pens[pen], products: waiting - moved });
		expectGained(acted, moved * (rule?.xp ?? NaN));
	},
	buyPen: (acted, { pen }) => {
		const rule = acted.terms.pens[pen];
		expectBought(acted, rule);
		expect(acted.before.pens[pen]).toBeNull();
		expect(acted.after.pens[pen]).toEqual({
			trough: 0,
			animals: Array.from({ length: rule?.animals ?? NaN }, () => ({ status: "idle" })),
			products: 0,
		});
	},
	// The next step, for its price, once its Level is reached: a larger trough or one more animal, and
	// every product in progress keeps its finish (MUST-06.3, 06.7).
	upgradeTrough: (acted, { pen: i }) => {
		const [pen, bought] = [acted.before.pens[i], acted.after.pens[i]];
		const steps = acted.terms.pens[i]?.troughSteps ?? [];
		const step = steps[countSteps(steps, pen?.troughCapacity)];
		expectBought(acted, step);
		expect(bought).toEqual({ ...pen, troughCapacity: step?.capacity });
	},
	addAnimal: (acted, { pen: i }) => {
		const [pen, bought] = [acted.before.pens[i], acted.after.pens[i]];
		const rule = acted.terms.pens[i];
		const had = pen?.animals.length ?? NaN;
		expectBought(acted, rule?.animalSteps[had - rule.animals]);
		expect(bought?.animals.slice(0, had)).toEqual(pen?.animals);
		expect(bought?.animals).toHaveLength(had + 1);
		expect(bought?.products).toBe(pen?.products);
	},
	// The store's next step, for its price, once its Level is reached (MUST-06.4).
	upgradeStorage: (acted, { store }) => {
		const [key, other] =
			store === "silo"
				? (["siloCapacity", "barnCapacity"] as const)
				: (["barnCapacity", "siloCapacity"] as const);
		const { steps } = acted.terms.stores[store];
		const step = steps[countSteps(steps, acted.before[key])];
		expectBought(acted, step);
		expect(acted.after[key]).toBe(step?.capacity);
		expect(acted.after[other]).toBe(acted.before[other]);
	},
};

/**
 * The farm the player gets is the action alone but for what the add-ons moved and restarted, and the
 * slots a Level they crossed adds: `actAlone` writes some farms itself, so this checks the real one.
 */
function expectSettled(after: FarmState, settled: FarmState): void {
	if (settled.plots !== after.plots) expect(settled.plots).toEqual(after.plots);
	if (settled.pens !== after.pens) expect(settled.pens).toEqual(after.pens);
	if (settled.board !== after.board) {
		expect(settled.board.slice(0, after.board.length)).toEqual(after.board);
	}
	expect(settled.siloCapacity).toBe(after.siloCapacity);
	expect(settled.barnCapacity).toBe(after.barnCapacity);
}

/** An action leaves the farm's time, and every plot, facility, pen, capacity and yield it doesn't name. */
function expectOthersKept(before: FarmState, after: FarmState, action: Action): void {
	const [plot, facility, pen] = [
		"plot" in action ? action.plot : null,
		"facility" in action ? action.facility : null,
		"pen" in action ? action.pen : null,
	];
	expect(after.time).toBe(before.time);
	// The same object needs no comparison: this runs on every action of every run (#678).
	if (after.plots !== before.plots) {
		expect(omitAt(after.plots, plot)).toEqual(omitAt(before.plots, plot));
	}
	if (after.facilities !== before.facilities) {
		expect(omitAt(after.facilities, facility)).toEqual(omitAt(before.facilities, facility));
	}
	if (after.pens !== before.pens) expect(omitAt(after.pens, pen)).toEqual(omitAt(before.pens, pen));
	if (action.type !== "harvest") expect(after.streams.yields).toBe(before.streams.yields);
	if (action.type === "upgradeStorage") return;

	expect(after.siloCapacity).toBe(before.siloCapacity);
	expect(after.barnCapacity).toBe(before.barnCapacity);
}

/** `list` without its entry at `index`; the same list for null. */
const omitAt = <T>(list: readonly T[], index: number | null): readonly T[] =>
	index === null ? list : list.filter((_entry, i) => i !== index);

/** A purchase costs its price once its Level is reached, and changes neither XP nor goods. */
function expectBought({ before, after, terms }: Acted, offer: Offer | undefined): void {
	expect(after.coins).toBe(before.coins - (offer?.price ?? NaN));
	expect(terms.levelAt(after.xp)).toBeGreaterThanOrEqual(offer?.level ?? NaN);
	expect(after.xp).toBe(before.xp);
	expect(after.silo).toEqual(before.silo);
	expect(after.barn).toEqual(before.barn);
}

/** The farm gained `xp`, and `coins` with the level-up coins of the Levels it reaches (MUST-05.4). */
function expectGained({ before, after, terms }: Acted, xp: number, coins = 0): void {
	expect(after.xp).toBe(before.xp + xp);
	expect(after.coins).toBe(before.coins + coins + terms.paidAt(after.xp) - terms.paidAt(before.xp));
}

/** The current rules version's content, the one players get, with runs built from it (#1429). */
const currentActions = buildTimedActions(currentContent);

/** Each content, with the runs generated for it. */
const contents: readonly (readonly [string, Content, typeof sliceActions])[] = [
	["the slice", sliceContent, sliceActions],
	["a farm that reaches every Level", richContent, sliceActions],
	["the current rules version", currentContent, currentActions],
];

describe.each(contents)("the sim's properties, over %s", (_name, content, timedActions) => {
	const sim = createSim(content);
	const { tiers } = readTerms(content);
	const crops = fc.constantFrom(...Object.keys(content.crops));

	it("MUST-01.2: a crop is ready exactly its grow time after planting, not a ms before", () => {
		fc.assert(
			fc.property(farmId, timedActions, delay, fc.nat(5), crops, (id, played, wait, plot, crop) => {
				const { final } = play(sim, id, played);
				const at = addDelay(final, wait);
				const result = sim.apply(final, { type: "plant", plot, crop }, at);
				fc.pre(result.ok);

				const isFirstLevel = result.state.xp < (content.levels[1]?.xp ?? NaN);
				const growMs = growMsAt(content.crops[crop], isFirstLevel);
				const harvest = { type: "harvest", plot } as const;
				expect(sim.apply(result.state, harvest, at + growMs - 1)).toEqual({
					ok: false,
					reason: `Plot ${String(plot + 1)} isn't ready to harvest.`,
				});
				const ripe = sim.apply(result.state, harvest, at + growMs);
				expect(ripe.ok || ripe.reason.startsWith("The silo has room")).toBe(true);
			}),
			params,
		);
	});

	it("MUST-14.1: advancing in two steps equals advancing in one", () => {
		fc.assert(
			fc.property(farmId, timedActions, delay, delay, (id, played, first, second) => {
				const { final } = play(sim, id, played);
				const t1 = addDelay(final, first);
				const t2 = t1 + Math.abs(second);

				expect(stateHash(sim.advance(sim.advance(final, t1), t2))).toBe(
					stateHash(sim.advance(final, t2)),
				);
			}),
			params,
		);
	});

	it("MUST-14.2: replaying from a serialized mid-run snapshot equals the uninterrupted run", () => {
		fc.assert(
			fc.property(farmId, timedActions, fc.nat(), fc.nat(), (id, played, cut, wait) => {
				const { farms, log, final } = play(sim, id, played);
				const at = cut % (log.length + 1);
				// farms has one more entry than log, so farms[at] always exists.
				const taken = farms[at] ?? final;
				// Advanced up to the next logged action, as a server snapshot after offline progress is.
				const until = log[at]?.at ?? taken.time + wait;
				const advanced = sim.advance(taken, taken.time + (wait % (until - taken.time + 1)));
				const snapshot = JSON.parse(JSON.stringify(advanced)) as FarmState;
				const replayed = replay(createSim(content), snapshot, log.slice(at));

				// A cut after the last action leaves the snapshot ahead of `final`: compare at one time.
				expect(stateHash(replayed)).toBe(stateHash(sim.advance(final, replayed.time)));
			}),
			params,
		);
	});

	it("MUST-14.3: two fresh sims give the same farm for the same id, actions and times", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				const { log, final } = play(sim, id, played);
				const other = createSim(content);

				expect(stateHash(replay(other, other.newFarm(id), log))).toBe(stateHash(final));
			}),
			params,
		);
	});

	it("MUST-14.6: a refused action leaves the farm unchanged", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				let farm = sim.newFarm(id);
				for (const { action, delay: wait } of played) {
					const before = JSON.stringify(farm);
					const result = sim.apply(farm, action, farm.time + wait);
					if (result.ok) {
						farm = result.state;
					} else {
						expect(result.reason).toMatch(/\.$/);
						expect(JSON.stringify(farm)).toBe(before);
					}
				}
			}),
			params,
		);
	});

	it("MUST-03.5, 06.2: a job is refused for a full queue exactly when it holds its tier's slots", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				let farm = sim.newFarm(id);
				for (const { action, delay: wait } of played) {
					const result = sim.apply(farm, action, farm.time + wait);
					if (result.ok) {
						farm = result.state;
					} else if (action.type === "startJob" && result.reason.includes("queue is full")) {
						const owned = farm.facilities[action.facility];
						expect(owned?.jobs.length).toBe(
							tiers[action.facility]?.[(owned?.tier ?? NaN) - 1]?.slots,
						);
					}
				}
			}),
			params,
		);
	});

	it("MUST-14.7: time never runs backwards, and an action before the farm's time is refused", () => {
		fc.assert(
			fc.property(
				farmId,
				timedActions,
				fc.integer({ min: 1, max: 2 ** 34 }),
				(id, played, back) => {
					const { log, transitions, final } = play(sim, id, played);
					for (const { at, before, after } of transitions) {
						expect(at).toBeGreaterThanOrEqual(before.time);
						expect(after.time).toBe(at);
					}
					// Refused for its time, not for another reason such as an occupied plot (#41, PR #156's
					// review), and never vacuous: a harvest always joins the log's actions, so an empty log
					// still checks one.
					const early = [...log.map(({ action }) => action), { type: "harvest", plot: 0 } as const];
					for (const action of early) {
						expect(sim.apply(final, action, final.time - back)).toEqual({
							ok: false,
							reason: expect.stringContaining("before the farm's time") as string,
						});
					}
				},
			),
			params,
		);
	});

	it("advance is idempotent, and a time before the farm's leaves it as it is (D7)", () => {
		fc.assert(
			fc.property(farmId, timedActions, delay, (id, played, wait) => {
				const { final } = play(sim, id, played);
				const to = addDelay(final, wait);
				const advanced = sim.advance(final, to);

				expect(sim.advance(advanced, to)).toBe(advanced);
				expect(sim.advance(advanced, to - 1)).toBe(advanced);
			}),
			params,
		);
	});

	it(
		"every farm survives a JSON round trip (D10)",
		() => {
			fc.assert(
				fc.property(farmId, timedActions, delay, (id, played, wait) => {
					const { farms, final } = play(sim, id, played);
					for (const farm of [...farms, sim.advance(final, addDelay(final, wait))]) {
						expect(JSON.parse(JSON.stringify(farm))).toEqual(farm);
					}
				}),
				params,
			);
		},
		slowPropertyTimeout,
	);
});

/** Checks every accepted action of the generated runs over `sim`, as a property. */
const checkTransitions = (
	sim: Sim,
	actions: typeof sliceActions,
	check: (transition: Transition) => void,
): void => {
	fc.assert(
		fc.property(farmId, actions, (id, played) => {
			for (const transition of play(sim, id, played).transitions) check(transition);
		}),
		params,
	);
};

/**
 * Plays the generated runs over `content` and counts the cases each run reaches: the keys `name`
 * gives a transition, and the keys `nameRefusal` gives a refusal's reason.
 */
const countReached = (
	content: Content,
	name: (transition: Transition) => readonly string[],
	nameRefusal: (reason: string) => readonly string[],
): ReadonlyMap<string, number> => {
	const sim = createSim(content);
	const counts = new Map<string, number>();
	for (const [id, played] of fc.sample(fc.tuple(farmId, sliceActions), params)) {
		const { transitions, refusals } = play(sim, id, played);
		const keys = [...transitions.flatMap(name), ...refusals.flatMap(nameRefusal)];
		for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return counts;
};

describe("the generated farms of the current rules version", () => {
	it("have every action type accepted, and every crop, pen and facility worked, so its properties aren't vacuous (#1429)", () => {
		const counts = new Map<string, number>();
		const sim = createSim(currentContent);
		for (const [id, played] of fc.sample(fc.tuple(farmId, currentActions), params)) {
			for (const { action } of play(sim, id, played).transitions) {
				const worked = listWorked(action);
				for (const key of [action.type, ...worked]) counts.set(key, (counts.get(key) ?? 0) + 1);
			}
		}

		for (const key of [
			...listActionTypes(currentContent),
			...Object.keys(currentContent.crops).map((crop) => `plant ${crop}`),
			...currentContent.pens.flatMap((_pen, i) => [
				`feed ${String(i)}`,
				`collectProducts ${String(i)}`,
			]),
			...currentContent.facilities.flatMap((_facility, i) => [
				`startJob ${String(i)}`,
				`collect ${String(i)}`,
			]),
		]) {
			expect(counts.get(key) ?? 0, key).toBeGreaterThanOrEqual(reachMargin(params.numRuns));
		}
	});
});

/** What an accepted action worked: the crop it planted, or the facility or pen it ran. */
function listWorked(action: Action): string[] {
	if (action.type === "plant") return [`plant ${action.crop}`];
	if (action.type === "feed" || action.type === "collectProducts") {
		return [`${action.type} ${String(action.pen)}`];
	}

	return "facility" in action ? [`${action.type} ${String(action.facility)}`] : [];
}

describe("the generated farms", () => {
	it("start and collect jobs, fill the barn, cross Levels by collecting and buy add-ons, so the job properties aren't vacuous (#84, #88)", () => {
		const counts = countReached(
			richContent,
			({ action, before, after }) => [
				...(action.type === "startJob" || action.type === "collect"
					? [`${action.type} ${String(action.facility)}`]
					: []),
				...(action.type === "buyAddOn" ? [`buyAddOn ${action.addOn}`] : []),
				...(action.type === "collect" && levelAt(after.xp) > levelAt(before.xp)
					? ["collect reaches a Level"]
					: []),
				...(levelAt(after.xp) - levelAt(before.xp) >= 2 ? ["one gain crosses two Levels"] : []),
			],
			(reason) => (reason.startsWith("The barn has room") ? ["barn full"] : []),
		);

		for (const key of [
			"startJob 0",
			"startJob 1",
			"collect 0",
			"collect 1",
			"collect reaches a Level",
			"one gain crosses two Levels",
			"barn full",
			"buyAddOn loop",
			"buyAddOn collector",
			"buyAddOn loop",
			"buyAddOn collector",
		]) {
			expect(counts.get(key) ?? 0, key).toBeGreaterThanOrEqual(reachMargin(params.numRuns));
		}
	});

	it("buy tiers 2 and 3 with jobs in the queue and fill it past tier 1's slots, so the tier properties aren't vacuous (#85)", () => {
		const counts = countReached(
			richContent,
			({ action, before, after }) => {
				if (action.type === "buyTier") {
					const jobs = before.facilities[action.facility]?.jobs ?? [];
					return [
						`buyTier ${String(action.tier)}`,
						...(jobs.some((job) => job.status === "running") ? ["buyTier with a job running"] : []),
					];
				}
				const queue = action.type === "startJob" ? after.facilities[action.facility] : null;
				return (queue?.jobs.length ?? 0) > (sliceTerms.tiers[0]?.[0]?.slots ?? NaN)
					? ["queue past tier 1's slots"]
					: [];
			},
			(reason) => (reason.includes("queue is full: 3 of 3") ? ["full at tier 2 or 3"] : []),
		);

		for (const key of [
			"buyTier 2",
			"buyTier 3",
			"buyTier with a job running",
			"queue past tier 1's slots",
			"full at tier 2 or 3",
		]) {
			expect(counts.get(key) ?? 0, key).toBeGreaterThanOrEqual(reachMargin(params.numRuns));
		}
	});

	it("upgrade troughs and add animals, are refused at the maximum and feed an upgraded trough, so the pen upgrade properties aren't vacuous (#862)", () => {
		const counts = countReached(
			richContent,
			({ action, before }) => [
				...(action.type === "upgradeTrough" || action.type === "addAnimal" ? [action.type] : []),
				...(action.type === "feed" && before.pens[0]?.troughCapacity !== undefined
					? ["feed an upgraded trough"]
					: []),
			],
			(reason) =>
				reason.endsWith("as large as it gets.") || reason.endsWith("as many animals as it can.")
					? ["at the maximum"]
					: [],
		);

		for (const key of ["upgradeTrough", "addAnimal", "feed an upgraded trough", "at the maximum"]) {
			expect(counts.get(key) ?? 0, key).toBeGreaterThanOrEqual(reachMargin(params.numRuns));
		}
	});

	it("upgrade the barn, are refused at its last step and fill it past the content's capacity, so the storage properties aren't vacuous (#866)", () => {
		const counts = countReached(
			richContent,
			({ action, before, after }) => [
				...(action.type === "upgradeStorage" && after.barnCapacity !== before.barnCapacity
					? ["upgradeStorage"]
					: []),
				...(sumCounts(after.barn) > richContent.barn.capacity
					? ["past the content's capacity"]
					: []),
			],
			(reason) => (reason === "The barn holds as much as it can." ? ["at the last step"] : []),
		);

		for (const key of ["upgradeStorage", "at the last step", "past the content's capacity"]) {
			expect(counts.get(key) ?? 0, key).toBeGreaterThanOrEqual(reachMargin(params.numRuns));
		}
	});

	it("bake cookies with eggs at bakery tier 2, are refused at tier 1, and collect them across a Level, so the cookie branches aren't vacuous (#85, #197)", () => {
		const cookieSim = createSim(cookieContent);
		const counts = countReached(
			cookieContent,
			({ action, at, before, after }) => {
				// The farm as the action finds it, after the steps up to its time: a Collector's moves
				// there gain XP too, so the Level the collect crosses is counted from this farm.
				const advanced = cookieSim.advance(before, at);
				const isCookieCollect =
					action.type === "collect" &&
					advanced.facilities[action.facility]?.jobs[0]?.recipe === "cookies";
				return [
					...(action.type === "startJob" && action.recipe === "cookies" ? ["cookies started"] : []),
					...((after.barn["cookies"] ?? 0) > (before.barn["cookies"] ?? 0)
						? ["cookies collected"]
						: []),
					...(isCookieCollect && levelAt(after.xp) > levelAt(advanced.xp)
						? ["cookie collect crosses a Level"]
						: []),
				];
			},
			(reason) =>
				reason === "The bakery makes cookies from tier 2, and it is at tier 1."
					? ["cookies refused at tier 1"]
					: [],
		);

		for (const key of [
			"cookies started",
			"cookies collected",
			"cookie collect crosses a Level",
			"cookies refused at tier 1",
		]) {
			expect(counts.get(key) ?? 0, key).toBeGreaterThanOrEqual(reachMargin(params.numRuns));
		}
	});

	it("keep chickens, fill the barn and cross Levels by collecting eggs, so the pen properties aren't vacuous (#86)", () => {
		const counts = countReached(
			eggContent,
			({ action, before, after }) => [
				...(["buyPen", "feed", "collectProducts"].includes(action.type) ? [action.type] : []),
				...(action.type === "collectProducts" && levelAt(after.xp) > levelAt(before.xp)
					? ["collectProducts reaches a Level"]
					: []),
			],
			(reason) =>
				reason.includes("collecting from the chickenPen") ? ["barn full on collectProducts"] : [],
		);

		for (const key of [
			"buyPen",
			"feed",
			"collectProducts",
			"collectProducts reaches a Level",
			"barn full on collectProducts",
		]) {
			expect(counts.get(key) ?? 0, key).toBeGreaterThanOrEqual(reachMargin(params.numRuns));
		}
	});
});

/**
 * Plays the generated runs over `content` and counts the order board's cases (#87): deliveries,
 * refusals for a short good, discards, refills after each, Levels and slots that a delivery's XP
 * reaches, orders drawn for a good the farm can't produce, and refills at the same time as another
 * kind's step.
 */
const countOrderCases = (content: Content): ReadonlyMap<string, number> => {
	const sim = createSim(content);
	const counts = new Map<string, number>();
	const count = (key: string): void => {
		counts.set(key, (counts.get(key) ?? 0) + 1);
	};
	for (const [id, played] of fc.sample(fc.tuple(farmId, sliceActions), params)) {
		const { transitions, refusals } = play(sim, id, played);
		for (const reason of refusals) {
			if (reason.startsWith("Delivering order")) count("deliver refused: a good short");
		}
		const emptiedBy = new Map<number, string>();
		for (const { action, at, before, after } of transitions) {
			const advanced = sim.advance(before, at);
			before.board.forEach((slot, i) => {
				if (slot.status !== "empty" || advanced.board[i]?.status !== "open") return;

				count(`refill after ${emptiedBy.get(i) ?? "?"}`);
				if (listEndTimes(before).includes(slot.refillAt)) {
					count("refill at the same time as another kind");
				}
			});
			if (action.type === "deliver" || action.type === "discard") {
				count(action.type);
				emptiedBy.set(action.slot, action.type);
			}
			if (action.type === "deliver" && levelAt(after.xp) > levelAt(before.xp)) {
				count("deliver reaches a Level");
			}
			if (action.type === "deliver" && after.board.length > before.board.length) {
				count("deliver opens a slot");
			}
			const stretched = after.board.filter(
				(slot) =>
					slot.status === "open" &&
					slot.order.goods.some(({ good }) => !sliceTerms.isProducible(after, good)),
			);
			if (stretched.length > 0) count("an open order asks for a good the farm can't produce");
		}
	}
	return counts;
};

describe("the generated farms' gifts", () => {
	it("send and claim, and are refused when short, for no room and for a good that isn't one, so the gift properties aren't vacuous (#865)", () => {
		const counts = new Map<string, number>();
		const count = (key: string): void => {
			counts.set(key, (counts.get(key) ?? 0) + 1);
		};
		for (const content of [sliceContent, richContent]) {
			const giftSim = createSim(content);
			fc.assert(
				fc.property(farmId, sliceActions, (id, played) => {
					const { transitions, refusals } = play(giftSim, id, played);
					for (const { action } of transitions) count(action.type);
					// The gifts' refusals, by the words that start them (gifts/).
					for (const reason of refusals) {
						for (const start of ["The gift needs", "the gift needs room", "A gift holds"]) {
							if (reason.includes(start)) count(start);
						}
					}
				}),
				params,
			);
		}

		for (const key of [
			"sendGift",
			"claimGift",
			"The gift needs",
			"the gift needs room",
			"A gift holds",
		]) {
			expect(counts.get(key) ?? 0, key).toBeGreaterThanOrEqual(reachMargin(params.numRuns));
		}
	});
});

describe("the generated farms on the order board", () => {
	it("deliver, are refused, discard, refill and cross Levels by delivering, so the order properties aren't vacuous (#87)", () => {
		const counts = countOrderCases(sliceContent);

		for (const key of [
			"deliver",
			"deliver refused: a good short",
			"discard",
			"refill after deliver",
			"refill after discard",
			"deliver reaches a Level",
			"deliver opens a slot",
			"an open order asks for a good the farm can't produce",
			"refill at the same time as another kind",
		]) {
			expect(counts.get(key) ?? 0, key).toBeGreaterThanOrEqual(reachMargin(params.numRuns));
		}
	});
});

describe.each([
	...contents,
	["a farm whose eggs cross Levels and fill the barn", eggContent, sliceActions],
	["a farm that bakes cookies", cookieContent, sliceActions],
] as const)("the Level, plot and pen properties, over %s", (_name, content, timedActions) => {
	const levelSim = createSim(content);
	const terms = readTerms(content);

	// The bounds are three properties, each with its own time limit: about 50 expect calls a farm took
	// one property over 15 s on slow CI runners (#1533).
	it("MUST-05.1, 14.4: coins, goods and plots stay within their bounds, as safe integers", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				for (const farm of play(levelSim, id, played).farms) {
					assertSafeIntegers(farm);
					expect(farm.coins).toBeGreaterThanOrEqual(0);
					expect(farm.plots.length).toBeLessThanOrEqual(
						terms.mostPlots[terms.levelAt(farm.xp) - 1] ?? 0,
					);
					// The stored capacity once a step is bought (#866), never more than the last step's.
					for (const [goods, capacity] of [
						[farm.silo, capacityOf(farm, "silo", content.silo)],
						[farm.barn, capacityOf(farm, "barn", content.barn)],
					] as const) {
						const counts = Object.values(goods);
						expect(counts.every((count) => count > 0)).toBe(true);
						expect(sumCounts(goods)).toBeLessThanOrEqual(capacity);
					}
				}
			}),
			params,
		);
	});

	it("MUST-05.1, 14.4: queues stay within their tier's slots, their jobs in order", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				for (const farm of play(levelSim, id, played).farms) {
					for (const [i, owned] of farm.facilities.entries()) {
						const tiers = terms.tiers[i] ?? [];
						const jobs = owned?.jobs ?? [];
						// The slots follow the tier, from 1 up to 3 (MUST-03.5, 06.2).
						const tier = owned?.tier ?? 1;
						expect(tier).toBeGreaterThanOrEqual(1);
						expect(tier).toBeLessThanOrEqual(tiers.length);
						expect(jobs.length).toBeLessThanOrEqual(tiers[tier - 1]?.slots ?? NaN);
						// Done jobs come first, and each running job finishes after the farm's time and
						// no sooner than the one before it (MUST-03.3).
						const ends = jobs.flatMap((job) => (job.status === "running" ? [job.readyAt] : []));
						expect(
							jobs.slice(0, jobs.length - ends.length).every((job) => job.status === "done"),
						).toBe(true);
						expect(ends.every((end, i) => end > farm.time && end >= (ends[i - 1] ?? end))).toBe(
							true,
						);
					}
				}
			}),
			params,
		);
	});

	it("MUST-05.1, 14.4: the pens' troughs, animals and products stay within their bounds", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				for (const farm of play(levelSim, id, played).farms) {
					expect(farm.pens).toHaveLength(terms.pens.length);
					for (const [i, rule] of terms.pens.entries()) {
						const pen = farm.pens[i];
						if (terms.levelAt(farm.xp) < rule.level) expect(pen).toBeNull();
						if (pen === null || pen === undefined) continue;

						// The trough's capacity is stored only once upgraded, and only at a step's (#862).
						const capacity = pen.troughCapacity ?? rule.troughCapacity;
						if (pen.troughCapacity !== undefined) {
							expect(rule.troughSteps.map((step) => step.capacity)).toContain(capacity);
						}
						expect(pen.trough).toBeGreaterThanOrEqual(0);
						expect(pen.trough).toBeLessThanOrEqual(capacity);
						expect(pen.products).toBeGreaterThanOrEqual(0);
						expect(pen.animals.length).toBeGreaterThanOrEqual(rule.animals);
						expect(pen.animals.length).toBeLessThanOrEqual(rule.animals + rule.animalSteps.length);
						for (const animal of pen.animals) {
							// MUST-02.3: no animal waits while the trough holds feed, and none is overdue.
							if (pen.trough > 0) expect(animal.status).toBe("producing");
							if (animal.status === "idle") continue;

							expect(animal.readyAt).toBeGreaterThan(farm.time);
							expect(animal.readyAt).toBeLessThanOrEqual(farm.time + rule.layMs);
						}
					}
				}
			}),
			params,
		);
	});

	it(
		"MUST-14.5: goods, coins and XP change only as each action type and the add-ons change them",
		() => {
			fc.assert(
				fc.property(farmId, timedActions, (id, played) => {
					for (const transition of play(levelSim, id, played).transitions) {
						const { action, at } = transition;
						// The automated steps up to the action's time, then the action alone (checked
						// below), then the steps it made due at its time, which apply runs after it.
						const before = levelSim.advance(transition.before, at);
						expectAutomated(levelSim, transition.before, before, terms);
						const after = actAlone(levelSim, before, action, at, terms);
						expectAutomated(levelSim, after, transition.after, terms);
						expectSettled(after, transition.after);
						if (action.type !== "deliver" && action.type !== "discard") {
							// Only delivering and discarding empty a slot; a Level crossed adds slots after it.
							expect(after.board.slice(0, before.board.length)).toEqual(before.board);
						}
						expectOthersKept(before, after, action);
						// The table's types tie each entry to its action, which indexing by type loses.
						const acted = { before, after, settled: transition.after, at, terms };
						oracle[action.type](acted, action as never);
					}
				}),
				params,
			);
		},
		slowPropertyTimeout,
	);

	it("MUST-14.5: a product is the portion its animal ate, so a pen's feed and products change only as the barn gains or loses them", () => {
		fc.assert(
			fc.property(farmId, timedActions, delay, (id, played, wait) => {
				const { transitions, final } = play(levelSim, id, played);
				const last = levelSim.advance(final, addDelay(final, wait));
				terms.pens.forEach(({ feed, product }, i) => {
					const inBarn = ({ barn }: FarmState): number => (barn[feed] ?? 0) + (barn[product] ?? 0);
					// Feeding and collecting only move portions between the barn and the pen. Every other
					// change of the barn's feed and products, by an action or an add-on, is pinned above.
					let made = 0;
					for (const { action, at, before, after } of transitions) {
						const advanced = levelSim.advance(before, at);
						const acted = actAlone(levelSim, advanced, action, at, terms);
						made += inBarn(advanced) - inBarn(before) + inBarn(after) - inBarn(acted);
						const isMove = action.type === "feed" || action.type === "collectProducts";
						if (!isMove || action.pen !== i) made += inBarn(acted) - inBarn(advanced);
						expect(inBarn(after) + countPortions(after.pens[i] ?? null)).toBe(made);
					}
					const portions = inBarn(last) + countPortions(last.pens[i] ?? null);
					expect(portions).toBe(made + inBarn(last) - inBarn(final));
				});
			}),
			params,
		);
	});

	it("MUST-03.3, 06.7: no action moves a stored job finish, a tier bought included", () => {
		checkTransitions(levelSim, timedActions, ({ action, at, before }) => {
			// The action alone: the Collector's moves after it take whole jobs, checked in MUST-14.5.
			const advanced = levelSim.advance(before, at);
			const after = actAlone(levelSim, advanced, action, at, terms);
			advanced.facilities.forEach((owned, facility) => {
				// Collecting takes the oldest job; every other job keeps its slot's order.
				const isCollected = action.type === "collect" && action.facility === facility;
				const kept = (owned?.jobs ?? []).slice(isCollected ? 1 : 0);
				const jobs = after.facilities[facility]?.jobs ?? [];
				// Picking the Loop's recipe gives back the jobs not started (#1144).
				const isPicked = "recipe" in action && after.facilities[facility]?.loopRecipe !== undefined;
				const stays = isPicked && jobs.length < kept.length ? listStarted(kept) : kept;
				expect(jobs.slice(0, stays.length)).toEqual(stays);
			});
		});
	});

	it("MUST-05.2, 05.3: XP and the Level never go down", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				const { farms } = play(levelSim, id, played);
				farms.slice(1).forEach((farm, i) => {
					const before = farms[i]?.xp ?? 0;
					expect(farm.xp).toBeGreaterThanOrEqual(before);
					expect(terms.levelAt(farm.xp)).toBeGreaterThanOrEqual(terms.levelAt(before));
				});
			}),
			params,
		);
	});

	it("MUST-05.4: over a run, each Level reached pays its level-up coins exactly once", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				const { log, transitions, final } = play(levelSim, id, played);
				const seeds = log.map(({ action }) =>
					action.type === "plant" ? (terms.crops[action.crop]?.seedPrice ?? NaN) : 0,
				);
				const earned = transitions.reduce(
					(total, { action, at, before }) =>
						total +
						(action.type === "deliver"
							? (findOrder(levelSim.advance(before, at), action.slot)?.coins ?? NaN)
							: 0),
					0,
				);
				const plots = final.plots.length - content.start.plots;
				const bought = [
					...final.facilities.flatMap((owned, i) => [
						...(terms.tiers[i] ?? []).slice(0, owned?.tier ?? 0),
						...(["loop", "collector"] as const)
							.filter((addOn) => owned?.addOns[addOn] === true)
							.map((addOn) => terms.addOns[addOn]),
					]),
					...terms.pens.flatMap((rule, i) => {
						const pen = final.pens[i] ?? null;
						if (pen === null) return [];

						const troughs = countSteps(rule.troughSteps, pen.troughCapacity);
						const animals = rule.animalSteps.slice(0, pen.animals.length - rule.animals);
						return [rule, ...rule.troughSteps.slice(0, troughs), ...animals];
					}),
					...(["silo", "barn"] as const).flatMap((store) => {
						const { steps } = terms.stores[store];
						return steps.slice(0, countSteps(steps, final[`${store}Capacity`]));
					}),
				];
				const prices = [...terms.plotPrices.slice(0, plots), ...bought.map(({ price }) => price)];
				const spent = [...seeds, ...prices].reduce((sum, price) => sum + price, 0);

				expect(final.coins).toBe(content.start.coins - spent + earned + terms.paidAt(final.xp));
			}),
			params,
		);
	});
	it("MUST-04.1, 04.2, 04.5, 04.6: the board has the Level's slots, each a valid order or refilling in time", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				for (const farm of play(levelSim, id, played).farms) {
					// MUST-04.1, 04.2: a slot per the Level's count, each open order asking for 1–3 different
					// goods unlocked at the farm's Level in set amounts, and each empty one refilling
					// within the longest delay, never overdue (MUST-04.5, 04.6).
					expect(farm.board).toHaveLength(terms.boardSlots[terms.levelAt(farm.xp) - 1] ?? NaN);
					const latest = farm.time + (terms.discardedMs[0] ?? NaN);
					const faults = farm.board.flatMap((slot) => {
						if (slot.status === "open") {
							return listDrawFaults(slot.order, terms.levelAt(farm.xp), terms.orders);
						}

						const isInTime = slot.refillAt > farm.time && slot.refillAt <= latest;
						return isInTime ? [] : [`refills at ${String(slot.refillAt)} ms`];
					});
					expect(faults).toEqual([]);
				}
			}),
			params,
		);
	});

	it("MUST-04.3: at most one open order asks for a good the farm can't produce", () => {
		fc.assert(
			fc.property(farmId, timedActions, delay, (id, played, wait) => {
				const { farms, final } = play(levelSim, id, played);
				for (const farm of [...farms, levelSim.advance(final, addDelay(final, wait))]) {
					const stretched = farm.board.filter(
						(slot) =>
							slot.status === "open" &&
							slot.order.goods.some(({ good }) => !terms.isProducible(farm, good)),
					);
					expect(stretched.length).toBeLessThanOrEqual(1);
				}
			}),
			params,
		);
	});

	it("MUST-04.2, D9: orders are drawn from the orders stream only, never from the yields stream", () => {
		fc.assert(
			fc.property(
				farmId,
				timedActions,
				delay,
				fc.nat({ max: 2 ** 32 - 1 }),
				(id, played, wait, yields) => {
					const { final } = play(levelSim, id, played);
					const to = addDelay(final, wait);
					const advanced = levelSim.advance(final, to);
					const otherYields = { ...final, streams: { ...final.streams, yields } };

					// No step draws from the yields stream, and the refills draw the same orders whatever it is.
					expect(advanced.streams.yields).toBe(final.streams.yields);
					expect(levelSim.advance(otherYields, to).board).toEqual(advanced.board);
				},
			),
			params,
		);
	});

	it("MUST-04.6, ADR-0006 section 7: an empty slot keeps its stored refill time, and refills at it", () => {
		fc.assert(
			fc.property(farmId, timedActions, delay, (id, played, wait) => {
				const { transitions, final } = play(levelSim, id, played);
				const later = addDelay(final, wait);
				const steps = [
					...transitions.map(({ at, before, after }) => ({ at, before, after })),
					{ at: later, before: final, after: levelSim.advance(final, later) },
				];
				for (const { at, before, after } of steps) {
					const advanced = levelSim.advance(before, at);
					before.board.forEach((slot, i) => {
						if (slot.status !== "empty") return;

						if (slot.refillAt > at) expect(after.board[i]).toEqual(slot);
						else expect(advanced.board[i]?.status).toBe("open");
					});
				}
			}),
			params,
		);
	});
});
