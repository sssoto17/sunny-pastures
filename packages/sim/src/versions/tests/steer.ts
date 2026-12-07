// A steered farm for the recorded logs (ADR-0006, section 10; #948): a player that works toward
// everything a content makes, so a recording reaches the features the generator's random runs
// don't (corn, cows, the dairy, tiers, pen upgrades). It reads its goals from the content, never
// from a version's ids, and only chooses actions: the real sim applies each one at a time it
// chooses, and the log keeps what the sim accepted. Every choice is a function of the farm, so the
// same content and farm id give the same log every time; the farm id seeds the sim's yield and
// order streams (ADR-0003, section 7).
// Pattern: a greedy policy (a priority list tried in order each turn), with the turns jumping from
// one automated step to the next. Rejected: steering the property harness's generator, which
// reaches a Level 4 farm about once in many seeds, and a hand-written script, which a later
// content change would leave unreachable (the admin's decision on #948).
import { findNextUpgrade, levelOf } from "../../index.js";
import type { Action, Content, FarmState, PenUpgrade, Recipe, Sim } from "../../index.js";
import { listEndTimes } from "../../state/tests/farms.js";
import type { Run, Transition } from "../../state/tests/farms.js";

/** A steered farm's accepted actions, and the farm after the last of them. */
export type SteeredRun = Pick<Run, "transitions" | "final">;

/** A turn's wait when no automated step is due: a minute. */
const idleMs = 60_000;
/** The farm gives up after this long, so a content it can't finish fails instead of looping. */
const limitMs = 30 * 24 * 3_600_000;
/** Coins a buy leaves, so the farm can always plant again. */
const reserve = 10;
/** The most of a good the farm keeps: no job or feeding starts once storage holds this many. */
const stockCap = 6;

/**
 * Plays `farmId` under `content` until it has planted every crop, collected every recipe, bought,
 * fed and collected from every pen and bought every pen upgrade step: the facilities and tiers come
 * with the recipes. Throws at once for a goal no Level unlocks, and for one it hasn't reached after
 * 30 days of farm time.
 */
export function steerFarm(sim: Sim, content: Content, farmId: string): SteeredRun {
	const locked = listLocked(content);
	if (locked.length > 0) {
		throw new Error(`The steered farm can't reach ${locked.join(", ")}, which no Level unlocks.`);
	}

	const goals = listGoals(content);
	const reached = new Set<string>();
	const transitions: Transition[] = [];
	let farm = sim.newFarm(farmId);
	const act = (action: Action, keep: (after: FarmState) => boolean = () => true): boolean => {
		const result = sim.apply(farm, action, farm.time);
		if (!result.ok || !keep(result.state)) return false;

		for (const goal of listReached(content, farm, action)) reached.add(goal);
		transitions.push({ action, at: farm.time, before: farm, after: result.state });
		farm = result.state;
		return true;
	};

	while (goals.some((goal) => !reached.has(goal))) {
		if (farm.time > limitMs) {
			const missing = goals.filter((goal) => !reached.has(goal));
			throw new Error(`The steered farm didn't reach ${missing.join(", ")}.`);
		}
		playTurn(content, () => farm, act, reached);
		farm = sim.advance(farm, findNextStep(farm));
	}
	return { transitions, final: farm };
}

type Act = (action: Action, keep?: (after: FarmState) => boolean) => boolean;

