// Facilities: buying them, and the jobs they run (MUST-03, MUST-05.6; ADR-0005, section 3; ADR-0003,
// section 12).
import { assertTime } from "../advance/index.js";
import type { AutomatedStep, StepSource } from "../advance/index.js";
import type { AddOn, Content, GoodCount } from "../content/index.js";
import { findOwned, findUnowned, replaceOwned } from "../owned/index.js";
import { firstListedLevels, gainXp, purchase } from "../progress/index.js";
import type { ProgressRules } from "../progress/index.js";
import { refuse } from "../state/index.js";
import type { Attempt, FarmState, Refused } from "../state/index.js";
import { put, take } from "../storage/index.js";
import type { StorageRules } from "../storage/index.js";

/** A bought facility (ADR-0003, section 5: owned facilities with their tier, add-ons and queue). */
export interface OwnedFacility {
	/** From 1 (`GLOSSARY.md`, "Tier"), raised one at a time by `buyTier` (MUST-06.2). */
	readonly tier: number;
	/** The queue, in the order the jobs started; a job's slot is its position (MUST-03.3, 03.5). */
	readonly jobs: readonly Job[];
	/**
	 * The recipe of the job started last, by hand or by the Loop, which the Loop starts again
	 * (MUST-06.5); null until a job starts. Stored, since the queue forgets it once collected.
	 */
	readonly lastRecipe: string | null;
	/** Whether the farm has bought each add-on for this facility; none when bought, since an add-on exists on the farm only once bought (MUST-05.6). */
	readonly addOns: Readonly<Record<AddOn, boolean>>;
	/**
	 * Whether each bought add-on is switched on (#1144), written by `buyAddOn` and `setAddOn` in
	 * content with `addOnSwitches`. Absent: every bought add-on is on, as before rules version 4
	 * (ADR-0006, section 8). Read it with `isOn`.
	 */
	readonly enabled?: Readonly<Record<AddOn, boolean>>;
	/**
	 * The recipe the Loop starts again, once picked (#1144). Absent: `lastRecipe`, as before rules
	 * version 4 and until a pick.
	 */
	readonly loopRecipe?: string;
}

/** One run of a recipe in a facility's queue (`GLOSSARY.md`, "Job"). */
export type Job =
	/**
	 * Finishes as an automated step at `readyAt`, in ms, stored when the job starts so a later
	 * rules version doesn't move it (ADR-0006, section 7; MUST-06.7).
	 */
	| {
			readonly status: "running";
			readonly recipe: string;
			readonly readyAt: number;
			/** Set on a facility's first job when it takes the recipe's `firstJobSeconds` (#1439). */
			readonly isFirst?: true;
	  }
	/** Its goods wait in the facility until collected (MUST-03.4). */
	| { readonly status: "done"; readonly recipe: string };

/** The actions on facilities (MUST-03). `facility` is an index in content order. */
export type FacilityAction =
	| { readonly type: "buyFacility"; readonly facility: number }
	| { readonly type: "startJob"; readonly facility: number; readonly recipe: string }
	/** Collects the oldest job, in the first slot, once it is done. */
	| { readonly type: "collect"; readonly facility: number }
	| { readonly type: "buyAddOn"; readonly facility: number; readonly addOn: AddOn }
	/** Switches a bought add-on on or off (#1144). */
	| {
			readonly type: "setAddOn";
			readonly facility: number;
			readonly addOn: AddOn;
			readonly on: boolean;
	  }
	/** Picks the recipe the facility's Loop loops (#1144). */
	| { readonly type: "setLoop"; readonly facility: number; readonly recipe: string }
	/** Buys `tier`, which must be the facility's next, so an action sent twice buys it once. */
	| { readonly type: "buyTier"; readonly facility: number; readonly tier: number };

/**
 * Applies a facility action (MUST-03), so `apply`'s dispatch stays one branch per feature. The
 * table's `satisfies` fails the build when a variant is missing.
 */
