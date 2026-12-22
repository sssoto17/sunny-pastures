import { describe, expect, it, vi } from "vitest";

import type { FarmState } from "@sunny-pastures/sim";

import { clientSim as sim } from "@/client/sim";
import { createHeldStore, renderWithStore, setFarmFields } from "@/client/store/tests/held";

import { findEdges, plotsFromMiddle } from "../hint";
import { FarmMap } from "../index";
import { findFootprintBox } from "../lots";

const farm = sim.newFarm("farm-hint");
type Plot = FarmState["plots"][number];
const empty: Plot = { status: "empty" };
const ready: Plot = { status: "ready", crop: "wheat" };
const growing = (left: number): Plot => ({
	status: "growing",
	crop: "wheat",
	readyAt: farm.time + left,
});

/** The plots' indexes, those nearest the middle of the first view first. */
const [first = -1, second = -1] = plotsFromMiddle.map((lot) => lot.index);

/** The farm with `plot` on plot `index` and `rest` on every other. */
function withPlot(index: number, plot: Plot, rest: Plot): FarmState {
	return { ...farm, plots: farm.plots.map((_, i) => (i === index ? plot : rest)) };
}

function renderHint(state: FarmState, hint: { openPlot: number | null } | null) {
	const store = createHeldStore(state);
	renderWithStore(<FarmMap onBuy={vi.fn()} hint={hint} />, store);
	return store;
}

const findTags = () => [...document.querySelectorAll<HTMLElement>("[data-hint-tag]")];
const readTag = () => findTags()[0]?.textContent;

/** The plot whose front corner the tag's point is under. */
function findTagPlot(): number | null {
	const left = findTags()[0]?.parentElement?.style.left;
	const top = Number.parseFloat(findTags()[0]?.parentElement?.style.top ?? "");
	const lot = plotsFromMiddle.find((each) => {
		const box = findFootprintBox(each);
		return `${String(box.x + box.width / 2)}px` === left && Math.abs(box.y + box.height - top) < 10;
	});
	return lot?.index ?? null;
}

describe("the onboarding tag on the field (#1439)", () => {
	it("hangs one tag under the empty plot nearest the middle of the first view", () => {
		renderHint(farm, { openPlot: null });
		expect(findTags()).toHaveLength(1);
		expect(readTag()).toBe("Tap a plot to plant wheat");
		expect(findTagPlot()).toBe(first);
	});

	it("skips a growing plot for the next empty one", () => {
		renderHint(withPlot(first, growing(60_000), empty), { openPlot: null });
		expect(readTag()).toBe("Plant the other plots too");
		expect(findTagPlot()).toBe(second);
	});

	it("points at a ripe plot, wherever it is", () => {
		renderHint(withPlot(second, ready, growing(60_000)), { openPlot: null });
		expect(readTag()).toBe("Ripe! Tap it, or swipe across the field");
		expect(findTagPlot()).toBe(second);
	});

	it("counts down for the plot it hangs under, with the note", () => {
		const store = renderHint(withPlot(first, growing(113_000), growing(300_000)), {
			openPlot: null,
		});
		expect(readTag()).toBe("Ready in 1 min 53 sIt grows while you're away too");

		setFarmFields(store, { now: farm.time + 3_000 });
		expect(readTag()).toMatch(/^Ready in 1 min 50 s/);
	});

	it("moves under the plot whose crop bubbles are open", () => {
		renderHint(farm, { openPlot: second });
		expect(readTag()).toBe("Tap the wheat to plant it, or drag it across the field");
		expect(findTagPlot()).toBe(second);
	});

	it("shows nothing while hidden, even with a step waiting", () => {
		renderHint(farm, null);
		expect(findTags()).toHaveLength(0);
	});

	it("lets presses through and is hidden from assistive tech", () => {
		renderHint(farm, { openPlot: null });
		const [tag] = findTags();
		expect(tag?.closest<HTMLElement>("[style*='pointer-events: none']")).not.toBeNull();
		expect(tag?.getAttribute("aria-hidden")).toBe("true");
	});
});

describe("findEdges", () => {
	it("measures to the screen's edges in the tag's own px, which never shrink under real size", () => {
		expect(findEdges({ x: 100, y: 0, scale: 0.5 }, 40)).toEqual({
			left: "120px",
			right: "calc(100vw / 1 - 120px)",
		});
		expect(findEdges({ x: 100, y: 0, scale: 2 }, 40)).toEqual({
			left: "90px",
			right: "calc(100vw / 2 - 90px)",
		});
	});
});