/** One turn at the farm's time: gather, deliver, plant, feed, start jobs, then buy. */
function playTurn(
	content: Content,
	read: () => FarmState,
	act: Act,
	reached: ReadonlySet<string>,
): void {
	read().plots.forEach((_plot, plot) => act({ type: "harvest", plot }));
	content.facilities.forEach((_facility, facility) => {
		while (act({ type: "collect", facility }));
	});
	content.pens.forEach(({ product }, pen) => {
		if (countOf(read(), product) < stockCap) act({ type: "collectProducts", pen });
	});
	read().board.forEach((_slot, slot) => act({ type: "deliver", slot }));
	read().plots.forEach((_plot, plot) => {
		const crop = chooseCrop(content, read());
		if (crop !== null) act({ type: "plant", plot, crop });
	});
	const wanted = listWanted(content, read(), reached);
	content.pens.forEach(({ product }, pen) => {
		if (wanted.has(product) && countOf(read(), product) < stockCap) act({ type: "feed", pen });
	});
	content.facilities.forEach((_facility, facility) => {
		for (;;) {
			const recipe = chooseRecipe(content, read(), facility, wanted, reached);
			if (recipe === null || !act({ type: "startJob", facility, recipe })) break;
		}
	});
	buyNext(content, read, act);
}

/** The unlocked crop the silo holds fewest of, the later in content on a tie. */
function chooseCrop(content: Content, farm: FarmState): string | null {
	const level = levelOf(farm.xp, content);
	const unlocked = content.levels.slice(0, level).flatMap(({ crops }) => crops);
	return unlocked.reduce<string | null>(
		(best, crop) => (best === null || countOf(farm, crop) <= countOf(farm, best) ? crop : best),
		null,
	);
}

/**
 * The goods the farm works toward: those its open orders ask for, the outputs of recipes and the
 * products of pens it hasn't reached yet, and everything that makes them, back to the crops. The
 * farm makes nothing else, so its storage doesn't fill with goods no order or goal takes.
 */
function listWanted(
	content: Content,
	farm: FarmState,
	reached: ReadonlySet<string>,
): ReadonlySet<string> {
	const recipes = content.facilities.flatMap(({ recipes: byId }) => Object.entries(byId));
	const wanted = new Set([
		...farm.board
			.flatMap((slot) => (slot.status === "open" ? slot.order.goods : []))
			.map(({ good }) => good),
		...recipes.filter(([id]) => !reached.has(`collect ${id}`)).map(([, { output }]) => output.good),
		...content.pens
			.filter((_pen, pen) => !reached.has(`collectProducts ${String(pen)}`))
			.map(({ product }) => product),
	]);
	// A Set visits the goods added while it is iterated, so this walks back to the crops.
	for (const good of wanted) {
		for (const [, { inputs, output }] of recipes) {
			if (output.good === good) for (const input of inputs) wanted.add(input.good);
		}
		for (const pen of content.pens) if (pen.product === good) wanted.add(pen.feed);
	}
	return wanted;
}

/**
 * The recipe `facility` starts next: of those its tier makes, whose inputs the farm holds and whose
 * output is wanted and not stocked, only those not yet collected while there are any, and the one
 * with the fewest of its output in storage first.
 */
function chooseRecipe(
	content: Content,
	farm: FarmState,
	facility: number,
	wanted: ReadonlySet<string>,
	reached: ReadonlySet<string>,
): string | null {
	const owned = farm.facilities[facility];
	const recipes = content.facilities[facility]?.recipes ?? {};
	if (owned === null || owned === undefined) return null;

	const made = Object.entries(recipes).filter(([, { tier }]) => tier <= owned.tier);
	const firsts = made.filter(([id]) => !reached.has(`collect ${id}`)).map(([, recipe]) => recipe);
	const startable = made.filter(
		([, recipe]) =>
			wanted.has(recipe.output.good) &&
			countOf(farm, recipe.output.good) < stockCap &&
			recipe.inputs.every(({ good, amount }) => countOf(farm, good) >= amount) &&
			firsts.every((first) => isLeftFor(farm, recipe, first)),
	);
	const rank = ([, { output }]: (typeof startable)[number]): number => countOf(farm, output.good);
	const [first] = startable.sort((a, b) => rank(a) - rank(b));
	return first?.[0] ?? null;
}

/**
 * Whether starting `recipe` leaves the inputs of `first`, a recipe not collected yet, or else
 * makes one of them: a cheaper recipe that takes the same good (cream and cheese both take milk)
 * would otherwise start first every time.
 */
