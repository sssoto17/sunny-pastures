import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { currentContent } from "@sunny-pastures/sim";

import { clientSim as sim } from "@/client/sim";
import { createHeldStore, renderWithStore } from "@/client/store/tests/held";

import { decorations, findDecorationReach } from "../decorations";
import { FarmMap } from "../index";
import { findFootprintBox, findOutlinePath, findStartingFrame, lots } from "../lots";
import { zoomRange } from "../view";
import { findWorld } from "../world";
import { renderMapWithHud } from "./hud";
import { findLot, getLotTile } from "./press";

const farm = sim.newFarm("farm-map");

/** The map's world: the lots and the decorations, as the map makes it (#1179). */
const world = findWorld(lots, decorations.map(findDecorationReach));
/** The farm with its dairy bought, so the dairy's lot draws its placeholder. */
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
	renderWithStore(<FarmMap onBuy={vi.fn()} onOpen={vi.fn()} />, createHeldStore(state));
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

	it("names a plot by its crop and state, and a lot for sale by its price or its Level (#1288)", () => {
		const planted = sim.apply(farm, { type: "plant", plot: 2, crop: "wheat" }, 0);
		if (!planted.ok) throw new Error(planted.reason);
		renderMap({ ...planted.state, xp: 10 });

		expect(screen.getByRole("button", { name: "Plot 3: wheat, growing" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Plot 1: empty" })).toBeTruthy();
		const { price } = currentContent.pens[0];
		expect(
			screen.getByRole("button", { name: `Buy Chicken pen, ${String(price)} coins` }),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: "Bakery, for sale, opens at Level 3" })).toBeTruthy();
	});

	it("draws a locked lot as a faint, sparse outline with no ghost and no tag (#1288)", () => {
		renderMap({ ...farm, xp: 10 });

		const bakery = screen.getByRole("button", { name: /^Bakery, for sale/ });
		expect(bakery.querySelector("img")).toBeNull();
		expect(bakery.querySelector("[data-price-tag]")).toBeNull();
		const outline = document.querySelector('[data-lot-outline="facility-1"] path');
		const { width, height } = findFootprintBox(findLot("Bakery"));
		expect(outline?.getAttribute("d")).toBe(findOutlinePath(width, height));
		expect(outline?.getAttribute("class")).toBe("fill-none stroke-scene-soil-2/45");
		expect(outline?.getAttribute("stroke-dasharray")).toBe("4 8");
	});

	it("gives a lot whose Level is reached a firmer line over a wash, its ghost and its Buy tag (#1288)", () => {
		renderMap({ ...farm, xp: 10 });

		const mill = screen.getByRole("button", { name: /^Buy Feed mill, / });
		const outline = document.querySelector('[data-lot-outline="facility-0"] path');
		expect(outline?.getAttribute("class")).toBe("fill-card/45 stroke-scene-soil-2");
		expect([
			outline?.getAttribute("stroke-width"),
			outline?.getAttribute("stroke-dasharray"),
		]).toEqual(["2.5", "8 6"]);
		const ghost = mill.querySelector<HTMLImageElement>("[data-lot-ghost]");
		expect(ghost?.getAttribute("src")).toBe("/sprites/placeholder/feed-mill.svg");
		expect(ghost?.className).toContain("opacity-32");
		const tag = document.querySelector<HTMLElement>('[data-price-tag="facility-0"]');
		expect(tag?.closest("[data-lot-labels]")).not.toBeNull();
		expect(tag?.textContent).toBe(`Buy${String(currentContent.facilities[0].price)}`);
		expect(tag?.querySelector("svg")).not.toBeNull();
	});

	it("hangs the Buy tag 4 map px under the front corner, never smaller than its real size (#1288)", () => {
		renderMap({ ...farm, xp: 10 });

		const tag = document.querySelector<HTMLElement>('[data-price-tag="pen-0"]');
		const { x, y, width, height } = findFootprintBox(findLot("Chicken pen"));
		expect(tag?.style.top).toBe(`${String(y + height + 4)}px`);
		expect([tag?.style.left, tag?.style.translate]).toEqual([`${String(x + width / 2)}px`, "-50%"]);
		expect(tag?.style.scale).toBe("max(1, calc(1 / var(--map-zoom, 1)))");
	});

	it("says which Level opens a locked lot on a tap, for 2.4 s or until the next tap (#1288)", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		renderMap();
		const tip = () => screen.queryByRole("status");

		await userEvent.click(getLotTile(/^Bakery, for sale/));
		expect(tip()?.textContent).toBe("Bakery opens at Level 3");
		expect(screen.queryByRole("dialog")).toBeNull();
		act(() => {
			vi.advanceTimersByTime(2400);
		});
		expect(tip()).toBeNull();

		await userEvent.click(getLotTile(/^Bakery, for sale/));
		fireEvent.pointerDown(document.body);
		expect(tip()).toBeNull();
		vi.useRealTimers();
	});

	it("draws the outlines under every lot and prop, over the roads (#952)", () => {
		renderMap();

		const outlines = [...document.querySelectorAll<HTMLElement>("[data-lot-outline]")];
		expect(outlines.map((each) => each.dataset["lotOutline"])).toEqual(
			expect.arrayContaining(["pen-0", "pen-1", "facility-1"]),
		);
		const firstLot = screen.getByRole("button", { name: /^Bakery, for sale/ });
		for (const outline of outlines) {
			// No z-index and before every lot in the page, so each lot and prop stacks over it.
			expect(outline.style.zIndex).toBe("");
			expect(
				outline.compareDocumentPosition(firstLot) & Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
			expect(outline.closest("button")).toBeNull();
		}
	});

	it("draws no outline on a lot that stands built", () => {
		renderMap();

		expect(document.querySelector('[data-lot-outline="barn-0"]')).toBeNull();
	});

	it("draws a placeholder in a fixed box as wide as the footprint, centred on it", () => {
		renderMap();

		const plot = screen.getByRole("img", { name: "Plot 1: empty" });
		expect(plot.getAttribute("src")).toBe("/sprites/placeholder/plot-empty.svg");
		expect([plot.getAttribute("width"), plot.getAttribute("height")]).toEqual(["128", "128"]);
		expect(plot.style.top).toBe(`${String((74 - 128) / 2)}px`);
	});

	it("draws real art at its natural size × 1/2 (#1067, #1274), bottom centre on the footprint's bottom corner", () => {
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
		expect(readArtScale(plot)).toBeCloseTo(1 / 2, 5);
	});

	it("draws the dairy's ghost where its storehouse will stand, not on the lot's front corner (#1497)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap({ ...farm, xp: 270 });

		const lot = screen.getByRole("button", { name: /^Buy Dairy, / });
		const ghost = lot.querySelector<HTMLImageElement>("[data-lot-ghost]");
		expect(ghost?.getAttribute("src")).toBe(
			"https://art.example.test/sprites/props/hay_storehouse_2.webp",
		);
		// The storehouse stands at 9.75,4.625: (392, 568.875). The lot's box is x 320..576, y 444..592.
		const { left, bottom, transformOrigin } = ghost?.style ?? {};
		expect({ left, bottom, transformOrigin }).toEqual({
			left: "72px",
			bottom: "23.125px",
			transformOrigin: "center bottom",
		});
		expect(ghost === null ? null : readArtScale(ghost)).toBeCloseTo(1 / 2, 5);
	});

	it("stands every other ghost on its lot's front corner", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap({ ...farm, xp: 10 });

		const mill = screen.getByRole("button", { name: /^Buy Feed mill, / });
		const ghost = mill.querySelector<HTMLImageElement>("[data-lot-ghost]");
		expect([ghost?.style.left, ghost?.style.bottom]).toEqual(["50%", "0px"]);
	});

	it.each([
		{ name: "Chicken pen", xp: 10, owner: "chickenPen", count: 5 },
		{ name: "Cow pen", xp: 145, owner: "cowPen", count: 7 },
	])(
		"draws the $name's ghost as the parts it shows once bought, each where it will stand (#1522)",
		({ name, xp, owner, count }) => {
			vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
			renderMap({ ...farm, xp });

			const lot = screen.getByRole("button", { name: new RegExp(`^Buy ${name}, `) });
			const ghosts = [...lot.querySelectorAll<HTMLImageElement>("[data-lot-ghost]")];
			const parts = decorations.filter(
				(each) => each.owner === owner && each.isPart && each.fromSize === 1,
			);
			expect(parts).toHaveLength(count);
			expect(ghosts.map(({ src, style }) => [src, style.left, style.top])).toEqual(
				parts.map(({ path, x, y }) => [
					`https://art.example.test/sprites/${path}`,
					// jsdom keeps a length to 6 digits.
					`${String(Number(x.toPrecision(6)))}px`,
					`${String(Number(y.toPrecision(6)))}px`,
				]),
			);
			// The group fades as one picture, from the map's origin, which the parts are placed from.
			const group = ghosts[0]?.parentElement;
			const box = findFootprintBox(findLot(name));
			expect(group?.className).toContain("opacity-32");
			expect([group?.style.left, group?.style.top]).toEqual([
				`${String(-box.x)}px`,
				`${String(-box.y)}px`,
			]);
			// It is no scenery yet: nothing finds it as the bought pen's part.
			expect(lot.querySelector("[data-decoration]")).toBeNull();
		},
	);

	it("draws a pen's ghost as its placeholder while the art is unset", () => {
		renderMap({ ...farm, xp: 10 });

		const lot = screen.getByRole("button", { name: /^Buy Chicken pen, / });
		const ghosts = [...lot.querySelectorAll<HTMLImageElement>("[data-lot-ghost]")];
		expect(ghosts.map((ghost) => ghost.getAttribute("src"))).toEqual([
			"/sprites/placeholder/chicken-pen.svg",
		]);
	});

	it("draws the dairy's placeholder in the same fixed box as every other lot's when the art is unset", () => {
		renderMap(farmWithDairy);

		const dairy = screen.getByRole("img", { name: "Dairy" });
		expect(dairy.getAttribute("src")).toBe("/sprites/placeholder/props/hay_storehouse_2.svg");
		expect([dairy.getAttribute("width"), dairy.getAttribute("height")]).toEqual(["256", "256"]);
		expect(dairy.style.top).toBe(`${String((148 - 256) / 2)}px`);
		expect(dairy.style.transform).toBe("");
	});

	it("draws a lot whose art fails to load as its placeholder, in the placeholder's fixed box (#1036)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();

		const barn = screen.getByRole("img", { name: "Barn" });
		fireEvent.error(barn);
		expect(barn.getAttribute("src")).toBe("/sprites/placeholder/barn-building.svg");
		expect([barn.getAttribute("width"), barn.getAttribute("height")]).toEqual(["256", "256"]);
		expect(barn.style.transform).toBe("");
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

		// The starting lots' frame is 768 × 461 px, centred on every lot's middle (224, 314.5);
		// 1440 px is the tighter side.
		const scale = readScale(map);
		const offset = readOffset(map);
		expect(scale).toBeCloseTo((0.875 * 1440) / 768);
		expect(offset.x + 224 * scale).toBeCloseTo(720, 2);
		expect(offset.y + 314.5 * scale).toBeCloseTo(450, 2);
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
		const { map, publish } = renderMapWithHud(farm);
		const start = readOffset(map);

		publish({ top: 200, right: 0, bottom: 0, left: 0 });
		const framed = readOffset(map);
		expect(framed.y).toBeGreaterThan(start.y);

		fireEvent.keyDown(map, { key: "ArrowLeft" });
		const panned = readOffset(map);
		publish({ top: 240, right: 0, bottom: 0, left: 0 });
		expect(readOffset(map).x).toBe(panned.x);

		await userEvent.click(screen.getByRole("button", { name: "Recentre" }));
		expect(readOffset(map).x).not.toBe(panned.x);
	});

	it("centres the starting lots in the box a phone's top row and rail leave (#1177)", () => {
		const frame = findStartingFrame();
		const readMiddle = (map: HTMLElement) => {
			const scale = readScale(map);
			const { x, y } = readOffset(map);
			return {
				x: x + (frame.x + frame.width / 2) * scale,
				y: y + (frame.y + frame.height / 2) * scale,
			};
		};
		layOutMap(360, 720);
		const phone = renderMapWithHud(farm);
		phone.publish({ top: 76, right: 76, bottom: 0, left: 0 });
		expect(readMiddle(phone.map).x).toBeCloseTo((360 - 76) / 2);
		// The world is shorter than the phone's screen, so the clamp centres it, and the props behind
		// the barn raise its top by 65.5 px over the lots' (#952): the lots sit half that lower.
		expect(readMiddle(phone.map).y).toBeCloseTo((76 + 720) / 2 + (65.5 / 2) * readScale(phone.map));
	});

	it("clamps again when the HUD's box shrinks, so no plain band shows above the world (#950)", () => {
		layOutMap(1280, 800);
		const { map, publish } = renderMapWithHud(farm);
		const readWorldTop = () => readOffset(map).y + world.y * readScale(map);
		// The away summary grows the HUD's box: the camera can pan the world's top down to its edge.
		publish({ top: 300, right: 0, bottom: 0, left: 0 });
		for (let i = 0; i < 30; i++) fireEvent.keyDown(map, { key: "ArrowUp" });
		expect(readWorldTop()).toBeCloseTo(300);

		publish({ top: 100, right: 0, bottom: 0, left: 0 });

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

	it("zooms out no further than the whole world fitting the screen (#1040), and clamps again on a resize", () => {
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
		expect(readScale(map)).toBeCloseTo(2160 / world.height);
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

	// A browser may count the focus a closing popover restores as focus-visible, so after a tap
	// the lot's focus pans nothing: opening a plot never pans the map (#1091).
	it.each([
		{ input: "a key", isPointer: false, isPanned: true },
		{ input: "a tap", isPointer: true, isPanned: false },
	])("pans to a lot that takes focus after $input: $isPanned", ({ isPointer, isPanned }) => {
		layOutMap();
		const map = renderMap();
		const start = readTransform(map);
		const lot = screen.getByRole("button", { name: /^Bakery, for sale/ });
		answerFocusVisible(lot, () => true);
		// The Tab is pressed outside the map, as the first one from the HUD is.
		fireEvent.keyDown(document.body, { key: "Tab" });
		if (isPointer) fireEvent.pointerDown(lot);

		act(() => {
			lot.focus();
		});

		expect(readTransform(map) !== start).toBe(isPanned);
	});

	it("stays where it is as a lot's offer opens (#1439)", async () => {
		// A phone-sized map, where the pen stands low on the screen.
		layOutMap(400, 600);
		const map = renderMap({ ...farm, xp: 10 });
		const start = readTransform(map);

		await userEvent.click(getLotTile(/^Buy Chicken pen, /));

		expect(screen.getByRole("dialog", { name: "Chicken pen" })).toBeDefined();
		expect(readTransform(map)).toBe(start);
	});

	it("pans to a goods token that takes keyboard focus, which stands above its lot (#1133)", () => {
		layOutMap();
		const pen = { trough: 0, animals: [{ status: "idle" as const }], products: 1 };
		const map = renderMap({ ...farm, pens: [pen, null] });
		const start = readOffset(map);
		const scale = readScale(map);
		// The token's middle stands 150 content px above the chicken pen's footprint's middle.
		const penLot = lots.find((lot) => lot.kind === "pen" && lot.index === 0);
		if (penLot === undefined) throw new Error("The chicken pen has no lot.");
		const { x, y, width, height } = findFootprintBox(penLot);
		const above = { x: x + width / 2, y: y + height / 2 - 150 };
		const token = screen.getByRole("button", { name: "Collect 1 egg from the chicken pen" });
		// Its own box: a spy on the instance would reuse layOutMap's spy on the prototype.
		const box = DOMRect.fromRect({
			x: start.x + above.x * scale - 20,
			y: start.y + above.y * scale - 20,
			width: 40,
			height: 40,
		});
		token.getBoundingClientRect = () => box;
		answerFocusVisible(token, () => true);
		fireEvent.keyDown(document.body, { key: "Tab" });

		act(() => {
			token.focus();
		});

		// The token's middle, not the footprint's, now sits in the visible part's middle, (50, 50).
		const offset = readOffset(map);
		expect(offset.x + above.x * scale).toBeCloseTo(50);
		expect(offset.y + above.y * scale).toBeCloseTo(50);
	});

	it("doesn't pan to a focused lot when the browser can't tell keyboard focus", () => {
		layOutMap();
		const map = renderMap();
		const start = readTransform(map);
		const lot = screen.getByRole("button", { name: /^Bakery, for sale/ });
		answerFocusVisible(lot, () => {
			throw new SyntaxError("':focus-visible' is not a valid selector");
		});
		fireEvent.keyDown(map, { key: "Tab" });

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

	it("pans once a press is 4 px from where it began, however slowly, and the whole way (#1177)", () => {
		const map = renderMap();
		const start = readOffset(map);

		fireEvent.pointerDown(map, { pointerId: 1, clientX: 100, clientY: 100 });
		for (const x of [101, 102, 103]) {
			fireEvent.pointerMove(map, { pointerId: 1, clientX: x, clientY: 100 });
		}
		expect(readOffset(map)).toEqual(start);
		expect(map.hasAttribute("data-dragging")).toBe(false);

		fireEvent.pointerMove(map, { pointerId: 1, clientX: 104, clientY: 100 });
		expect(readOffset(map).x).toBeCloseTo(start.x + 4);
		expect(map.hasAttribute("data-dragging")).toBe(true);

		fireEvent.pointerUp(map, { pointerId: 1 });
		expect(map.hasAttribute("data-dragging")).toBe(false);
	});

	it("zooms in 1.6 times on a double tap on the grass, and back to the start past twice it (#1177)", () => {
		const map = renderMap();
		const start = readScale(map);
		const tap = (target: HTMLElement, at: number) => {
			fireEvent.pointerDown(target, {
				pointerId: at,
				pointerType: "touch",
				clientX: 10,
				clientY: 10,
			});
			fireEvent.pointerUp(target, {
				pointerId: at,
				pointerType: "touch",
				clientX: 10,
				clientY: 10,
			});
		};

		tap(getLotTile(/^Plot 1/), 1);
		tap(getLotTile(/^Plot 1/), 2);
		expect(readScale(map)).toBe(start);

		tap(map, 3);
		tap(map, 4);
		expect(readScale(map)).toBeCloseTo(start * 1.6);

		tap(map, 5);
		tap(map, 6);
		tap(map, 7);
		tap(map, 8);
		expect(readScale(map)).toBe(start);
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
