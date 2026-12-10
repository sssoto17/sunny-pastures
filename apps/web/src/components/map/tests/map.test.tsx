import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createSim, currentContent } from "@sunny-pastures/sim";

import { FarmMap } from "../index";
import { lots } from "../lots";
import { zoomRange } from "../view";
import { findWorld } from "../world";

const sim = createSim(currentContent);
const farm = sim.newFarm("farm-map");

// jsdom has no pointer capture; the drag asks for it once a press becomes a drag.
beforeAll(() => {
	HTMLElement.prototype.setPointerCapture = vi.fn();
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function renderMap(state = farm) {
	render(<FarmMap farm={state} level={1} onBuy={vi.fn()} onOpen={vi.fn()} />);
	return screen.getByRole("group", { name: "Farm map" });
}

/** The moving content: the container's only child that isn't the controls. */
function readTransform(map: HTMLElement): string {
	return (map.firstElementChild as HTMLElement).style.transform;
}

/**
 * Gives every element a 100 px box, as a laid-out map has; jsdom lays out nothing. Smaller than a
 * tile and its margin, so no lot counts as in view and a pan to one always moves the camera.
 */
function layOutMap(width = 100, height = 100) {
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
		DOMRect.fromRect({ width, height }),
	);
}

/** Answers the lot's `matches(":focus-visible")` with `answer`, and every other selector as jsdom. */
function answerFocusVisible(lot: HTMLElement, answer: () => boolean) {
	const matchesAsJsdom = Element.prototype.matches.bind(lot);
	vi.spyOn(lot, "matches").mockImplementation((selector) =>
		selector === ":focus-visible" ? answer() : matchesAsJsdom(selector),
	);
}

function readScale(map: HTMLElement): number {
	return Number(/scale\(([\d.]+)\)/.exec(readTransform(map))?.[1]);
}

describe("FarmMap lots", () => {
	it("puts every lot in the Tab order, each with an accessible name", async () => {
		renderMap();

		const buttons = screen.getAllByRole("button").filter((b) => b.querySelector("img") !== null);
		expect(buttons).toHaveLength(lots.length);

		await userEvent.tab();
		expect(document.activeElement).toBe(screen.getByRole("group", { name: "Farm map" }));
		await userEvent.tab();
		expect(document.activeElement).toBe(buttons[0]);
		for (const button of buttons) {
			expect(button.querySelector("img")?.getAttribute("alt")).toMatch(/\S/);
		}
	});

	it("names a plot by its crop and state, and a lot not yet bought as for sale", () => {
		const planted = sim.apply(farm, { type: "plant", plot: 2, crop: "wheat" }, 0);
		if (!planted.ok) throw new Error(planted.reason);
		renderMap({ ...planted.state, pens: [], facilities: [] });

		expect(screen.getByRole("button", { name: "Plot 3: wheat, growing" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Plot 1: empty" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Chicken pen: for sale" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Bakery: for sale" })).toBeTruthy();
	});

	it("stacks lots back to front by their coordinates", () => {
		renderMap();

		const zIndex = (name: string) =>
			Number(screen.getByRole("button", { name }).parentElement?.style.zIndex);
		expect(zIndex("Plot 6: empty")).toBeGreaterThan(zIndex("Plot 1: empty"));
	});
});

describe("FarmMap camera", () => {
	it("zooms with the buttons and the keys, within the range", async () => {
		const map = renderMap();
		const start = readScale(map);

		await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
		const zoomedIn = readScale(map);
		expect(zoomedIn).toBeGreaterThan(start);

		await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
		expect(readScale(map)).toBeCloseTo(start);

		fireEvent.keyDown(map, { key: "+" });
		expect(readScale(map)).toBeGreaterThan(start);
		fireEvent.keyDown(map, { key: "-" });
		expect(readScale(map)).toBeCloseTo(start);

		for (let i = 0; i < 30; i++) fireEvent.keyDown(map, { key: "+" });
		expect(readScale(map)).toBe(zoomRange.max);
		for (let i = 0; i < 60; i++) fireEvent.keyDown(map, { key: "-" });
		expect(readScale(map)).toBe(zoomRange.min);
	});

	it("pans with the arrow keys and recentres with 0 or the button", async () => {
		const map = renderMap();
		const start = readTransform(map);

		fireEvent.keyDown(map, { key: "ArrowLeft" });
		expect(readTransform(map)).not.toBe(start);

		fireEvent.keyDown(map, { key: "0" });
		expect(readTransform(map)).toBe(start);

		fireEvent.keyDown(map, { key: "ArrowDown" });
		await userEvent.click(screen.getByRole("button", { name: "Recentre" }));
		expect(readTransform(map)).toBe(start);
	});

	it("pans each way with its arrow key, and back again with the opposite one", () => {
		const map = renderMap();
		const readOffset = () => {
			const [x, y] =
				/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(readTransform(map))?.slice(1) ?? [];
			return { x: Number(x), y: Number(y) };
		};
		const start = readOffset();

		fireEvent.keyDown(map, { key: "ArrowLeft" });
		const left = readOffset();
		expect(left.x).toBeGreaterThan(start.x);
		expect(left.y).toBe(start.y);
		fireEvent.keyDown(map, { key: "ArrowRight" });
		expect(readOffset()).toEqual(start);

		fireEvent.keyDown(map, { key: "ArrowDown" });
		const down = readOffset();
		expect(down.y).toBeLessThan(start.y);
		expect(down.x).toBe(start.x);
		fireEvent.keyDown(map, { key: "ArrowUp" });
		expect(readOffset()).toEqual(start);
	});

	it("zooms out no further than the world filling the screen, and clamps again on a resize", () => {
		const world = findWorld(lots.map((lot) => ({ ...lot, footprint: 1 as const })));
		const createObserver = vi.fn(function () {
			return { observe: vi.fn(), disconnect: vi.fn() };
		});
		vi.stubGlobal("ResizeObserver", createObserver);
		layOutMap(1280, 800);
		const map = renderMap();

		for (let i = 0; i < 60; i++) fireEvent.keyDown(map, { key: "-" });
		expect(readScale(map)).toBeCloseTo(800 / world.height);

		layOutMap(3840, 2160);
		const [[handleResize]] = createObserver.mock.calls as unknown as [[() => void]];
		act(handleResize);
		expect(readScale(map)).toBeCloseTo(3840 / world.width);
	});

	it("stays put when the browser scrolls the container to show a focused lot", () => {
		const map = renderMap();
		const start = readTransform(map);

		map.scrollTop = 120;
		map.scrollLeft = 80;
		fireEvent.scroll(map);

		expect(map.scrollTop).toBe(0);
		expect(map.scrollLeft).toBe(0);
		expect(readTransform(map)).toBe(start);
	});

	it("pans to a lot that takes keyboard focus", () => {
		layOutMap();
		const map = renderMap();
		const start = readTransform(map);
		const lot = screen.getByRole("button", { name: "Bakery: for sale" });
		answerFocusVisible(lot, () => true);

		act(() => {
			lot.focus();
		});

		expect(readTransform(map)).not.toBe(start);
	});

	it("doesn't pan to a focused lot when the browser can't tell keyboard focus", () => {
		layOutMap();
		const map = renderMap();
		const start = readTransform(map);
		const lot = screen.getByRole("button", { name: "Bakery: for sale" });
		answerFocusVisible(lot, () => {
			throw new SyntaxError("':focus-visible' is not a valid selector");
		});

		act(() => {
			lot.focus();
		});

		expect(readTransform(map)).toBe(start);
	});

	it("leaves browser shortcuts alone when a modifier key is held", () => {
		const map = renderMap();
		const start = readTransform(map);

		for (const modifier of ["ctrlKey", "metaKey", "altKey"] as const) {
			for (const key of ["-", "+", "0", "ArrowLeft"]) {
				fireEvent.keyDown(map, { key, [modifier]: true });
			}
		}
		expect(readTransform(map)).toBe(start);
	});

	it("zooms in on a wheel up and out on a wheel down", () => {
		const map = renderMap();
		const start = readScale(map);

		fireEvent.wheel(map, { deltaY: -100 });
		expect(readScale(map)).toBeGreaterThan(start);

		fireEvent.wheel(map, { deltaY: 300 });
		expect(readScale(map)).toBeLessThan(start);
	});

	it("pans when the pointer is dragged", () => {
		const map = renderMap();
		const start = readTransform(map);

		fireEvent.pointerDown(map, { pointerId: 1, clientX: 100, clientY: 100 });
		fireEvent.pointerMove(map, { pointerId: 1, clientX: 140, clientY: 120 });
		fireEvent.pointerUp(map, { pointerId: 1 });

		expect(readTransform(map)).not.toBe(start);
	});

	it("zooms when two pointers pinch apart", () => {
		const map = renderMap();
		const start = readScale(map);

		fireEvent.pointerDown(map, { pointerId: 1, clientX: 100, clientY: 100 });
		fireEvent.pointerDown(map, { pointerId: 2, clientX: 140, clientY: 100 });
		fireEvent.pointerMove(map, { pointerId: 2, clientX: 220, clientY: 100 });

		expect(readScale(map)).toBeGreaterThan(start);
	});
});