export function applyFacilityAction(
	farm: FarmState,
	action: FacilityAction,
	rules: FacilityRules,
): Attempt {
	switch (action.type) {
		case "buyFacility":
			return buyFacility(farm, action.facility, rules);
		case "startJob":
			return startJob(farm, action.facility, action.recipe, rules);
		case "collect":
			return collect(farm, action.facility, rules);
		case "buyAddOn":
			return buyAddOn(farm, action.facility, action.addOn, rules);
		case "setAddOn":
			return setAddOn(farm, action.facility, action.addOn, action.on, rules);
		case "setLoop":
			return setLoop(farm, action.facility, action.recipe, rules);
		case "buyTier":
			return buyTier(farm, action.facility, action.tier, rules);
	}
}

/** Whether `action` is a facility action, by its type. */
export function isFacilityAction<A extends { readonly type: string }>(
	action: A,
): action is A & FacilityAction {
	return Object.hasOwn(facilityActionTypes, action.type);
}

const facilityActionTypes = {
	buyFacility: true,
	startJob: true,
	collect: true,
	buyAddOn: true,
	setAddOn: true,
	setLoop: true,
	buyTier: true,
} as const satisfies Record<FacilityAction["type"], true>;

/** The facility rules for one content, prepared once in createSim. */
export interface FacilityRules {
	/** In content order. */
	readonly facilities: readonly FacilityRule[];
	readonly progress: ProgressRules;
	readonly storage: StorageRules;
	/** Each add-on's price and unlock Level, by add-on. */
	readonly addOns: ReadonlyMap<string, AddOnRule>;
	/** Content's `addOnSwitches`: add-ons switch on and off, and the Loop's recipe is picked. */
	readonly switches: boolean;
}

/**
 * Copies what the rules read: each facility's and tier's unlock Level, and each recipe's job time
 * at every tier in ms (D7), in whole seconds rounded down once here, the same on every engine (D16).
 */
export function prepareFacilityRules(
	content: Content,
	progress: ProgressRules,
	storage: StorageRules,
): FacilityRules {
	const facilityLevels = firstListedLevels(content, (level) => level.facilities);
	const tierLevels = firstListedLevels(content, (level) =>
		level.tiers.map(({ facility, tier }) => formatTierKey(facility, tier)),
	);
	const addOnLevels = firstListedLevels(content, (level) => level.addOns);
	const facilities = content.facilities.map((facility): FacilityRule => ({
		id: facility.id,
		price: facility.price,
		level: facilityLevels.get(facility.id) ?? null,
		tiers: [
			{ price: 0, level: null, slots: facility.slots },
			...facility.tiers.map(({ price, slots }, i) => ({
				price,
				level: tierLevels.get(formatTierKey(facility.id, i + 2)) ?? null,
				slots,
			})),
		],
		recipes: new Map(
			Object.entries(facility.recipes).map(([id, recipe]): [string, RecipeRule] => [
				id,
				{
					id,
					tier: recipe.tier,
					inputs: recipe.inputs.map(({ good, amount }) => ({ good, amount })),
					output: { good: recipe.output.good, amount: recipe.output.amount },
					ms: [1000, ...facility.tiers.map((tier) => tier.timePerMille)].map(
						(perMille) => Math.floor((recipe.seconds * perMille) / 1000) * 1000,
					),
					firstJobMs: recipe.firstJobSeconds === undefined ? null : recipe.firstJobSeconds * 1000,
					xp: recipe.xp,
				},
			]),
		),
	}));
	// A lookup by name, so the order of content's keys decides nothing (MUST-10.6).
	const addOns = new Map(
		Object.entries(content.addOns).map(([id, { price }]): [string, AddOnRule] => [
			id,
			{ name: addOnNames[id as AddOn], price, level: addOnLevels.get(id) ?? null },
		]),
	);
	return { facilities, progress, storage, addOns, switches: content.addOnSwitches === true };
}

/** One string per facility tier: JSON quotes the id, so no two tiers share one, whatever the id. */
function formatTierKey(facility: string, tier: number): string {
	return JSON.stringify([facility, tier]);
}

/** A new farm's facilities: none bought, one entry per content facility (MUST-05.6). */
export function newFacilities(rules: FacilityRules): readonly (OwnedFacility | null)[] {
	return rules.facilities.map(() => null);
}

/**
 * Buys a facility at tier 1 with an empty queue, once the farm's Level unlocks it, through the
 * purchase rule (spec decision 1, MUST-05.6). Refused if the farm already has it, so an action
 * sent twice buys it once.
 */
