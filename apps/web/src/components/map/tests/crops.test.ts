import { describe, expect, it } from "vitest";

import { currentContent } from "@sunny-pastures/sim";

import { findCropStage, findPlotSprite } from "../crops";

const growMs = currentContent.crops.wheat.growSeconds * 1000;
const readyAt = 1_000_000;

/** A wheat plot growing at `progress` (0..1) of its grow time. */
function growingAt(progress: number) {
	const plot = { status: "growing", crop: "wheat", readyAt } as const;
	return { plot, now: readyAt - (1 - progress) * growMs };
}

describe("findCropStage", () => {
	it.each([
		[1, "just planted", 0],
		[1, "just under half grown", 0.499],
		[2, "exactly half grown", 0.5],
		[2, "nearly grown", 0.99],
	] as const)("is stage %i while the crop is %s", (stage, _name, progress) => {
		const { plot, now } = growingAt(progress);

		expect(findCropStage(plot, now, currentContent, 2)).toBe(stage);
	});

	it("follows the quick wheat of Level 1: half of its 12 seconds is stage 2 (#1439)", () => {
		const plot = { status: "growing", crop: "wheat", readyAt } as const;

		expect(findCropStage(plot, readyAt - 7_000, currentContent, 1)).toBe(1);
		expect(findCropStage(plot, readyAt - 6_000, currentContent, 1)).toBe(2);
		expect(findCropStage(plot, readyAt - 6_000, currentContent, 2)).toBe(2);
	});

	it("stays at stage 2 past readyAt while the plot is still growing", () => {
		const plot = { status: "growing", crop: "wheat", readyAt } as const;

		expect(findCropStage(plot, readyAt + 60_000, currentContent, 2)).toBe(2);
	});

	it("is stage 3 once the plot is ready", () => {
		expect(findCropStage({ status: "ready", crop: "wheat" }, 0, currentContent, 2)).toBe(3);
	});
});

describe("findPlotSprite", () => {
	it("shows the empty plot, then the crop's stage by its id and number", () => {
		const { plot, now } = growingAt(0.75);

		expect(findPlotSprite({ status: "empty" }, now, currentContent, 2)).toBe("plotEmpty");
		expect(findPlotSprite(plot, now, currentContent, 2)).toBe("wheat2");
		expect(findPlotSprite({ status: "ready", crop: "corn" }, now, currentContent, 2)).toBe("corn3");
	});

	it("fails loudly for a crop the manifest has no sprites for", () => {
		expect(() => findPlotSprite({ status: "ready", crop: "rye" }, 0, currentContent, 2)).toThrow(
			"rye3",
		);
	});
});
