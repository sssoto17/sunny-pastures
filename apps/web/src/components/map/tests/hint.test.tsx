import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FarmState, OwnedFacility } from "@sunny-pastures/sim";

import { artUrl } from "@/client/art/tests/artUrl";
import { clientSim as sim } from "@/client/sim";
import { FarmProvider } from "@/client/store/context";
import { createHeldStore, renderWithStore, setFarmFields } from "@/client/store/tests/held";

import { findBuildingView, findEdges, hintLots, plotsFromMiddle } from "../hint";
import { FarmMap } from "../index";
import { findFootprintBox } from "../lots";
import { getLotTile } from "./press";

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

const idleMill = { tier: 1, lastRecipe: null, addOns: { loop: false, collector: false } } as const;
/** A Level 2 farm with the feed mill holding `jobs`. */
const withMill = (jobs: OwnedFacility["jobs"], more: Partial<FarmState> = {}): FarmState => ({
	...farm,
	xp: 10,
	silo: { wheat: 4 },
	facilities: farm.facilities.map((_, i) => (i === 0 ? { ...idleMill, jobs } : null)),
	...more,
});
const idlePen: FarmState["pens"] = farm.pens.map((_, i) =>
	i === 0 ? { trough: 0, animals: [{ status: "idle" }], products: 0 } : null,
);

describe("the onboarding tag at a building (#1439)", () => {
	const recipe = "chickenFeed";

	it("hangs under a bought mill, counts its feed down and moves to the pen", () => {
		renderHint(withMill([]), { openPlot: null });
		expect(readTag()).toBe("Make chicken feed here");
		const box = findFootprintBox(hintLots.make);
		expect(findTags()[0]?.parentElement?.style.left).toBe(`${String(box.x + box.width / 2)}px`);

		const running = { status: "running", recipe, readyAt: farm.time + 45_000 } as const;
		cleanup();
		const store = renderHint(withMill([running], { pens: idlePen }), { openPlot: null });
		expect(readTag()).toBe("Feed ready in 45 s");
		setFarmFields(store, { now: farm.time + 5_000 });
		expect(readTag()).toBe("Feed ready in 40 s");

		cleanup();
		const fed = withMill([], { pens: idlePen, barn: { chickenFeed: 2 } });
		renderHint(fed, { openPlot: null });
		expect(readTag()).toBe("Tap a chicken to feed it, or drag the feed across them");
		const pen = findFootprintBox(hintLots.feed);
		expect(findTags()[0]?.getAttribute("data-side")).toBe("over");
		expect(findTags()[0]?.parentElement?.parentElement?.style.left).toBe(
			`${String(pen.x + pen.width / 2)}px`,
		);
	});
});

describe("the onboarding tag at the order stall (#1439)", () => {
	const canDeliver = { ...farm, silo: { wheat: 40 } };
	const press = (key: string, times: number) => {
		const group = screen.getByRole("group", { name: "Farm map" });
		for (let i = 0; i < times; i += 1) fireEvent.keyDown(group, { key });
	};

	it("hangs under the stall while it is on screen, and goes with it past the edge", () => {
		renderHint(canDeliver, { openPlot: null });
		// The map starts with the stall past the left edge.
		expect(findTags()).toHaveLength(0);

		press("ArrowLeft", 10);
		expect(findTags()).toHaveLength(1);
		expect(readTag()).toBe("You can deliver an order");
		const box = findFootprintBox(hintLots.deliver);
		expect(findTags()[0]?.parentElement?.style.left).toBe(`${String(box.x + box.width / 2)}px`);

		press("ArrowRight", 10);
		expect(findTags()).toHaveLength(0);
	});

	it("goes with the stall past a phone's right edge, where a zoomed-in map can take it", () => {
		vi.stubGlobal("innerWidth", 360);
		renderHint(canDeliver, { openPlot: null });
		press("ArrowLeft", 10);
		expect(findTags()).toHaveLength(1);

		press("+", 8);
		press("ArrowLeft", 40);
		expect(findTags()).toHaveLength(0);
		vi.unstubAllGlobals();
	});

	it("gives way to the open crop bubbles' tag", () => {
		renderHint(canDeliver, { openPlot: first });
		press("ArrowLeft", 10);
		expect(findTags()).toHaveLength(1);
		expect(readTag()).toBe("Tap the wheat to plant it, or drag it across the field");
	});
});

