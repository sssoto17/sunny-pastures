import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { currentContent } from "@sunny-pastures/sim";

import { clientSim as sim } from "@/client/sim";
import { FarmProvider } from "@/client/store/context";
import { createHeldStore, renderWithStore } from "@/client/store/tests/held";
import { LayoutProvider, type HudInset } from "@/components/layout";
import { PublishHudInset } from "@/components/layout/tests/publish";

import { FarmMap } from "../index";
import { lots } from "../lots";
import { zoomRange } from "../view";
import { findWorld } from "../world";

const farm = sim.newFarm("farm-map");
/** The farm with its dairy bought, so the dairy's lot draws its sprite (#951). */
const farmWithDairy = {
	...farm,
	facilities: [
		null,
		null,
		{ tier: 1, jobs: [], lastRecipe: null, addOns: { loop: false, collector: false } },
	],
};

// jsdom has no pointer capture; the drag asks for it once a press becomes a drag.
beforeAll(() => {
	HTMLElement.prototype.setPointerCapture = vi.fn();
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

function renderMap(state = farm) {
	renderWithStore(<FarmMap level={1} onBuy={vi.fn()} onOpen={vi.fn()} />, createHeldStore(state));
	return screen.getByRole("group", { name: "Farm map" });
}

/**
 * Renders the map under the layout context `Game` provides, with the HUD's inset at none; the
 * returned function publishes a new one, as the HUD does when its box changes.
 */
function renderMapWithHud() {
	const store = createHeldStore(farm);
	const wrapper = ({ children }: { readonly children: ReactNode }) => (
		<FarmProvider value={store}>
			<LayoutProvider>{children}</LayoutProvider>
		</FarmProvider>
	);
	const showMap = (inset: HudInset | null) => (
		<>
			<FarmMap level={1} onBuy={vi.fn()} onOpen={vi.fn()} />
			<PublishHudInset inset={inset} />
		</>
	);
	const { rerender } = render(showMap(null), { wrapper });
	const publish = (inset: HudInset) => {
		rerender(showMap(inset));
	};
	return { map: screen.getByRole("group", { name: "Farm map" }), publish };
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

/**
 * The scale in a real sprite's `translateX(-50%) scale(<n>)`, or NaN when it has another shape. jsdom
 * keeps the number to 6 digits, so compare it with `toBeCloseTo(…, 5)`.
 */
function readArtScale(sprite: HTMLElement): number {
	const [, scale] = /^translateX\(-50%\) scale\(([\d.]+)\)$/.exec(sprite.style.transform) ?? [];
	return Number(scale);
}

function readScale(map: HTMLElement): number {
	return Number(/scale\(([\d.]+)\)/.exec(readTransform(map))?.[1]);
}

/** Where the content's origin sits in the map, in px: the transform's `translate`. */
function readOffset(map: HTMLElement): { x: number; y: number } {
	const [x, y] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(readTransform(map))?.slice(1) ?? [];
	return { x: Number(x), y: Number(y) };
}

describe("FarmMap lots", () => {
	it("puts every lot in the Tab order, each with an accessible name", async () => {
		renderMap();

		const buttons = screen
			.getAllByRole("button")
			.filter((b) => b.querySelector("[data-lot-tile]") !== null);
		expect(buttons).toHaveLength(lots.length);

		await userEvent.tab();
		expect(document.activeElement).toBe(screen.getByRole("group", { name: "Farm map" }));
		await userEvent.tab();
		expect(document.activeElement).toBe(buttons[0]);
		for (const button of buttons) {
			expect(button.querySelector("img")?.getAttribute("alt") ?? button.textContent).toMatch(/\S/);
		}
	});

	it("names a plot by its crop and state, and a lot not yet bought as for sale", () => {
		const planted = sim.apply(farm, { type: "plant", plot: 2, crop: "wheat" }, 0);
		if (!planted.ok) throw new Error(planted.reason);
		renderMap({ ...planted.state, pens: [], facilities: [] });

		expect(screen.getByRole("button", { name: "Plot 3: wheat, growing" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Plot 1: empty" })).toBeTruthy();
		const { price } = currentContent.pens[0];
		expect(
			screen.getByRole("button", { name: `Chicken pen: for sale, ${String(price)} coins` }),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: /^Bakery: for sale/ })).toBeTruthy();
	});

	it("draws a lot for sale as its footprint's dashed outline, with a coin and its price (#950)", () => {
		renderMap({ ...farm, pens: [], facilities: [] });

		const bakery = screen.getByRole("button", { name: /^Bakery: for sale/ });
		expect(bakery.querySelector("img")).toBeNull();
		const outline = bakery.querySelector("polygon");
		expect(outline?.getAttribute("class")).toContain("stroke-scene-soil");
		expect(outline?.getAttribute("stroke-dasharray")).toMatch(/\d/);
		const badge = bakery.parentElement?.querySelector("[data-tone]");
		expect(badge?.textContent).toBe(currentContent.facilities[1].price.toLocaleString("en"));
		expect(badge?.querySelector("svg")).not.toBeNull();
	});

	it("draws a placeholder in a fixed box as wide as the footprint, centred on it", () => {
		renderMap();

		const plot = screen.getByRole("img", { name: "Plot 1: empty" });
		expect(plot.getAttribute("src")).toBe("/sprites/placeholder/plot-empty.svg");
		expect([plot.getAttribute("width"), plot.getAttribute("height")]).toEqual(["128", "128"]);
		expect(plot.style.top).toBe(`${String((74 - 128) / 2)}px`);
	});

	it("draws real art at its natural size × 1/6 (#1067), bottom centre on the footprint's bottom corner", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();

		const plot = screen.getByRole("img", { name: "Plot 1: empty" });
		expect(plot.getAttribute("src")).toBe("https://art.example.test/sprites/plot-empty.webp");
		expect(plot.hasAttribute("width") || plot.hasAttribute("height")).toBe(false);
		const { position, left, bottom, transformOrigin } = plot.style;
		expect({ position, left, bottom, transformOrigin }).toEqual({
			position: "absolute",
			left: "50%",
			bottom: "0px",
			transformOrigin: "center bottom",
		});
		expect(readArtScale(plot)).toBeCloseTo(1 / 6, 5);
	});

	it("draws the dairy's real art at its entry's scale, on the same bottom-centre anchor (#951)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap(farmWithDairy);

		const dairy = screen.getByRole("img", { name: "Dairy" });
		expect(dairy.getAttribute("src")).toBe("https://art.example.test/sprites/dairy.webp");
		expect(readArtScale(dairy)).toBeCloseTo(256 / 404, 5);
		const { left, bottom, transformOrigin } = dairy.style;
		expect({ left, bottom, transformOrigin }).toEqual({
			left: "50%",
			bottom: "0px",
			transformOrigin: "center bottom",
		});
	});

	it("draws the dairy's placeholder in the same fixed box as every other lot's when the art is unset", () => {
		renderMap(farmWithDairy);

		const dairy = screen.getByRole("img", { name: "Dairy" });
		expect(dairy.getAttribute("src")).toBe("/sprites/placeholder/dairy.svg");
		expect([dairy.getAttribute("width"), dairy.getAttribute("height")]).toEqual(["256", "256"]);
		expect(dairy.style.top).toBe(`${String((148 - 256) / 2)}px`);
		expect(dairy.style.transform).toBe("");
	});

	it("draws a lot whose art fails to load as its placeholder, in the placeholder's fixed box (#1036)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap(farmWithDairy);

		const dairy = screen.getByRole("img", { name: "Dairy" });
		fireEvent.error(dairy);
		expect(dairy.getAttribute("src")).toBe("/sprites/placeholder/dairy.svg");
		expect([dairy.getAttribute("width"), dairy.getAttribute("height")]).toEqual(["256", "256"]);
		expect(dairy.style.transform).toBe("");
	});

	it("tiles the ground with the placeholder grass when the grass art fails to load (#1036)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const map = renderMap();
		const ground = map.querySelector<HTMLElement>("[data-ground]");
		const probe = map.querySelector<HTMLImageElement>("img[hidden]");
		expect(ground?.style.backgroundImage).toContain(
			"https://art.example.test/sprites/grass-tile.webp",
		);
		expect(probe?.getAttribute("src")).toBe("https://art.example.test/sprites/grass-tile.webp");

		if (probe !== null) fireEvent.error(probe);
		expect(ground?.style.backgroundImage).toContain("/sprites/placeholder/grass-tile.svg");
		expect(ground?.style.backgroundImage).not.toContain(".webp");
	});

	it("stacks lots back to front by their coordinates", () => {
		renderMap();

		const zIndex = (name: string) =>
			Number(screen.getByRole("button", { name }).parentElement?.style.zIndex);
		expect(zIndex("Plot 6: empty")).toBeGreaterThan(zIndex("Plot 1: empty"));
	});
});