function buyFacility(farm: FarmState, index: number, rules: FacilityRules): Attempt {
	const facility = findUnowned(farm.facilities, rules.facilities, index, describeNoFacility);
	if ("refusal" in facility) return facility;

	const offer = { what: `The ${facility.id}`, level: facility.level, price: facility.price };
	const bought = purchase(farm, offer, rules.progress);
	if (!bought.ok) return bought;

	const facilityBought: OwnedFacility = {
		tier: 1,
		jobs: [],
		lastRecipe: null,
		addOns: { loop: false, collector: false },
	};
	return { ok: true, state: replaceFacility(bought.state, index, facilityBought) };
}

/**
 * Raises a bought facility to `tier`, its next, once the farm's Level unlocks it, through the
 * purchase rule (spec decision 1, MUST-06.2). Its jobs keep their stored finish times: only jobs
 * started after it take the new tier's time and slots (MUST-03.3, 06.7; ADR-0006, section 7).
 */
function buyTier(farm: FarmState, index: number, tier: number, rules: FacilityRules): Attempt {
	const found = findOwned(farm.facilities, rules.facilities, index, describeNoFacility);
	if ("refusal" in found) return found;

	const { rule: facility, owned } = found;
	if (!Number.isSafeInteger(tier)) return refuse("A tier is a whole number.", { kind: "unknown" });

	if (tier <= owned.tier) {
		return refuse(`The ${facility.id} is already at tier ${String(owned.tier)}.`, {
			kind: "bought",
		});
	}

	const highest = facility.tiers.length;
	if (tier > highest) {
		return refuse(
			`The ${facility.id} has no tier ${String(tier)}: its highest is ${String(highest)}.`,
			{ kind: "maxed" },
		);
	}
	if (tier > owned.tier + 1) {
		return refuse(
			`The ${facility.id} is at tier ${String(owned.tier)}, so the next tier it can buy is ${String(owned.tier + 1)}.`,
			{ kind: "order", what: "tier", next: owned.tier + 1 },
		);
	}

	const row = findTier(facility, facility.tiers, tier);
	const offer = {
		what: `The ${facility.id}'s tier ${String(tier)}`,
		level: row.level,
		price: row.price,
	};
	const bought = purchase(farm, offer, rules.progress);
	if (!bought.ok) return bought;

	return { ok: true, state: replaceFacility(bought.state, index, { ...owned, tier }) };
}

/**
 * Starts a job: needs the recipe at the facility's tier, a free queue slot at that tier and every
 * input in storage, which leaves storage now (MUST-03.2, 03.5). It finishes at the later of now
 * and the previous job's finish, plus the recipe's time at the facility's tier now, stored now
 * (MUST-03.3; ADR-0006, section 7), so a tier bought later never moves it (MUST-06.7). A
 * facility's first job may be shorter (`firstJobSeconds`, #1439). The recipe
 * becomes the facility's last, which its Loop starts again (MUST-06.5).
 */
function startJob(farm: FarmState, index: number, recipeId: string, rules: FacilityRules): Attempt {
	const found = findOwned(farm.facilities, rules.facilities, index, describeNoFacility);
	if ("refusal" in found) return found;

	// With the switches, a hand start while the Loop is on picks the Loop's recipe (#1144).
	if (rules.switches && isOn(found.owned, "loop")) return setLoop(farm, index, recipeId, rules);

	return queueJob(farm, index, recipeId, rules);
}

