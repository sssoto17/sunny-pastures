import { cleanup, fireEvent, screen } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Action, FarmState, OwnedFacility, OwnedPen } from "@sunny-pastures/sim";

import { artUrl } from "@/client/art/tests/artUrl";
import { checkAction, clientSim as sim } from "@/client/sim";
import { defaultArtScale } from "@/client/sprites";
import { createHeldStore, holdFarm, renderWithStore } from "@/client/store/tests/held";

import { decorations } from "../decorations";
import { FarmMap } from "../index";
import { tileSize } from "../lots";
import { Scenery } from "../scenery";

const farm = sim.newFarm("farm-scenery");

const bakery: OwnedFacility = {
	tier: 1,
	jobs: [],
	lastRecipe: null,
	addOns: { loop: false, collector: false },
};
const cowPen: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };

/** The farm with the bakery bought, and the cow pen too when `hasCowPen`. */
function buyBuildings(hasCowPen: boolean): FarmState {
	return {
		...farm,
		facilities: [null, bakery, null],
		pens: hasCowPen ? [null, cowPen] : farm.pens,
	};
}

/** The farm `action` leaves, as the sim's own rules have it. */
function apply(state: FarmState, action: Action): FarmState {
	const check = checkAction(state, action);
	if (!check.ok) throw new Error(`The sim refused ${action.type}.`);

	return check.state;
}

afterEach(() => {
	vi.unstubAllEnvs();
});

function setArt() {
	vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
}

function renderMap(state: FarmState = farm) {
	renderWithStore(<FarmMap onBuy={vi.fn()} onOpen={vi.fn()} />, createHeldStore(state));
	return screen.getByRole("group", { name: "Farm map" });
}

function listDrawn(map: HTMLElement): HTMLImageElement[] {
	return [...map.querySelectorAll<HTMLImageElement>("img[data-decoration]")];
}

function readKeys(map: HTMLElement): string[] {
	return listDrawn(map).map((img) => img.dataset["decoration"] ?? "");
}

