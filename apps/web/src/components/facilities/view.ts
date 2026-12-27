import {
	currentContent,
	isOn,
	type Action,
	type AddOn,
	type FarmState,
	type Job,
	type OwnedFacility,
	type Recipe,
	type Refusal,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { listNeeds, type FarmStorage, type GoodNeed } from "@/client/store";
import { findUnlockLevel } from "@/client/unlocks";
import { capitalise, formatTimeLeft, nameAddOn, nameGood, phraseRefusal } from "@/components/words";

import { findTierStats } from "./tier";

/** Locked recipes and add-ons show this many Levels ahead, and no further (#1055). */
const levelsAhead = 3;

// The facility's derived values (#1144, admin 14 Dec 2026, decided in #1055): what the map's badge,
// the hover, the panel's recipe cards, add-ons and upgrade show, pure, so the tests read them
// without a layout. Whether a recipe starts, an add-on or a tier can be bought is the sim's dry run
// of the very action a press sends (MUST-12); only the loop counts are the view's own arithmetic,
// as the resolution asks.

/** What the facility is doing, for the badge and the hover's head. */
export interface FacilityHead {
	/** The good the running job makes, for the badge's picture; null when nothing runs. */
	readonly good: string | null;
	/** "Making bread · 2 min", "Goods ready to collect" or "Idle". */
	readonly line: string;
	/** How far the running job is, from 0 to 1, for the badge's ring. */
	readonly progress: number;
}

/** What facility `index` is doing at `now`. */
export function findHead(facility: OwnedFacility, index: number, now: number): FacilityHead {
	const job = facility.jobs.find((queued) => queued.status === "running");
	if (job?.status === "running") {
		const good = findOutput(index, job.recipe);
		const line = `Making ${nameGood(good, 2)} · ${formatTimeLeft(job.readyAt - now)}`;
		return { good, line, progress: findProgress(facility, index, job, now) };
	}

	const isReady = facility.jobs.some((done) => done.status === "done");
	return { good: null, line: isReady ? "Goods ready to collect" : "Idle", progress: 0 };
}

/**
 * The panel's line under the facility's name (#1144, the prototype of #1055): "Tier 1 of 3 · 2
 * slots", from content (MUST-06.2).
 */
export function findPanelLine(index: number, tier: number): string {
	const highest = (currentContent.facilities[index]?.tiers.length ?? 0) + 1;
	const slots = findTierStats(index, tier)?.slots ?? 0;
	return `Tier ${String(tier)} of ${String(highest)} · ${String(slots)} ${slots === 1 ? "slot" : "slots"}`;
}

/** One queue slot, in the order the jobs started. */
export interface QueueSlot {
	readonly state: "running" | "waiting" | "done" | "free";
	/** The good its job makes; null for a free slot. */
	readonly good: string | null;
	/** "Bread, running, 2 min left", "Bread, done", "Free slot". */
	readonly label: string;
	/** The running job's progress for its bar; 0 for any other slot. */
	readonly progress: number;
	/** The word under the disc: "Add", the time left, "Next" or "Ready". */
	readonly caption: string;
}

/** The facility's slots at its tier now (MUST-03.5), a free one for each slot with no job. */
export function listSlots(facility: OwnedFacility, index: number, now: number): QueueSlot[] {
	const slots = findTierStats(index, facility.tier)?.slots ?? facility.jobs.length;
	return Array.from({ length: Math.max(slots, facility.jobs.length) }, (_, slot) => {
		const job = facility.jobs[slot];
		if (job === undefined) {
			return { state: "free", good: null, label: "Free slot", progress: 0, caption: "Add" };
		}

		const good = findOutput(index, job.recipe);
		const name = capitalise(nameGood(good, 2));
		if (job.status === "done") {
			return { state: "done", good, label: `${name}, done`, progress: 0, caption: "Ready" };
		}

		// A job starts when the one before it ends, so a running job behind another one waits.
		const isWaiting = facility.jobs[slot - 1]?.status === "running";
		const time = formatTimeLeft(job.readyAt - now);
		return isWaiting
			? {
					state: "waiting",
					good,
					label: `${name}, waiting, ${time} left`,
					progress: 0,
					caption: "Next",
				}
			: {
					state: "running",
					good,
					label: `${name}, running, ${time} left`,
					progress: findProgress(facility, index, job, now),
					caption: time,
				};
	});
}

/** The Loop's card, in the queue's place while the Loop is on. */
export interface LoopCard {
	readonly recipe: string;
	readonly good: string;
	/** "Bread". */
	readonly name: string;
	/** Each input with the loop counts (#1055): `have` is short when under `amount`. */
	readonly needs: readonly GoodNeed[];
	/** Greyed: an input is short and no job of the looped recipe is in the queue (#1055). */
	readonly isStopped: boolean;
}

/**
 * The Loop's card for facility `index`, or null while it has no Loop on or nothing to loop. The
 * loop counts (#1055, the lane's call in #1144): while the looped recipe is the one running, they
 * are the barn's; after a pick, until it runs, its queued jobs' inputs count as still in the barn,
 * so the card says whether the next one can start, not what the queue already took.
 */
export function findLoopCard(
	farm: FarmState,
	storage: FarmStorage,
	index: number,
): LoopCard | null {
	const facility = farm.facilities[index] ?? null;
	const recipeId = facility?.loopRecipe ?? facility?.lastRecipe ?? null;
	const recipe = recipeId === null ? undefined : findRecipes(index)[recipeId];
	if (facility === null || recipeId === null || recipe === undefined || !isOn(facility, "loop")) {
		return null;
	}

	const queued = facility.jobs.filter((job) => job.status === "running");
	const held =
		queued[0]?.recipe === recipeId ? 0 : queued.filter((job) => job.recipe === recipeId).length;
	const needs = listNeeds({ goods: recipe.inputs }, storage).map((need) => ({
		...need,
		have: need.have + held * need.amount,
	}));
	const isShort = needs.some((need) => need.have < need.amount);
	const { good } = recipe.output;
	return {
		recipe: recipeId,
		good,
		name: capitalise(nameGood(good, 2)),
		needs,
		isStopped: isShort && !queued.some((job) => job.recipe === recipeId),
	};
}

/** One recipe card in the panel's grid. */
export interface RecipeCard {
	readonly recipe: string;
	readonly good: string;
	/** "Bread". */
	readonly name: string;
	/** The job's time at the facility's tier now: "4 min". */
	readonly time: string;
	/** `open` starts; `locked` waits for a Level or a tier; `short` can't start now. */
	readonly state: "open" | "locked" | "short";
	/** "Reach Level 5 to unlock", "Needs tier 2.", or a short one's reason; null when it starts. */
	readonly reason: string | null;
	/** A locked one's wait, after its lock: "Level 5" while a Level is ahead, else "Tier 2". */
	readonly lock: string | null;
	/** The Loop loops it. */
	readonly isLooped: boolean;
	readonly needs: readonly GoodNeed[];
	/** The action a press sends and the dry run tried: `startJob`, a pick while the Loop is on. */
	readonly action: Action;
}

/**
 * Facility `index`'s recipes as cards, in content order: those it makes at its tier, and those a
 * higher tier makes once their tier unlocks within `levelsAhead` Levels of `level` (#1055).
 */
export function listRecipeCards(
	farm: FarmState,
	storage: FarmStorage,
	index: number,
	level: number,
): RecipeCard[] {
	const facility = farm.facilities[index] ?? null;
	if (facility === null) return [];

	const isFirst = facility.lastRecipe === null;
	const loop = findLoopCard(farm, storage, index);
	const facilityId = currentContent.facilities[index]?.id;
	return Object.entries(findRecipes(index)).flatMap(([recipe, content]) => {
		const { tier, inputs, output } = content;
		const unlock = findUnlockLevel((row) =>
			row.tiers.some((u) => u.facility === facilityId && u.tier === tier),
		);
		const isAhead = tier > facility.tier && (unlock === null || unlock > level + levelsAhead);
		if (isAhead) return [];

		const action: Action = { type: "startJob", facility: index, recipe };
		const tried = checkAction(farm, action);
		const refusal = tried.ok ? null : tried.refusal;
		const levelAhead = unlock !== null && unlock > level ? unlock : null;
		const state = findState(refusal);
		return [
			{
				recipe,
				good: output.good,
				name: capitalise(nameGood(output.good, 2)),
				time: formatTimeLeft(findJobMs(content, index, facility.tier, isFirst)),
				state,
				reason: phraseLocked(refusal, levelAhead),
				lock: state === "locked" ? phraseLock(tier, levelAhead) : null,
				isLooped: loop?.recipe === recipe,
				needs: listNeeds({ goods: inputs }, storage),
				action,
			},
		];
	});
}

/** One add-on's icon in the panel's row. */
export interface AddOnIcon {
	readonly addOn: AddOn;
	/** "Loop", "Auto Collect". */
	readonly name: string;
	/** `locked` waits for a Level; `buy` can be bought; `on` and `off` are its switch. */
	readonly state: "locked" | "buy" | "on" | "off";
	readonly price: number;
	/** "Reach Level 5 to unlock", or why it can't be bought now; null otherwise. */
	readonly reason: string | null;
}

/**
 * Facility `index`'s add-ons in the order they unlock, those unlocking within `levelsAhead` Levels:
 * Auto Collect (Level 4) stands before the Loop (Level 5), unlike the prototype (admin, #1173).
 */
export function listAddOns(farm: FarmState, index: number, level: number): AddOnIcon[] {
	const facility = farm.facilities[index] ?? null;
	if (facility === null) return [];

	const unlocking = addOns.flatMap((addOn) => {
		const unlock = findUnlockLevel((row) => row.addOns.includes(addOn));
		return unlock === null || unlock > level + levelsAhead ? [] : [{ addOn, unlock }];
	});
	return unlocking
		.toSorted((a, b) => a.unlock - b.unlock)
		.map(({ addOn, unlock }): AddOnIcon => {
			const name = nameAddOn(addOn);
			const { price } = currentContent.addOns[addOn];
			if (facility.addOns[addOn]) {
				return { addOn, name, price, reason: null, state: isOn(facility, addOn) ? "on" : "off" };
			}

			const tried = checkAction(farm, { type: "buyAddOn", facility: index, addOn });
			const refusal = tried.ok ? null : tried.refusal;
			const state = unlock > level ? "locked" : "buy";
			return {
				addOn,
				name,
				price,
				state,
				reason: phraseLocked(refusal, unlock > level ? unlock : null),
			};
		});
}

const addOns = Object.keys(currentContent.addOns).filter((id): id is AddOn =>
	Object.hasOwn(currentContent.addOns, id),
);

function findRecipes(index: number): Readonly<Record<string, Recipe>> {
	return currentContent.facilities[index]?.recipes ?? {};
}

function findOutput(index: number, recipe: string): string {
	return findRecipes(index)[recipe]?.output.good ?? recipe;
}

/** A job's time: the recipe's at `tier`, or the shorter one of a facility's first job (#1439). */
function findJobMs(recipe: Recipe, index: number, tier: number, isFirst: boolean): number {
	if (isFirst && recipe.firstJobSeconds !== undefined) return recipe.firstJobSeconds * 1000;

	const perMille = findTierStats(index, tier)?.timePerMille ?? 1000;
	return Math.floor((recipe.seconds * perMille) / 1000) * 1000;
}

/** The running job's share done, by the recipe's time at the facility's tier now. */
function findProgress(facility: OwnedFacility, index: number, job: Job, now: number): number {
	const recipe = findRecipes(index)[job.recipe];
	if (job.status !== "running" || recipe === undefined) return 0;

	const ms = findJobMs(recipe, index, facility.tier, job.isFirst === true);
	if (ms === 0) return 0;

	return Math.min(1, Math.max(0, 1 - (job.readyAt - now) / ms));
}

function findState(refusal: Refusal | null): RecipeCard["state"] {
	if (refusal === null) return "open";

	return refusal.kind === "tier" ? "locked" : "short";
}

/** The words after a locked card's lock: the Level still to reach, else the tier it needs. */
function phraseLock(tier: number, level: number | null): string {
	return level === null ? `Tier ${String(tier)}` : `Level ${String(level)}`;
}

/** A Level still to reach in the decision's words (#1055); any other refusal in `words/`'s. */
function phraseLocked(refusal: Refusal | null, level: number | null): string | null {
	if (level !== null) return `Reach Level ${String(level)} to unlock`;

	return refusal === null ? null : phraseRefusal(refusal);
}
