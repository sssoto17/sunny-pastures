import { currentContent, type FarmState } from "@sunny-pastures/sim";

/**
 * What a new player does next, from planting the first wheat to feeding the first animal (#1294's
 * Resolution; from the mill on, admin 22 Dec 2026, #1439): `more` is the empty plots left while
 * another grows, `wait` is every plot growing, and `cook` is the mill making the feed.
 */
export type HintStep =
	FieldStep | "deliver" | "buy" | "make" | "buyPen" | "cook" | "collect" | "feed";
type FieldStep = "plant" | "more" | "wait" | "harvest";

/**
 * The step that waits on `farm` at `level` with `readyOrders` orders it can deliver, or null once
 * the hints are over: an animal has eaten, or the Level is past the first building's. It comes from
 * the farm alone and nothing is stored, so a returning player sees the step they are at. Pattern: a
 * derived value over the predicted farm. Rejected: a stored tutorial position, which drifts from
 * the farm (#1294).
 */
export function findHintStep(farm: FarmState, level: number, readyOrders: number): HintStep | null {
	if (level > firstBuildingLevel || hasFed(farm)) return null;

	if (isBought(farm.facilities[firstMill])) return findMillStep(farm);
	if (level === firstBuildingLevel) return "buy";
	return readyOrders > 0 ? "deliver" : findFieldStep(farm);
}

/**
 * Whether one of the farm's animals has eaten, read from what that leaves: it produces, or its
 * product waits in the pen or lies in the barn. Once the last one is sold a farm shows nothing of
 * it, which `Game` keeps a mark for.
 */
export function hasFed(farm: FarmState): boolean {
	return farm.pens.some((pen, index) => {
		const product = currentContent.pens[index]?.product ?? "";
		const isEating = pen?.animals.some(({ status }) => status === "producing") === true;
		return isEating || (pen?.products ?? 0) > 0 || (farm.barn[product] ?? 0) > 0;
	});
}

/** From the mill to the first animal fed. The pen is bought while the feed is made. */
function findMillStep(farm: FarmState): HintStep {
	const jobs = farm.facilities[firstMill]?.jobs.filter(({ recipe }) => recipe === feed.id) ?? [];
	const hasFeed = (farm.barn[feed.good] ?? 0) > 0;
	if (!hasFeed && jobs.length === 0) return canMakeFeed(farm) ? "make" : findFieldStep(farm);
	if (!isBought(farm.pens[firstPen])) return "buyPen";
	if (hasFeed) return "feed";

	return jobs.some(({ status }) => status === "done") ? "collect" : "cook";
}

function canMakeFeed(farm: FarmState): boolean {
	return feed.inputs.every(({ good, amount }) => (farm.silo[good] ?? 0) >= amount);
}

function findFieldStep(farm: FarmState): FieldStep {
	const has = (status: FarmState["plots"][number]["status"]) =>
		farm.plots.some((plot) => plot.status === status);
	if (has("ready")) return "harvest";
	if (has("empty")) return has("growing") ? "more" : "plant";

	return "wait";
}

function isBought(owned: object | null | undefined): boolean {
	return owned !== null && owned !== undefined;
}

/** The first Level that unlocks a facility or a pen, from the content's Level table (MUST-05.6). */
const firstBuildingLevel =
	currentContent.levels.findIndex(({ facilities, pens }) => facilities.length + pens.length > 0) +
	1;

/** The chicken pen, and the feed mill that makes its feed, by their content index. */
export const firstPen = 0;
export const firstMill = 0;
const feed = {
	id: "chickenFeed",
	good: currentContent.pens[firstPen].feed,
	inputs: currentContent.facilities[firstMill].recipes.chickenFeed.inputs,
} as const;
