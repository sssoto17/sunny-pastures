import { growMsOf, type Content, type Plot } from "@sunny-pastures/sim";

import { isSpriteId, type SpriteId } from "@/client/sprites";

// A planted plot's picture (#950, decision 6): the crop's stage 1 while it is under half grown,
// stage 2 from half grown, and stage 3 once it is ready. Pure, so the thresholds are tested
// without the clock.

/** How far a planted crop has come: 1 and 2 while it grows, 3 once it is ready. */
export type CropStage = 1 | 2 | 3;

/**
 * The stage of a planted plot at `now` (ms). Progress is `1 − (readyAt − now) / growMs`,
 * clamped to 0..1, with `growMs` the crop's in `content` at the farm's `level`; a plot still growing past
 * `readyAt` stays at stage 2 until the sim ripens it.
 */
export function findCropStage(
	plot: Exclude<Plot, { readonly status: "empty" }>,
	now: number,
	content: Content,
	level: number,
): CropStage {
	if (plot.status === "ready") return 3;

	const crop = content.crops[plot.crop];
	const growMs = crop === undefined ? 0 : growMsOf(crop, level);
	const progress = growMs <= 0 ? 1 : 1 - (plot.readyAt - now) / growMs;
	return Math.min(1, Math.max(0, progress)) < 0.5 ? 1 : 2;
}

/** A plot's sprite: `plotEmpty`, or `<crop><stage>` once planted (`wheat2`). */
export function findPlotSprite(plot: Plot, now: number, content: Content, level: number): SpriteId {
	if (plot.status === "empty") return "plotEmpty";

	const id = `${plot.crop}${String(findCropStage(plot, now, content, level))}`;
	// The sprite tests hold every crop in `currentContent` to its three entries, so a miss is a bug.
	if (!isSpriteId(id)) throw new Error(`No sprite for crop stage "${id}".`);

	return id;
}