describe("Scenery", () => {
	it("drops a pen's larger trough and its new hay in as it is bought, never as it loads (#1527)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.test");
		vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
		const animate = vi.fn();
		HTMLElement.prototype.animate = animate;
		const grow = (troughCapacity: number) => ({
			...buyBuildings(true),
			pens: [null, { ...cowPen, troughCapacity }],
		});
		const store = createHeldStore(buyBuildings(false));
		renderWithStore(<Scenery layer="props" />, store);

		holdFarm(store, grow(1));
		expect(animate).not.toHaveBeenCalled();
		holdFarm(store, grow(3));
		const dropped = animate.mock.contexts.map((each) =>
			each instanceof HTMLElement ? each.dataset["decoration"]?.split("@")[0] : null,
		);
		expect(dropped.toSorted()).toEqual(["props/feed_trough_1.webp", "props/haystack_1.webp"]);

		Reflect.deleteProperty(HTMLElement.prototype, "animate");
		vi.restoreAllMocks();
	});

	it("draws no decoration, and no placeholder for one, while the art is unset (#1179)", () => {
		const map = renderMap(buyBuildings(true));

		expect(listDrawn(map)).toEqual([]);
		expect(map.querySelector('img[src*="props/"], img[src*="roads/"]')).toBeNull();
	});

	it("draws nature, the map's roads and props and the order stall's basket on a new farm", () => {
		setArt();
		const keys = readKeys(renderMap());

		// 44 road pieces and 9 fills, 42 props and the basket (#952, #1497, #1241).
		expect(keys).toHaveLength(96);
		expect(keys).toContain("props/carrot_basket_1.webp@1.8125,5.9375");
		expect(keys).not.toContain("props/feed_trough_1.webp@7,-1");
		expect(keys).toContain("roads/road_dirt_brown_corner_nw_ne_1.webp@9,0");
		expect(keys).toContain("roads/road_stepping_stone_end_ne_1.webp@3,3");
		expect(keys).toContain("props/scarecrow_1.webp@6,3");
		expect(keys.filter((key) => key.includes("cobblestone"))).toEqual([]);
		expect(keys).not.toContain("props/wood_bench_1.webp@5,-1.5");
		expect(keys).not.toContain("props/milk_can_1.webp@9.5,-0.5");
	});

	it("adds the cobblestones, the bench and the well with the bakery, and the cow pen's with it", () => {
		setArt();
		const withBakery = readKeys(renderMap(buyBuildings(false)));

		// The cobblestones' 10 pieces and 3 fills, the bench and the well.
		expect(withBakery).toHaveLength(111);
		expect(withBakery.filter((key) => key.includes("cobblestone"))).toHaveLength(13);
		expect(withBakery).toContain("props/wood_bench_1.webp@5,-1.5");
		expect(withBakery).not.toContain("props/milk_can_1.webp@6.09375,-0.21875");
	});

	it("adds the cow pen's 7 parts and 3 decorations once it is bought (#952, #1241)", () => {
		setArt();

		expect(readKeys(renderMap(buyBuildings(true)))).toContain(
			"props/milk_can_1.webp@6.09375,-0.21875",
		);
		expect(listDrawn(screen.getByRole("group", { name: "Farm map" }))).toHaveLength(121);
	});

	it.each([
		{
			pen: 0,
			props: ["filled_sack_1.webp@5.140625,5.5", "filled_sack_1.webp@5.015625,5.3125"],
		},
		{
			pen: 1,
			props: ["haystack_1.webp@7.03125,-1.96875", "straw_cart_1.webp@8.34375,0.40625"],
		},
	])(
		"adds a prop to pen $pen as each trough upgrade is bought, and shows it on load (#1241)",
		({ pen, props }) => {
			setArt();
			const [second, third] = props.map((prop) => `props/${prop}`);
			const rich = { ...farm, xp: 1_000_000, coins: 1_000_000 };
			const listAdded = () => {
				const keys = readKeys(document.body);
				return [second, third].filter((key) => keys.includes(key ?? ""));
			};
			const bought = apply(rich, { type: "buyPen", pen });
			const once = apply(bought, { type: "upgradeTrough", pen });
			const twice = apply(once, { type: "upgradeTrough", pen });
			const store = createHeldStore(rich);
			renderWithStore(<Scenery layer="props" />, store);
			expect(listAdded()).toEqual([]);

			holdFarm(store, bought);
			expect(listAdded()).toEqual([]);
			holdFarm(store, once);
			expect(listAdded()).toEqual([second]);
			holdFarm(store, twice);
			expect(listAdded()).toEqual([second, third]);

			cleanup();
			renderWithStore(<Scenery layer="props" />, createHeldStore(twice));
			expect(listAdded()).toEqual([second, third]);
		},
	);

	it("adds the dairy's 3 parts and 3 decorations once it is bought, its map props there before (#1497)", () => {
		setArt();
		const before = readKeys(renderMap());
		cleanup();
		const after = readKeys(renderMap({ ...farm, facilities: [null, null, bakery] }));

		expect(before).toContain("props/hay_bale_1.webp@10.1875,1.53125");
		expect(after.filter((key) => !before.includes(key)).sort()).toEqual([
			"props/grain_bin_1.webp@10.28125,4.171875",
			"props/hay_storehouse_2.webp@9.75,4.625",
			"props/milk.webp@9.6875,3.71875",
			"props/milk_can_1.webp@9.6875,2.25",
			"props/milk_can_1.webp@9.96875,2.140625",
			"props/wash_tub_1.webp@11.03125,3.796875",
		]);
	});

	it("breathes a working dairy's storehouse, and nothing else, from where it stands (#1497)", () => {
		setArt();
		const running = { status: "running", recipe: "cream", readyAt: farm.time + 60_000 } as const;
		const store = createHeldStore({ ...farm, facilities: [null, null, bakery] });
		renderWithStore(<Scenery layer="props" />, store);
		const listBreathing = () =>
			[...document.querySelectorAll<HTMLElement>("img[data-decoration]")]
				.filter((img) => img.className.includes("building-breathe"))
				.map((img) => img.dataset["decoration"]);
		expect(listBreathing()).toEqual([]);

		holdFarm(store, { ...farm, facilities: [null, null, { ...bakery, jobs: [running] }] });

		expect(listBreathing()).toEqual(["props/hay_storehouse_2.webp@9.75,4.625"]);
	});

	it("serves each picture from the art bucket's roads/ or props/ folder", () => {
		setArt();
		const [road] = listDrawn(renderMap());

		expect(road?.getAttribute("src")).toBe(artUrl("roads/road_dirt_brown_corner_se_ne_1.webp"));
	});

	it("loads after the lots: lazily, at low priority and decoded off the main thread (#1256)", () => {
		setArt();

		for (const img of listDrawn(renderMap(buyBuildings(true)))) {
			expect(img.getAttribute("loading")).toBe("lazy");
			expect(img.getAttribute("fetchpriority")).toBe("low");
			expect(img.getAttribute("decoding")).toBe("async");
		}
	});

	it("loads with crossOrigin, as the hit board reads a part's mask, so one request serves both (#1256)", () => {
		setArt();

		for (const img of listDrawn(renderMap(buyBuildings(true)))) {
			expect(img.getAttribute("crossorigin")).toBe("anonymous");
		}
	});

	it("stands a prop's bottom centre on its position at its size × 1/2, with its depth", () => {
		setArt();
		renderMap();
		const sign = document.querySelector<HTMLElement>(
			'[data-decoration="props/crops_sign_1.webp@2.5,1.5"]',
		);

		const { position, left, top, transform, transformOrigin, zIndex } = sign?.style ?? {};
		expect({ position, left, top, transformOrigin, zIndex }).toEqual({
			position: "absolute",
			left: "128px",
			top: "185px",
			transformOrigin: "0px 0px",
			zIndex: "4",
		});
		const [, scale] = /^scale\(([\d.]+)\) translate\(-50%, -100%\)$/.exec(transform ?? "") ?? [];
		expect(Number(scale)).toBeCloseTo(0.73 / 2, 5);
	});

	it("crops a flat piece's diamond by 4/3 art px, 2/3 drawn px as before the v3 export, and grows it 1 px past its tile (#1244, #1274)", () => {
		setArt();
		renderMap();
		const key = "roads/road_dirt_brown_corner_nw_ne_1.webp@9,0";
		const piece = decorations.find((each) => each.key === key);
		const { left, top, transform, clipPath } =
			document.querySelector<HTMLElement>(`[data-decoration="${key}"]`)?.style ?? {};
		const [, scale] = /^scale\(([\d.]+)\) translate\(-50%, -100%\)$/.exec(transform ?? "") ?? [];
		const growth = Number(scale) / defaultArtScale;
		const centre = Number.parseFloat(top ?? "") - (tileSize.height / 2) * growth;

		// The art at `defaultArtScale` fills its tile, so its diamond is the tile's in art px.
		const art = {
			width: tileSize.width / defaultArtScale,
			height: tileSize.height / defaultArtScale,
		};
		const clip = readClip(clipPath ?? "");
		expect(clip.centre.x).toBeCloseTo(art.width / 2, 2);
		expect(clip.centre.fromBottom).toBeCloseTo(art.height / 2, 2);
		expect(clip.halfHeight / clip.halfWidth).toBeCloseTo(art.height / art.width, 3);
		expect(findEdgeDistance(art) - findEdgeDistance(clip)).toBeCloseTo(4 / 3, 2);
		expect((findEdgeDistance(art) - findEdgeDistance(clip)) * defaultArtScale).toBeCloseTo(
			2 / 3,
			2,
		);
		// Drawn at its scale, the cropped diamond's edge sits 1 px past its tile's, its middle on the
		// tile's middle, so roads still line up with the lots.
		expect(findEdgeDistance(clip) * Number(scale) - findEdgeDistance(tileSize)).toBeCloseTo(1, 2);
		expect(left).toBe(`${String(piece?.x)}px`);
		expect(centre).toBeCloseTo((piece?.y ?? Number.NaN) - tileSize.height / 2, 3);
	});

	it("gives every road piece a box its crop lies in before its art loads, so Chromium's lazy loader sees it in view (#1336)", () => {
		setArt();
		const roads = listDrawn(renderMap(buyBuildings(true))).filter((img) =>
			img.dataset["decoration"]?.startsWith("roads/"),
		);

		expect(roads.length).toBeGreaterThan(0);
		for (const road of roads) {
			// Art not loaded yet has no size of its own, so its box is its minimum size.
			const width = Number.parseFloat(road.style.minWidth);
			const height = Number.parseFloat(road.style.minHeight);
			const { centre, halfWidth, halfHeight } = readClip(road.style.clipPath);
			expect(centre.x - halfWidth).toBeGreaterThanOrEqual(0);
			expect(centre.x + halfWidth).toBeLessThanOrEqual(width);
			expect(centre.fromBottom - halfHeight).toBeGreaterThanOrEqual(0);
			expect(centre.fromBottom + halfHeight).toBeLessThanOrEqual(height);
			// No larger than the art (256 × 148 in the v3 export), or it would stretch it.
			expect({ width, height }).toEqual({ width: 256, height: 148 });
		}
	});

	it("crops no prop", () => {
		setArt();
		const map = renderMap(buyBuildings(true));
		const props = listDrawn(map).filter((img) => img.dataset["decoration"]?.startsWith("props/"));

		expect(props.length).toBeGreaterThan(0);
		for (const prop of props) expect(prop.style.clipPath).toBe("");
	});

	it("mirrors a flipped prop left to right, about its bottom centre (#952)", () => {
		setArt();
		renderMap(buyBuildings(true));
		const fence = document.querySelector<HTMLElement>(
			'[data-decoration="props/wooden_fence_1.webp@7.75,-2.25"]',
		);

		expect(fence?.style.transform).toMatch(/^scale\(-([\d.]+), \1\) translate\(-50%, -100%\)$/);
	});

	it("lays the roads under every lot and stacks the props with the lots by depth", () => {
		setArt();
		const map = renderMap();
		const content = map.firstElementChild as HTMLElement;
		const children = [...content.children] as HTMLElement[];
		const firstLot = children.findIndex((child) => child.querySelector("button") !== null);
		const roads = children.filter((child) => child.dataset["decoration"]?.startsWith("roads/"));
		const props = children.filter((child) => child.dataset["decoration"]?.startsWith("props/"));

		expect(roads).toHaveLength(53);
		for (const road of roads) {
			expect(children.indexOf(road)).toBeLessThan(firstLot);
			expect(road.style.zIndex).toBe("");
		}
		expect(props).toHaveLength(43);
		for (const prop of props) {
			expect(children.indexOf(prop)).toBeGreaterThan(firstLot);
			expect(prop.style.zIndex).not.toBe("");
		}
	});

	it("takes no pointer events and is hidden from assistive technology", () => {
		setArt();
		const map = renderMap(buyBuildings(true));

		for (const img of listDrawn(map)) {
			expect(img.style.pointerEvents).toBe("none");
			expect(img.getAttribute("aria-hidden")).toBe("true");
			expect(img.getAttribute("alt")).toBe("");
		}
		expect(screen.getAllByRole("img").some((img) => img.dataset["decoration"] !== undefined)).toBe(
			false,
		);
	});

	it("draws nothing for a decoration whose art fails to load, and leaves the rest", () => {
		setArt();
		const map = renderMap();
		const [first] = listDrawn(map);
		if (first !== undefined) fireEvent.error(first);

		expect(listDrawn(map)).toHaveLength(95);
		expect(readKeys(map)).not.toContain("roads/road_dirt_brown_corner_se_ne_1.webp@8,0");
		expect(map.querySelector('img[src*="placeholder/road"]')).toBeNull();
	});

	it("doesn't redraw as a tick empties a trough and buys nothing, and does when a building is bought", () => {
		setArt();
		const store = createHeldStore({ ...farm, pens: [null, { ...cowPen, trough: 1 }] });
		const onRender = vi.fn();
		renderWithStore(
			<Profiler id="scenery" onRender={onRender}>
				<Scenery layer="props" />
			</Profiler>,
			store,
		);
		onRender.mockClear();

		const later = { time: farm.time + 1_000, coins: farm.coins + 1, pens: [null, cowPen] };
		holdFarm(store, { ...farm, ...later });
		expect(onRender).not.toHaveBeenCalled();

		holdFarm(store, buyBuildings(true));
		expect(onRender).toHaveBeenCalled();
	});
});