describe("FarmMap camera", () => {
	it("opens on the starting lots' zoom, centred on the middle of every lot (#1039, #1084)", () => {
		layOutMap(1440, 900);
		const map = renderMap();

		// The starting lots' frame is 512 × 387 px, centred on every lot's middle (192, 259);
		// 900 px is the tighter side.
		const scale = readScale(map);
		const offset = readOffset(map);
		expect(scale).toBeCloseTo((0.875 * 900) / 387);
		expect(offset.x + 192 * scale).toBeCloseTo(720, 2);
		expect(offset.y + 259 * scale).toBeCloseTo(450, 2);
	});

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

	it("pans with the arrow keys and recentres to the first view with 0 or the button (#1080, #1084)", async () => {
		layOutMap(1440, 900);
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

	it("frames the starting lots below the HUD once it first publishes its box, then only clamps (#612)", async () => {
		layOutMap(1280, 800);
		const { map, publish } = renderMapWithHud();
		const start = readOffset(map);

		publish({ top: 200, left: 0 });
		const framed = readOffset(map);
		expect(framed.y).toBeGreaterThan(start.y);

		fireEvent.keyDown(map, { key: "ArrowLeft" });
		const panned = readOffset(map);
		publish({ top: 240, left: 0 });
		expect(readOffset(map).x).toBe(panned.x);

		await userEvent.click(screen.getByRole("button", { name: "Recentre" }));
		expect(readOffset(map).x).not.toBe(panned.x);
	});

	it("clamps again when the HUD's box shrinks, so no plain band shows above the world (#950)", () => {
		layOutMap(1280, 800);
		const world = findWorld(lots);
		const { map, publish } = renderMapWithHud();
		const readWorldTop = () => readOffset(map).y + world.y * readScale(map);
		// The away summary grows the HUD's box: the camera can pan the world's top down to its edge.
		publish({ top: 300, left: 0 });
		for (let i = 0; i < 30; i++) fireEvent.keyDown(map, { key: "ArrowUp" });
		expect(readWorldTop()).toBeCloseTo(300);

		publish({ top: 100, left: 0 });

		expect(readWorldTop()).toBeCloseTo(100);
	});

	it("pans each way with its arrow key, and back again with the opposite one", () => {
		const map = renderMap();
		const start = readOffset(map);

		fireEvent.keyDown(map, { key: "ArrowLeft" });
		const left = readOffset(map);
		expect(left.x).toBeGreaterThan(start.x);
		expect(left.y).toBe(start.y);
		fireEvent.keyDown(map, { key: "ArrowRight" });
		expect(readOffset(map)).toEqual(start);

		fireEvent.keyDown(map, { key: "ArrowDown" });
		const down = readOffset(map);
		expect(down.y).toBeLessThan(start.y);
		expect(down.x).toBe(start.x);
		fireEvent.keyDown(map, { key: "ArrowUp" });
		expect(readOffset(map)).toEqual(start);
	});

	it("zooms out no further than the world filling the screen, and clamps again on a resize", () => {
		const world = findWorld(lots);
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
		const lot = screen.getByRole("button", { name: /^Bakery: for sale/ });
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
		const lot = screen.getByRole("button", { name: /^Bakery: for sale/ });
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
