// Plots: buying, planting, ripening and harvesting crops (MUST-01, MUST-06.1).
import { assertTime } from "../advance/index.js";
import type { AutomatedStep, StepSource } from "../advance/index.js";
import type { Content, Crop } from "../content/index.js";
import { firstListedLevels, gainXp, levelOf, lockedReason, purchase } from "../progress/index.js";
import type { ProgressRules } from "../progress/index.js";
import { mulberry32 } from "../random/index.js";
import { refuse } from "../state/index.js";
import type { Attempt, FarmState } from "../state/index.js";
import { put } from "../storage/index.js";
import type { StorageRules } from "../storage/index.js";

/** One plot of the farm's state (ADR-0005, section 3: the plots module owns it). */
export type Plot =
	| { readonly status: "empty" }
	/** Ripens as an automated step at `readyAt`, in ms (MUST-01.2). */
	| { readonly status: "growing"; readonly crop: string; readonly readyAt: number }
	| { readonly status: "ready"; readonly crop: string };

/** The actions on plots (MUST-01, MUST-06.1). `plot` is an index in content order. */
export type PlotAction =
	| { readonly type: "plant"; readonly plot: number; readonly crop: string }
	| { readonly type: "harvest"; readonly plot: number }
	/**
	 * Buys the next plot. `plot` names it and must be the farm's plot count, so an action sent
	 * twice buys one plot, not two.
	 */
	| { readonly type: "buyPlot"; readonly plot: number };

/** The plot rules for one content, prepared once in createSim. */
export interface PlotRules {
	readonly crops: ReadonlyMap<string, CropRules>;
	/** The plots a new farm starts with. */
	readonly startPlots: number;
	/** The plots beyond the start, in the order they are bought: the Level and price of each. */
	readonly extraPlots: readonly ExtraPlot[];
	readonly progress: ProgressRules;
	readonly storage: StorageRules;
}

/** Prepares the content once: grow times in ms (D7) and bonus odds as a draw threshold (D16). */
export function preparePlotRules(
	content: Content,
	progress: ProgressRules,
	storage: StorageRules,
): PlotRules {
	const levels = firstListedLevels(content, (level) => level.crops);
	const crops = Object.entries(content.crops).map(([id, crop]): [string, CropRules] => [
		id,
		{
			id,
			level: levels.get(id) ?? null,
			seedPrice: crop.seedPrice,
			firstLevelGrowMs: growMsOf(crop, 1),
			growMs: growMsOf(crop, 2),
			firstLevelRipensTogether: crop.firstLevelRipensTogether === true,
			baseYield: crop.baseYield,
			// A draw is a uniform uint32, so it falls under this with odds bonusPerMille / 1000.
			bonusBelow: Math.floor((crop.bonusPerMille * uint32End) / 1000),
			bonusYield: crop.bonusYield,
			xp: crop.xp,
		},
	]);
	return {
		crops: new Map(crops),
		startPlots: content.start.plots,
		extraPlots: listExtraPlots(content),
		progress,
		storage,
	};
}

/**
 * How long `crop` grows, in ms, when it is planted at `level` (MUST-01.2; #1439). The client reads it
 * too, for the time it shows.
 */
export function growMsOf(
	{ growSeconds, firstLevelGrowSeconds = growSeconds }: Crop,
	level: number,
): number {
	return (level === 1 ? firstLevelGrowSeconds : growSeconds) * 1000;
}

/**
 * Buys the next plot for its price, once the farm's Level unlocks it, through the purchase rule
 * (MUST-06.1, spec decision 1). The plot is added empty, at the end.
 */
export function buyPlot(farm: FarmState, index: number, rules: PlotRules): Attempt {
	const count = farm.plots.length;
	const extra = rules.extraPlots[count - rules.startPlots];
	if (extra === undefined) {
		const most = rules.startPlots + rules.extraPlots.length;
		return refuse(`The farm can't have more than ${String(most)} plots.`, { kind: "maxed" });
	}

	if (index !== count) {
		return refuse(`The next plot to buy is plot ${formatPlotNumber(count)}.`, {
			kind: "order",
			what: "plot",
			next: count + 1,
		});
	}

	const bought = purchase(
		farm,
		{ what: `Plot ${formatPlotNumber(count)}`, ...extra },
		rules.progress,
	);
	if (!bought.ok) return bought;

	return { ok: true, state: { ...bought.state, plots: [...farm.plots, { status: "empty" }] } };
}

/**
 * Plants an unlocked crop on an empty plot at the farm's time, for its seed price (MUST-01.1,
 * 01.2). At Level 1 the plots of a crop that ripens together take the new plot's time (#1514).
 */