/** `startJob` without the pick: the Loop's restart queues through it too. */
function queueJob(farm: FarmState, index: number, recipeId: string, rules: FacilityRules): Attempt {
	const found = findOwned(farm.facilities, rules.facilities, index, describeNoFacility);
	if ("refusal" in found) return found;

	const { rule: facility, owned } = found;
	const recipe = findRecipe(facility, owned, recipeId);
	if ("refusal" in recipe) return recipe;

	const { slots } = findTier(facility, facility.tiers, owned.tier);
	if (owned.jobs.length >= slots) {
		return refuse(
			`The ${facility.id}'s queue is full: ${String(owned.jobs.length)} of ${String(slots)} slots.`,
			{ kind: "full", what: "queue" },
		);
	}

	const taken = take(farm, recipe.inputs, `Making ${recipe.id}`, rules.storage);
	if (!taken.ok) return taken;

	// MUST-03.3's "later of its start and the previous job's finish": apply advances the farm first,
	// so a job still running ends after the farm's time and a done one ended at or before it.
	const last = owned.jobs[owned.jobs.length - 1];
	const from = last?.status === "running" ? last.readyAt : farm.time;
	// `lastRecipe` is null until the facility's first job starts (#1439).
	const firstMs = owned.lastRecipe === null ? recipe.firstJobMs : null;
	const readyAt = from + (firstMs ?? findTier(facility, recipe.ms, owned.tier));
	assertTime(readyAt);
	const job: Job = {
		status: "running",
		recipe: recipe.id,
		readyAt,
		...(firstMs === null ? {} : { isFirst: true }),
	};
	const queued = { ...owned, jobs: [...owned.jobs, job], lastRecipe: recipe.id };
	return { ok: true, state: replaceFacility(taken.state, index, queued) };
}

/**
 * Collects the oldest job once it is done: its goods go to the barn, refused if they don't fit,
 * and it gives XP, with the level-up coins of any Level it reaches (MUST-03.4, 05.2, 05.4). The
 * jobs behind it move up a slot.
 */
function collect(farm: FarmState, index: number, rules: FacilityRules): Attempt {
	const found = findOwned(farm.facilities, rules.facilities, index, describeNoFacility);
	if ("refusal" in found) return found;

	const { rule: facility, owned } = found;
	if (owned.jobs[0]?.status !== "done") {
		return refuse(`The ${facility.id} has no finished job to collect.`, {
			kind: "nothingToCollect",
		});
	}

	return collectOldest(farm, index, owned, facility, rules);
}

/**
 * Buys an add-on for a bought facility, once the farm's Level unlocks it, through the purchase rule
 * (spec decision 1, MUST-05.6). Refused if the facility has it, so an action sent twice buys it
 * once. It works from the next automated step on: work already running keeps its finish time
 * (MUST-06.7).
 */
function buyAddOn(farm: FarmState, index: number, addOn: AddOn, rules: FacilityRules): Attempt {
	const found = findAddOn(farm, index, addOn, rules);
	if ("refusal" in found) return found;

	const { facility, owned, rule } = found;
	if (owned.addOns[addOn]) {
		return refuse(`The ${facility.id} already has a ${rule.name}.`, { kind: "bought" });
	}

	const offer = { what: `The ${facility.id}'s ${rule.name}`, level: rule.level, price: rule.price };
	const bought = purchase(farm, offer, rules.progress);
	if (!bought.ok) return bought;

	const equipped = { ...owned, addOns: { ...owned.addOns, [addOn]: true } };
	// With the switches, it starts on, and a Loop loops the recipe started last (#1144).
	const switched: OwnedFacility = rules.switches
		? {
				...equipped,
				enabled: { ...(owned.enabled ?? owned.addOns), [addOn]: true },
				...(addOn === "loop" && owned.lastRecipe !== null ? { loopRecipe: owned.lastRecipe } : {}),
			}
		: equipped;
	return { ok: true, state: replaceFacility(bought.state, index, switched) };
}

/**
 * Switches a bought add-on on or off (#1144). Off, the Loop starts nothing and Auto Collect
 * moves nothing: jobs finish and their goods wait, as without it. Refused in content without
 * `addOnSwitches`, where add-ons are always on (ADR-0006, section 8).
 */
function setAddOn(
	farm: FarmState,
	index: number,
	addOn: AddOn,
	isSwitchedOn: boolean,
	rules: FacilityRules,
): Attempt {
	if (!rules.switches) {
		return refuse("Add-ons can't be switched in this rules version.", { kind: "unknown" });
	}

	const found = findAddOn(farm, index, addOn, rules);
	if ("refusal" in found) return found;

	const { facility, owned, rule } = found;
	if (!owned.addOns[addOn]) {
		return refuse(`The ${facility.id} has no ${rule.name}.`, { kind: "notBought" });
	}

	const enabled = { ...(owned.enabled ?? owned.addOns), [addOn]: isSwitchedOn };
	return { ok: true, state: replaceFacility(farm, index, { ...owned, enabled }) };
}