interface Clip {
	readonly centre: { readonly x: number; readonly fromBottom: number };
	readonly halfWidth: number;
	readonly halfHeight: number;
}

/**
 * A flat piece's clip, `polygon()` over its diamond's top, right, bottom and left corners, each
 * `<x>px calc(100% - <y>px)`: x from the picture's left, y up from its bottom.
 */
function readClip(clipPath: string): Clip {
	const points = [...clipPath.matchAll(/([\d.]+)px calc\(100% - ([\d.]+)px\)/g)].map(
		([, x, y]) => ({ x: Number(x), y: Number(y) }),
	);
	expect(clipPath).toMatch(/^polygon\(/);
	expect(points).toHaveLength(4);
	const [topCorner, right, bottom, leftCorner] = points as [Point, Point, Point, Point];
	return {
		centre: { x: topCorner.x, fromBottom: right.y },
		halfWidth: (right.x - leftCorner.x) / 2,
		halfHeight: (topCorner.y - bottom.y) / 2,
	};
}

interface Point {
	readonly x: number;
	readonly y: number;
}

/** How far a diamond's edges lie from its centre, square to the edge. */
function findEdgeDistance(
	diamond: { readonly width: number; readonly height: number } | Clip,
): number {
	const [a, b] =
		"halfWidth" in diamond
			? [diamond.halfWidth, diamond.halfHeight]
			: [diamond.width / 2, diamond.height / 2];
	return (a * b) / Math.hypot(a, b);
}
