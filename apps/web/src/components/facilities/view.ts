import { currentContent, type Job, type OwnedFacility, type Recipe } from "@sunny-pastures/sim";

import { capitalise, formatTimeLeft, nameGood } from "@/components/words";

import { findTierStats } from "./tier";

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

/** One queue slot, in the order the jobs started. */
export interface QueueSlot {
	readonly state: "running" | "waiting" | "done" | "free";
	/** The good its job makes; null for a free slot. */
	readonly good: string | null;
	/** "Bread, running, 2 min left", "Bread, done", "Free slot". */
	readonly label: string;
	/** The running job's progress for its ring; 0 for any other slot. */
	readonly progress: number;
}

/** The facility's slots at its tier now (MUST-03.5), a free one for each slot with no job. */
export function listSlots(facility: OwnedFacility, index: number, now: number): QueueSlot[] {
	const slots = findTierStats(index, facility.tier)?.slots ?? facility.jobs.length;
	return Array.from({ length: Math.max(slots, facility.jobs.length) }, (_, slot) => {
		const job = facility.jobs[slot];
		if (job === undefined) return { state: "free", good: null, label: "Free slot", progress: 0 };

		const good = findOutput(index, job.recipe);
		const name = capitalise(nameGood(good, 2));
		if (job.status === "done") return { state: "done", good, label: `${name}, done`, progress: 0 };

		// A job starts when the one before it ends, so a running job behind another one waits.
		const isWaiting = facility.jobs[slot - 1]?.status === "running";
		const left = `${formatTimeLeft(job.readyAt - now)} left`;
		return isWaiting
			? { state: "waiting", good, label: `${name}, waiting, ${left}`, progress: 0 }
			: {
					state: "running",
					good,
					label: `${name}, running, ${left}`,
					progress: findProgress(facility, index, job, now),
				};
	});
}

function findRecipes(index: number): Readonly<Record<string, Recipe>> {
	return currentContent.facilities[index]?.recipes ?? {};
}

function findOutput(index: number, recipe: string): string {
	return findRecipes(index)[recipe]?.output.good ?? recipe;
}

/** The running job's share done, by the recipe's time at the facility's tier now. */
function findProgress(facility: OwnedFacility, index: number, job: Job, now: number): number {
	const seconds = findRecipes(index)[job.recipe]?.seconds ?? 0;
	const perMille = findTierStats(index, facility.tier)?.timePerMille ?? 1000;
	const ms = Math.floor((seconds * perMille) / 1000) * 1000;
	if (job.status !== "running" || ms === 0) return 0;

	return Math.min(1, Math.max(0, 1 - (job.readyAt - now) / ms));
}