/**
 * Picks the recipe the facility's Loop loops, which must be on (#1144). Jobs queued but not
 * started leave and give their inputs back, refused if they don't fit; the running job finishes,
 * and the Loop starts the picked recipe behind it.
 */
function setLoop(farm: FarmState, index: number, recipeId: string, rules: FacilityRules): Attempt {
	if (!rules.switches) {
		return refuse("The Loop's recipe can't be picked in this rules version.", { kind: "unknown" });
	}

	const found = findOwned(farm.facilities, rules.facilities, index, describeNoFacility);
	if ("refusal" in found) return found;

	const { rule: facility, owned } = found;
	if (!owned.addOns.loop) {
		return refuse(`The ${facility.id} has no Loop.`, { kind: "notBought" });
	}
	if (!isOn(owned, "loop")) return refuse(`The ${facility.id}'s Loop is off.`, { kind: "off" });

	const recipe = findRecipe(facility, owned, recipeId);
	if ("refusal" in recipe) return recipe;

	// A running job behind another running job hasn't started (MUST-03.3): the first one has.
	const started = owned.jobs.findIndex((job) => job.status === "running");
	const kept = started === -1 ? owned.jobs : owned.jobs.slice(0, started + 1);
	let current = farm;
	for (const job of owned.jobs.slice(kept.length)) {
		// A queued job's recipe is in content: a version that drops a recipe, or changes its inputs,
		// settles queued jobs in its `upgrade` (ADR-0006, section 6), so a missing one is a broken
		// farm, a programmer error (D15), as in `collectOldest`.
		const queued = facility.recipes.get(job.recipe);
		if (queued === undefined) {
			throw new RangeError(
				`The ${facility.id} has a job of ${job.recipe}, which isn't in content.`,
			);
		}
		for (const input of queued.inputs) {
			const refunded = put(current, input, `giving back ${job.recipe}'s inputs`, rules.storage);
			if (!refunded.ok) return refunded;

			current = refunded.state;
		}
	}
	const picked = { ...owned, jobs: kept, loopRecipe: recipe.id };
	return { ok: true, state: replaceFacility(current, index, picked) };
}

/** The bought facility at `index` and the add-on's rule, or why there's none. */
function findAddOn(
	farm: FarmState,
	index: number,
	addOn: AddOn,
	rules: FacilityRules,
): { facility: FacilityRule; owned: OwnedFacility; rule: AddOnRule } | Refused {
	const found = findOwned(farm.facilities, rules.facilities, index, describeNoFacility);
	if ("refusal" in found) return found;

	const rule = rules.addOns.get(addOn);
	if (rule === undefined) return refuse(`There is no add-on ${addOn}.`, { kind: "unknown" });

	return { facility: found.rule, owned: found.owned, rule };
}

/** Whether the facility has `addOn` and it is switched on (#1144; on unless switched off). */
export function isOn(owned: OwnedFacility, addOn: AddOn): boolean {
	return owned.addOns[addOn] && (owned.enabled?.[addOn] ?? true);
}

/**
 * A running job becomes done at its `readyAt`, keyed by facility index and queue slot (MUST-03.3).
 * In a facility whose Auto Collect is on, its step finishes it instead (`createCollecting`).
 */
export const jobFinishing: StepSource<FarmState> = {
	steps: (farm) =>
		farm.facilities.flatMap((owned, index): AutomatedStep[] =>
			owned === null || isOn(owned, "collector")
				? []
				: owned.jobs.flatMap((job, slot): AutomatedStep[] =>
						job.status === "running" ? [{ at: job.readyAt, kind: "finishJob", index, slot }] : [],
					),
		),
	run: finishJob,
};

/**
 * Auto Collect (MUST-06.6, id `collector`): a `moveGoods` step, one per facility and time, keyed by the facility
 * and slot 0, while it is on (#1144). It falls when one of the facility's jobs finishes, which it
 * finishes in place of `finishJob`, and a ms after the farm's time whenever the facility's oldest
 * job is done and its goods fit, so goods that waited move as soon as the barn has room. It moves
 * the done jobs into the barn, oldest first, while they fit; the rest wait in their slots (ADR-0003, section 16).
 */