export function plant(farm: FarmState, index: number, cropId: string, rules: PlotRules): Attempt {
	const plot = findPlot(farm, index);
	if (plot === null) {
		return refuse(`There is no plot ${formatPlotNumber(index)}.`, { kind: "unknown" });
	}

	const crop = rules.crops.get(cropId);
	if (crop === undefined) return refuse(`There is no crop ${cropId}.`, { kind: "unknown" });
	const locked = lockedReason(`The crop ${crop.id}`, crop.level, farm.xp, rules.progress);
	if (locked !== null) return refuse(locked, { kind: "locked", level: crop.level });

	if (plot.status !== "empty") {
		return refuse(`Plot ${formatPlotNumber(index)} isn't empty.`, { kind: "notEmpty" });
	}
	if (farm.coins < crop.seedPrice) {
		return refuse(
			`Planting ${crop.id} costs ${String(crop.seedPrice)} coins, and the farm has ${String(farm.coins)}.`,
			{ kind: "coins", short: crop.seedPrice - farm.coins },
		);
	}

	const isFirstLevel = levelOf(farm.xp, rules.progress) === 1;
	const readyAt = farm.time + (isFirstLevel ? crop.firstLevelGrowMs : crop.growMs);
	assertTime(readyAt);
	const growing = { status: "growing", crop: crop.id, readyAt } as const;
	const joins = (other: Plot): boolean =>
		isFirstLevel &&
		crop.firstLevelRipensTogether &&
		other.status === "growing" &&
		other.crop === crop.id;
	const plots = farm.plots.map((other, i) => (i === index || joins(other) ? growing : other));
	return { ok: true, state: { ...farm, plots, coins: farm.coins - crop.seedPrice } };
}

/**
 * Harvests a ready plot: the base yield plus a bonus drawn from the yields stream goes into the
 * silo, and the harvest gives XP, with the level-up coins of any Level it reaches (MUST-01.3, 01.4,
 * 05.4). Refused if the silo can't hold it all.
 */
export function harvest(farm: FarmState, index: number, rules: PlotRules): Attempt {
	const plot = findPlot(farm, index);
	if (plot === null) {
		return refuse(`There is no plot ${formatPlotNumber(index)}.`, { kind: "unknown" });
	}
	if (plot.status !== "ready") {
		return refuse(`Plot ${formatPlotNumber(index)} isn't ready to harvest.`, { kind: "notReady" });
	}

	const crop = rules.crops.get(plot.crop);
	if (crop === undefined) return refuse(`There is no crop ${plot.crop}.`, { kind: "unknown" });

	const draw = mulberry32(farm.streams.yields);
	const amount = crop.baseYield + (draw.value < crop.bonusBelow ? crop.bonusYield : 0);
	const stored = put(farm, { good: crop.id, amount }, "the harvest", rules.storage);
	if (!stored.ok) return stored;

	const harvested = {
		...replacePlot(stored.state, index, { status: "empty" }),
		streams: { ...farm.streams, yields: draw.next },
	};
	return { ok: true, state: gainXp(harvested, crop.xp, rules.progress) };
}

/** Ripening: a growing plot becomes ready at its `readyAt` (MUST-01.2). */
export const ripening: StepSource<FarmState> = {
	steps: (farm) =>
		farm.plots.flatMap((plot, index): AutomatedStep[] =>
			plot.status === "growing" ? [{ at: plot.readyAt, kind: "ripen", index, slot: 0 }] : [],
		),
	run: (farm, step) => {
		const plot = farm.plots[step.index];
		if (plot?.status !== "growing") return farm;

		return replacePlot(farm, step.index, { status: "ready", crop: plot.crop });
	},
};

const uint32End = 2 ** 32;

interface ExtraPlot {
	/** The Level that unlocks it. */
	readonly level: number;
	readonly price: number;
}

/**
 * The extra plots in the order they are bought. Each Level unlocks its `plots` after the ones
 * before it, and each plot costs growthPerMille / 1000 times the one before, rounded down: integer
 * steps, never Math.pow (D16).
 */
export function listExtraPlots(content: Content): ExtraPlot[] {
	const { first, growthPerMille } = content.plotPrice;
	const levels = content.levels.flatMap((row, i) => Array.from({ length: row.plots }, () => i + 1));
	let price = first;
	return levels.map((level) => {
		const extra = { level, price };
		price = Math.floor((price * growthPerMille) / 1000);
		return extra;
	});
}

interface CropRules {
	readonly id: string;
	/** The Level that unlocks the crop, or null if no Level lists it: then it is never planted. */
	readonly level: number | null;
	readonly seedPrice: number;
	/** Its grow time when planted at Level 1, then at any later one (#1439). */
	readonly firstLevelGrowMs: number;
	readonly growMs: number;
	/** Whether planting it at Level 1 moves its growing plots to the new one's time (#1514). */
	readonly firstLevelRipensTogether: boolean;
	readonly baseYield: number;
	readonly bonusBelow: number;
	readonly bonusYield: number;
	readonly xp: number;
}

function findPlot(farm: FarmState, index: number): Plot | null {
	return Number.isSafeInteger(index) && index >= 0 ? (farm.plots[index] ?? null) : null;
}

/** Players count plots from 1. */
function formatPlotNumber(index: number): string {
	return String(index + 1);
}

function replacePlot(farm: FarmState, index: number, plot: Plot): FarmState {
	return { ...farm, plots: farm.plots.map((current, i) => (i === index ? plot : current)) };
}
