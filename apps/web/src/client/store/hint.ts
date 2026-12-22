import { currentContent, type FarmState } from "@sunny-pastures/sim";

/**
 * What a new player does next, from planting the first wheat to buying the first building (#1294's
 * Resolution): `more` is the empty plots left while another grows, `wait` is every plot growing.
 */
export type HintStep = "plant" | "more" | "wait" | "harvest" | "deliver" | "buy";

/**
 * The step that waits on `farm` at `level` with `readyOrders` orders it can deliver, or null once
 * the hints are over: any facility or pen is bought, or the Level is past the first building's. It
 * comes from the farm alone and nothing is stored, so a returning player sees the step they are at.
 * Pattern: a derived value over the predicted farm. Rejected: a stored tutorial position, which
 * drifts from the farm (#1294).
 */
export function findHintStep(farm: FarmState, level: number, readyOrders: number): HintStep | null {
	const isBuilt = [...farm.facilities, ...farm.pens].some((owned) => owned !== null);
	if (isBuilt || level > firstBuildingLevel) return null;

	if (level === firstBuildingLevel) return "buy";
	if (readyOrders > 0) return "deliver";

	const has = (status: FarmState["plots"][number]["status"]) =>
		farm.plots.some((plot) => plot.status === status);
	if (has("ready")) return "harvest";
	if (has("empty")) return has("growing") ? "more" : "plant";

	return "wait";
}

/** The first Level that unlocks a facility or a pen, from the content's Level table (MUST-05.6). */
const firstBuildingLevel =
	currentContent.levels.findIndex(({ facilities, pens }) => facilities.length + pens.length > 0) +
	1;