export function createCollecting(rules: FacilityRules): StepSource<FarmState> {
	return {
		steps: (farm) =>
			farm.facilities.flatMap((owned, index): AutomatedStep[] => {
				if (owned === null || !isOn(owned, "collector")) return [];

				// Waiting goods that fit move a ms after the farm's time: room a step or an action frees
				// at a time is then used at the next, never behind a step already run at it (MUST-10.6).
				const ends = owned.jobs.flatMap((job) => (job.status === "running" ? [job.readyAt] : []));
				const next = farm.time + 1;
				const isWaiting = !ends.includes(next) && collectFirst(farm, index, rules)?.ok === true;
				return [...ends, ...(isWaiting ? [next] : [])].map((at) => ({
					at,
					kind: "moveGoods",
					index,
					slot: 0,
				}));
			}),
		run: (farm, step) => {
			// A step comes from the farm's entry, one per content facility (ADR-0003, section 12), so a
			// facility that isn't in content is a broken farm: a programmer error (D15).
			if (rules.facilities[step.index] === undefined) {
				throw new RangeError(
					`The farm has a Collector on facility ${String(step.index + 1)}, which isn't in content.`,
				);
			}

			let current = finishDue(farm, step.index);
			for (let moved = collectFirst(current, step.index, rules); moved?.ok === true;) {
				current = moved.state;
				moved = collectFirst(current, step.index, rules);
			}
			return current;
		},
	};
}

/** Collecting the facility's oldest job, or null if it isn't done (or there's none). */
function collectFirst(farm: FarmState, index: number, rules: FacilityRules): Attempt | null {
	const owned = farm.facilities[index] ?? null;
	const facility = rules.facilities[index];
	if (owned?.jobs[0]?.status !== "done" || facility === undefined) return null;

	return collectOldest(farm, index, owned, facility, rules);
}

/** Marks the facility's running jobs that end by the farm's time done (#88's Auto Collect). */
function finishDue(farm: FarmState, index: number): FarmState {
	const owned = farm.facilities[index] ?? null;
	if (owned === null) return farm;

	const jobs = owned.jobs.map((job): Job =>
		job.status === "running" && job.readyAt <= farm.time
			? { status: "done", recipe: job.recipe }
			: job,
	);
	return replaceFacility(farm, index, { ...owned, jobs });
}

/**
 * The Loop (MUST-06.5), while on (#1144): while its facility has a free slot and the inputs are in
 * storage, it starts the recipe it loops again (`loopRecipe`, else the last one), through
 * `queueJob`, so the job stores its finish when it starts (ADR-0006, section 7). A `restartRecipe`
 * step falls at the farm's time, keyed by the slot it fills, one job a step. Its limit is the queue
 * (the admin, 11 Nov): a done job keeps its slot until collected, by hand or by Auto Collect, so it
 * stops when every slot is taken, barn room or not, and resumes as soon as one frees; it also stops
 * when the inputs run out (MUST-06.5, 07.2; ADR-0003, section 16).
 */
export function createLooping(rules: FacilityRules): StepSource<FarmState> {
	return {
		steps: (farm) =>
			farm.facilities.flatMap((owned, index): AutomatedStep[] =>
				restart(farm, index, rules) === null
					? []
					: [{ at: farm.time, kind: "restartRecipe", index, slot: owned?.jobs.length ?? 0 }],
			),
		run: (farm, step) => restart(farm, step.index, rules) ?? farm,
	};
}

/** The farm with the facility's Loop restarted, or null if it has no Loop or can't restart. */
function restart(farm: FarmState, index: number, rules: FacilityRules): FarmState | null {
	const owned = farm.facilities[index] ?? null;
	const recipe = owned?.loopRecipe ?? owned?.lastRecipe ?? null;
	if (owned === null || !isOn(owned, "loop") || recipe === null) return null;

	const started = queueJob(farm, index, recipe, rules);
	return started.ok ? started.state : null;
}

/**
 * Collects the job in slot 0, which must be done: its goods go to the barn, refused if they don't
 * fit, and it gives XP through gainXp (MUST-03.4, 05.2). The jobs behind it move up a slot.
 * Collecting by hand and Auto Collect share it.
 */
