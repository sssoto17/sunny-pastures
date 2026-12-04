// The away summary's sim part (MUST-07.3, #863): what advancing a farm did, read from advanceFarm's
// own loop through its observer, so it follows MUST-10.6's order and the client and the server
// read the same summary from the same farm. Pattern: an observer on the step loop, which reads each
// step's farm before and after and describes it (a pure projection of the run). Considered: steps
// that return what they did (every source's `run` changes signature for a read-only concern) and
// diffing the farm before and after the whole advance (loses times and order, and a Collector's
// moves are gone once a Loop refills the slot).
import { advanceFarm } from "../advance/index.js";
import type { AutomatedStep, StepKind, StepSource } from "../advance/index.js";
import type { Content } from "../content/index.js";
import type { Job } from "../facilities/index.js";
import type { Order } from "../orders/index.js";
import type { FarmState } from "../state/index.js";

/**
 * One line of the timeline: an automated step that changed the farm, at its server time in ms.
 * Indexes are in content order (facility, pen, plot) or the board's (slot), as in actions.
 * A Collector's step reads as the jobs it finished (`finishJob`), then the goods it moved.
 */
export type TimelineEntry =
	| { readonly at: number; readonly kind: "ripen"; readonly plot: number; readonly crop: string }
	| {
			readonly at: number;
			readonly kind: "finishJob" | "moveGoods";
			readonly facility: number;
			readonly good: string;
			readonly amount: number;
	  }
	| {
			readonly at: number;
			readonly kind: "produce";
			readonly pen: number;
			readonly good: string;
			readonly amount: number;
	  }
	| {
			readonly at: number;
			readonly kind: "refillSlot";
			readonly slot: number;
			readonly order: Order;
	  }
	| {
			readonly at: number;
			readonly kind: "restartRecipe";
			readonly facility: number;
			readonly recipe: string;
	  };

/** What advancing a farm did (MUST-07.3). Plain JSON, like the farm. */
export interface AwaySummary {
	/**
	 * Goods made, per good: finished jobs' outputs and animals' products. A ripened crop isn't
	 * counted: its yield is drawn at harvest (MUST-01.3), so it is only in the timeline.
	 */
	readonly produced: Readonly<Record<string, number>>;
	/** In the order advancing ran the steps (MUST-10.6): by time, then kind, index and slot. */
	readonly timeline: readonly TimelineEntry[];
}

/** The advanced farm, and what advancing it did. */
export interface Summarized {
	readonly state: FarmState;
	readonly summary: AwaySummary;
}

/**
 * Advances `farm` to `to` with `sources`, as `advance` does, and summarizes the steps run. The
 * farm is the one `advance` returns; `farm` itself is unchanged. Throws as advanceFarm does.
 */
export function summarizeAdvance(
	farm: FarmState,
	to: number,
	sources: readonly StepSource<FarmState>[],
	content: Content,
): Summarized {
	const timeline: TimelineEntry[] = [];
	const state = advanceFarm(farm, to, sources, (before, step, after) => {
		timeline.push(...describeStep(before, step, after, content));
	});
	return { state, summary: { produced: countProduced(timeline), timeline } };
}

type Describe = (
	before: FarmState,
	step: AutomatedStep,
	after: FarmState,
	content: Content,
) => TimelineEntry[];

/** The timeline entries for one step run, by its kind, given the farm before and after it. */
const describers = {
	ripen: (before, { at, index }, after) => {
		const plot = before.plots[index];
		return plot?.status === "growing" && after.plots[index]?.status === "ready"
			? [{ at, kind: "ripen", plot: index, crop: plot.crop }]
			: [];
	},
	finishJob: (before, { at, index, slot }, after, content) => {
		const job = before.facilities[index]?.jobs[slot];
		const isDone = after.facilities[index]?.jobs[slot]?.status === "done";
		return job?.status === "running" && isDone
			? describeJobs(at, "finishJob", index, [job], content)
			: [];
	},
	produce: (before, { at, index }, after, content) => {
		const good = content.pens[index]?.product;
		const added = (after.pens[index]?.products ?? 0) - (before.pens[index]?.products ?? 0);
		return good === undefined || added === 0
			? []
			: [{ at, kind: "produce", pen: index, good, amount: added }];
	},
	moveGoods: describeCollector,
	refillSlot: (before, { at, index }, after) => {
		const slot = after.board[index];
		return slot?.status === "open" && before.board[index]?.status !== "open"
			? [{ at, kind: "refillSlot", slot: index, order: slot.order }]
			: [];
	},
	restartRecipe: (before, { at, index }, after) => {
		const recipe = before.facilities[index]?.lastRecipe ?? null;
		const added = countJobs(after, index) - countJobs(before, index);
		return recipe === null || added === 0
			? []
			: [{ at, kind: "restartRecipe", facility: index, recipe }];
	},
} as const satisfies Record<StepKind, Describe>;

function describeStep(...args: Parameters<Describe>): TimelineEntry[] {
	return describers[args[1].kind](...args);
}

function countJobs(farm: FarmState, facility: number): number {
	return farm.facilities[facility]?.jobs.length ?? 0;
}

/**
 * A Collector's step (ADR-0003, section 16): it finishes the jobs due by its time, then moves done
 * jobs out of the front of the queue. A step adds no job, so the queue's shrink is the jobs moved.
 */
function describeCollector(
	before: FarmState,
	step: AutomatedStep,
	after: FarmState,
	content: Content,
): TimelineEntry[] {
	const jobs = before.facilities[step.index]?.jobs ?? [];
	const finished = jobs.filter((job) => job.status === "running" && job.readyAt <= step.at);
	const moved = jobs.slice(0, jobs.length - countJobs(after, step.index));
	return [
		...describeJobs(step.at, "finishJob", step.index, finished, content),
		...describeJobs(step.at, "moveGoods", step.index, moved, content),
	];
}

/** One entry per good the jobs' recipes make, amounts added, in the order the goods first appear. */
function describeJobs(
	at: number,
	kind: "finishJob" | "moveGoods",
	facility: number,
	jobs: readonly Job[],
	content: Content,
): TimelineEntry[] {
	const amounts = new Map<string, number>();
	for (const job of jobs) {
		const output = content.facilities[facility]?.recipes[job.recipe]?.output;
		if (output !== undefined) {
			amounts.set(output.good, (amounts.get(output.good) ?? 0) + output.amount);
		}
	}
	return [...amounts].map(([good, amount]) => ({ at, kind, facility, good, amount }));
}

function countProduced(timeline: readonly TimelineEntry[]): Record<string, number> {
	const produced: Record<string, number> = {};
	for (const entry of timeline) {
		if (entry.kind === "finishJob" || entry.kind === "produce") {
			produced[entry.good] = (produced[entry.good] ?? 0) + entry.amount;
		}
	}
	return produced;
}