describe("the onboarding tag over a pen's ghost", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	it("stands over the highest of the ghost's parts", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(256);
		// The grain bin stands 90 px over the lot's box, every other part 10 px over it.
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
			this: HTMLElement,
		) {
			const top = this.getAttribute("src") === artUrl("props/grain_bin_1.webp") ? -90 : -10;
			return new DOMRect(0, this.hasAttribute("data-lot-ghost") ? top : 0, 256, 148);
		});
		renderHint(withMill([], { barn: { chickenFeed: 2 } }), { openPlot: null });

		expect(readTag()).toBe("Now buy the chicken pen");
		const { y } = findFootprintBox(hintLots.buyPen);
		// 6 map px clear of the picture.
		expect(findTags()[0]?.parentElement?.style.top).toBe(`${String(y - 90 - 6)}px`);
	});
});

describe("the glide to the first building (#1439)", () => {
	const level2 = { ...farm, xp: 10, coins: 100 };
	const readMove = () =>
		document.querySelector<HTMLElement>("[aria-label='Farm map'] > div")?.style.transform;

	/** The map on a phone, its hint shown only once `show` is called. */
	function renderHidden(state: FarmState) {
		const box = new DOMRect(0, 0, 360, 720);
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(box);
		vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(360);
		const store = createHeldStore(state);
		const drawMap = (hint: { openPlot: null } | null) => (
			<FarmProvider value={store}>
				<FarmMap onBuy={vi.fn()} hint={hint} />
			</FarmProvider>
		);
		const { rerender } = render(drawMap(null));
		return {
			show: () => {
				rerender(drawMap({ openPlot: null }));
			},
			hide: () => {
				rerender(drawMap(null));
			},
		};
	}

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("moves the map as the tag first shows, and never again", () => {
		const map = renderHidden(level2);
		const before = readMove();
		map.show();
		const glided = readMove();
		expect(glided).not.toBe(before);

		// The player moves the map away, then the tag hides and comes back.
		const group = screen.getByRole("group", { name: "Farm map" });
		fireEvent.keyDown(group, { key: "ArrowRight" });
		const moved = readMove();
		expect(moved).not.toBe(glided);
		map.hide();
		map.show();
		expect(readMove()).toBe(moved);
	});

	it("waits while an offer is open", async () => {
		const map = renderHidden(level2);
		await userEvent.click(getLotTile(/^Buy Chicken pen/));
		const opened = readMove();
		map.show();
		expect(readMove()).toBe(opened);

		await userEvent.keyboard("{Escape}");
		expect(readMove()).not.toBe(opened);
	});

	it("leaves the map alone while the mill is comfortably in view", () => {
		const map = renderHidden(level2);
		const group = screen.getByRole("group", { name: "Farm map" });
		for (let press = 0; press < 5; press += 1) fireEvent.keyDown(group, { key: "ArrowLeft" });
		const before = readMove();
		map.show();
		expect(findTags()).toHaveLength(1);
		expect(readMove()).toBe(before);
	});

	it("brings the bought mill into view after a reload at one of its steps", () => {
		const map = renderHidden(withMill([]));
		const before = readMove();
		map.show();
		expect(readTag()).toBe("Make chicken feed here");
		expect(readMove()).not.toBe(before);
	});

	it.each([
		["the field", farm],
		["the chicken pen", withMill([], { barn: { chickenFeed: 2 } })],
	])("leaves the map alone at %s", (_, state) => {
		const map = renderHidden(state);
		const before = readMove();
		map.show();
		expect(readMove()).toBe(before);
	});
});

describe("findBuildingView", () => {
	const visible = { left: 0, top: 80, right: 360, bottom: 640 };
	const mill = hintLots.buy;
	const box = findFootprintBox(mill);
	const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

	/** The view at `scale` with the feed mill's middle at `x`, `y` on the screen. */
	const viewWith = (x: number, y: number, scale: number) => ({
		x: x - middle.x * scale,
		y: y - middle.y * scale,
		scale,
	});

	it("brings the mill to the middle, two fifths down what the HUD leaves, at the same zoom", () => {
		const view = findBuildingView(viewWith(-200, 700, 0.6), visible);
		expect(view?.scale).toBe(0.6);
		expect((view?.x ?? 0) + middle.x * 0.6).toBeCloseTo(180);
		expect((view?.y ?? 0) + middle.y * 0.6).toBeCloseTo(80 + 0.4 * 560);
	});

	it("leaves the map alone while the mill, its tag and its Buy tag all fit in view", () => {
		expect(findBuildingView(viewWith(180, 304, 0.6), visible)).toBeNull();
		expect(findBuildingView(viewWith(235, 304, 0.6), visible)).toBeNull();
	});

	it.each([
		["the tag past the right edge", 260, 304],
		["the tag past the left edge", 100, 304],
		["the tag under the HUD", 180, 150],
		["the Buy tag under the HUD", 180, 590],
	])("moves for %s", (_, x, y) => {
		expect(findBuildingView(viewWith(x, y, 0.6), visible)).not.toBeNull();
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