function collectOldest(
	farm: FarmState,
	index: number,
	owned: OwnedFacility,
	facility: FacilityRule,
	rules: FacilityRules,
): Attempt {
	const [job, ...rest] = owned.jobs;
	// A done job's recipe is in content: a version that drops a recipe settles its jobs in its
	// `upgrade` (ADR-0006, section 6), so a missing one is a programmer error.
	const recipe = facility.recipes.get(job?.recipe ?? "");
	if (recipe === undefined) {
		throw new RangeError(
			`The ${facility.id} has a done job of ${job?.recipe ?? "nothing"}, which isn't in content.`,
		);
	}

	const stored = put(farm, recipe.output, "collecting the job", rules.storage);
	if (!stored.ok) return stored;

	const collected = replaceFacility(stored.state, index, { ...owned, jobs: rest });
	return { ok: true, state: gainXp(collected, recipe.xp, rules.progress) };
}

/** Marks the running job in the step's slot done. */
function finishJob(farm: FarmState, step: AutomatedStep): FarmState {
	const owned = farm.facilities[step.index] ?? null;
	const job = owned?.jobs[step.slot];
	if (owned === null || job?.status !== "running") return farm;

	const done: Job = { status: "done", recipe: job.recipe };
	const jobs = owned.jobs.map((current, slot) => (slot === step.slot ? done : current));
	return replaceFacility(farm, step.index, { ...owned, jobs });
}

/** The recipe if the facility makes it at its tier, or why not. */
function findRecipe(
	facility: FacilityRule,
	owned: OwnedFacility,
	recipeId: string,
): RecipeRule | Refused {
	const recipe = facility.recipes.get(recipeId);
	if (recipe === undefined) {
		return refuse(`The ${facility.id} has no recipe ${recipeId}.`, { kind: "unknown" });
	}
	if (recipe.tier > owned.tier) {
		return refuse(
			`The ${facility.id} makes ${recipe.id} from tier ${String(recipe.tier)}, and it is at tier ${String(owned.tier)}.`,
			{ kind: "tier", tier: recipe.tier },
		);
	}

	return recipe;
}

interface FacilityRule {
	readonly id: string;
	readonly price: number;
	/** The Level that unlocks it, or null if none does. */
	readonly level: number | null;
	/** Its tiers, tier 1 first: row i is tier i + 1. Tier 1 comes with the facility. */
	readonly tiers: readonly TierRule[];
	readonly recipes: ReadonlyMap<string, RecipeRule>;
}

interface AddOnRule {
	/** As players read it (`GLOSSARY.md`). */
	readonly name: string;
	readonly price: number;
	/** The Level that unlocks it, or null if none does. */
	readonly level: number | null;
}

/** The names players read, fixed in the rules: content holds prices and Levels, not words. */
const addOnNames = { loop: "Loop", collector: "Auto Collect" } as const satisfies Record<
	AddOn,
	string
>;

interface TierRule {
	readonly price: number;
	/** The Level that unlocks it, or null if none does. */
	readonly level: number | null;
	readonly slots: number;
}

interface RecipeRule {
	readonly id: string;
	readonly tier: number;
	readonly inputs: readonly GoodCount[];
	readonly output: GoodCount;
	/** The job's time in ms at each tier, tier 1 first. */
	readonly ms: readonly number[];
	/** The time of the first job its facility ever starts (#1439); null where that is no different. */
	readonly firstJobMs: number | null;
	readonly xp: number;
}

/**
 * Row `tier` of one of the facility's per-tier lists, tier 1 first: its tiers, or a recipe's job
 * times. A bought facility's tier is in content: a version that drops a tier settles its farms in
 * its `upgrade` (ADR-0006, section 6), so a missing one is a broken farm, a programmer error, and
 * throws a RangeError rather than refuse (D15).
 */
function findTier<Row>(facility: FacilityRule, rows: readonly Row[], tier: number): Row {
	const row = rows[tier - 1];
	if (row === undefined) {
		throw new RangeError(`The ${facility.id} has no tier ${String(tier)} in content.`);
	}

	return row;
}

/** Players count facilities from 1. */
function describeNoFacility(index: number): string {
	return `There is no facility ${String(index + 1)}.`;
}

/** Sets the facility at `index` (see `replaceOwned`). */
function replaceFacility(farm: FarmState, index: number, facility: OwnedFacility): FarmState {
	return { ...farm, facilities: replaceOwned(farm.facilities, index, facility) };
}