function isLeftFor(farm: FarmState, recipe: Recipe, first: Recipe): boolean {
	if (recipe === first) return true;
	if (first.inputs.some(({ good }) => good === recipe.output.good)) return true;

	return first.inputs.every(({ good, amount }) => {
		const taken = recipe.inputs.find((input) => input.good === good)?.amount ?? 0;
		return taken === 0 || countOf(farm, good) - taken >= amount;
	});
}

/**
 * Buys what the farm's Level unlocks, in the Level table's order: facilities, pens, the tiers a
 * recipe needs and pen upgrade steps first, saving for the first it can't afford, then plots. A buy
 * that would leave fewer than `reserve` coins waits.
 */
function buyNext(content: Content, read: () => FarmState, act: Act): void {
	const level = levelOf(read().xp, content);
	const keep = (after: FarmState): boolean => after.coins >= reserve;
	for (const { action, isBought } of listBuys(content, level)) {
		if (isBought(read())) continue;
		if (!act(action, keep)) return;
	}
	while (act({ type: "buyPlot", plot: read().plots.length }, keep));
}

/** Something to buy, and whether a farm has it already. */
interface Buy {
	readonly action: Action;
	readonly isBought: (farm: FarmState) => boolean;
}

/** The facilities, pens, needed tiers and pen upgrade steps Levels 1 to `level` unlock, in order. */
function listBuys(content: Content, level: number): Buy[] {
	const findFacility = (id: string): number => content.facilities.findIndex((f) => f.id === id);
	const findPen = (id: string): number => content.pens.findIndex((p) => p.id === id);
	return content.levels.slice(0, level).flatMap((row): Buy[] => [
		...row.facilities.map(findFacility).map((facility): Buy => ({
			action: { type: "buyFacility", facility },
			isBought: (farm) => farm.facilities[facility] !== null,
		})),
		...row.pens.map(findPen).map((pen): Buy => ({
			action: { type: "buyPen", pen },
			isBought: (farm) => farm.pens[pen] !== null,
		})),
		...row.tiers
			.filter(({ facility, tier }) => isTierNeeded(content, facility, tier))
			.map(({ facility, tier }): Buy => {
				const index = findFacility(facility);
				return {
					action: { type: "buyTier", facility: index, tier },
					isBought: (farm) => (farm.facilities[index]?.tier ?? 0) >= tier,
				};
			}),
		...(row.penUpgrades ?? []).map(({ pen, upgrade, step }): Buy => {
			const index = findPen(pen);
			return {
				action: { type: upgrade === "trough" ? "upgradeTrough" : "addAnimal", pen: index },
				isBought: (farm) => countUpgrades(content, farm, index, upgrade) >= step,
			};
		}),
	]);
}

function isTierNeeded(content: Content, facility: string, tier: number): boolean {
	const recipes = content.facilities.find(({ id }) => id === facility)?.recipes ?? {};
	return Object.values(recipes).some((recipe) => recipe.tier >= tier);
}

/** The steps of `upgrade` the farm's pen has bought: 0 for a pen not bought. */
function countUpgrades(
	content: Content,
	farm: FarmState,
	pen: number,
	upgrade: PenUpgrade,
): number {
	const owned = farm.pens[pen];
	const rule = content.pens[pen];
	if (owned === null || owned === undefined || rule === undefined) return 0;

	const next = findNextUpgrade(rule, owned, upgrade);
	return next === null ? (rule.upgrades?.[upgrade].length ?? 0) : next.step - 1;
}

/**
 * The goals a content sets the steered farm: plant each crop, collect each recipe, and buy, feed
 * and collect from each pen, and buy each of its upgrade steps.
 */
function listGoals(content: Content): string[] {
	return [
		...Object.keys(content.crops).map((crop) => `plant ${crop}`),
		...content.facilities.flatMap(({ recipes }) =>
			Object.keys(recipes).map((id) => `collect ${id}`),
		),
		...content.pens.flatMap(({ upgrades }, pen) => [
			...["buyPen", "feed", "collectProducts"].map((type) => `${type} ${String(pen)}`),
			...(upgrades?.trough ?? []).map(
				(_step, i) => `upgradeTrough ${String(pen)} ${String(i + 1)}`,
			),
			...(upgrades?.animals ?? []).map((_step, i) => `addAnimal ${String(pen)} ${String(i + 1)}`),
		]),
	];
}

/**
 * The goals no Level unlocks: a crop, a recipe whose facility or tier (or a tier below it) no row
 * lists, a pen, or a pen upgrade step. The farm could only wait them out, 30 days of farm time.
 */
function listLocked(content: Content): string[] {
	const rows = content.levels;
	const unlocked = new Set([
		...rows.flatMap(({ crops }) => crops.map((crop) => `crop ${crop}`)),
		...rows.flatMap(({ facilities }) => facilities.map((id) => `${id} 1`)),
		...rows.flatMap(({ tiers }) =>
			tiers.map(({ facility, tier }) => `${facility} ${String(tier)}`),
		),
		...rows.flatMap(({ pens }) => pens.map((id) => `pen ${id}`)),
		...rows.flatMap(({ penUpgrades }) =>
			(penUpgrades ?? []).map(({ pen, upgrade, step }) => `${pen} ${upgrade} ${String(step)}`),
		),
	]);
	const isOpen = (facility: string, tier: number): boolean =>
		Array.from({ length: tier }, (_tier, i) => `${facility} ${String(i + 1)}`).every((key) =>
			unlocked.has(key),
		);
	return [
		...Object.keys(content.crops)
			.filter((crop) => !unlocked.has(`crop ${crop}`))
			.map((crop) => `plant ${crop}`),
		...content.facilities.flatMap(({ id, recipes }) =>
			Object.entries(recipes)
				.filter(([, { tier }]) => !isOpen(id, tier))
				.map(([recipe]) => `collect ${recipe}`),
		),
		...content.pens.flatMap(({ id, upgrades }, pen) => [
			...(unlocked.has(`pen ${id}`)
				? []
				: ["buyPen", "feed", "collectProducts"].map((type) => `${type} ${String(pen)}`)),
			...(["trough", "animals"] as const).flatMap((upgrade) =>
				(upgrades?.[upgrade] ?? []).flatMap((_step, i) =>
					unlocked.has(`${id} ${upgrade} ${String(i + 1)}`)
						? []
						: [
								`${upgrade === "trough" ? "upgradeTrough" : "addAnimal"} ${String(pen)} ${String(i + 1)}`,
							],
				),
			),
		]),
	];
}

/** The goals `action`, accepted on `farm`, reaches. */
function listReached(content: Content, farm: FarmState, action: Action): string[] {
	if (action.type === "plant") return [`plant ${action.crop}`];
	if (action.type === "collect") {
		const job = farm.facilities[action.facility]?.jobs[0];
		return job === undefined ? [] : [`collect ${job.recipe}`];
	}
	if (action.type === "buyPen" || action.type === "feed" || action.type === "collectProducts") {
		return [`${action.type} ${String(action.pen)}`];
	}
	if (action.type === "upgradeTrough" || action.type === "addAnimal") {
		const upgrade = action.type === "upgradeTrough" ? "trough" : "animals";
		const step = countUpgrades(content, farm, action.pen, upgrade) + 1;
		return [`${action.type} ${String(action.pen)} ${String(step)}`];
	}
	return [];
}

/** The time of the farm's next automated step, or a minute on when none is due. */
function findNextStep(farm: FarmState): number {
	const times = [
		...listEndTimes(farm),
		...farm.board.flatMap((slot) => (slot.status === "empty" ? [slot.refillAt] : [])),
	].filter((time) => time > farm.time);
	return times.length === 0 ? farm.time + idleMs : Math.min(...times);
}

/** A good's count in storage: each good has one store (MUST-06.4), so the other has no key for it. */
function countOf(farm: FarmState, good: string): number {
	return farm.silo[good] ?? farm.barn[good] ?? 0;
}
