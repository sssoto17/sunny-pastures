import { fireEvent, screen } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FarmState, OwnedFacility, OwnedPen } from "@sunny-pastures/sim";

import { clientSim as sim } from "@/client/sim";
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

afterEach(() => {
	vi.unstubAllEnvs();
});

function setArt() {
	vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
}

function renderMap(state: FarmState = farm) {
	renderWithStore(<FarmMap level={1} onBuy={vi.fn()} onOpen={vi.fn()} />, createHeldStore(state));
	return screen.getByRole("group", { name: "Farm map" });
}

function listDrawn(map: HTMLElement): HTMLImageElement[] {
	return [...map.querySelectorAll<HTMLImageElement>("img[data-decoration]")];
}

function readKeys(map: HTMLElement): string[] {
	return listDrawn(map).map((img) => img.dataset["decoration"] ?? "");
}

describe("Scenery", () => {
	it("draws no decoration, and no placeholder for one, while the art is unset (#1179)", () => {
		const map = renderMap(buyBuildings(true));

		expect(listDrawn(map)).toEqual([]);
		expect(map.querySelector('img[src*="props/"], img[src*="roads/"]')).toBeNull();
	});

	it("draws nature, the map's roads and props and the order stall's basket on a new farm", () => {
		setArt();
		const keys = readKeys(renderMap());

		// 40 road pieces and 7 fills, 34 props and the basket (#952).
		expect(keys).toHaveLength(82);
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
		expect(withBakery).toHaveLength(97);
		expect(withBakery.filter((key) => key.includes("cobblestone"))).toHaveLength(13);
		expect(withBakery).toContain("props/wood_bench_1.webp@5,-1.5");
		expect(withBakery).not.toContain("props/milk_can_1.webp@6.09375,-0.21875");
	});

	it("adds the cow pen's 6 parts and 4 decorations once it is bought (#952)", () => {
		setArt();

		expect(readKeys(renderMap(buyBuildings(true)))).toContain(
			"props/milk_can_1.webp@6.09375,-0.21875",
		);
		expect(listDrawn(screen.getByRole("group", { name: "Farm map" }))).toHaveLength(107);
	});

	it("serves each picture from the art bucket's roads/ or props/ folder", () => {
		setArt();
		const [road] = listDrawn(renderMap());

		expect(road?.getAttribute("src")).toBe(
			"https://art.example.test/sprites/roads/road_dirt_brown_corner_se_ne_1.webp",
		);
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

	it("stands a prop's bottom centre on its position at its size × 1/6, with its depth", () => {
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
			transformOrigin: "center bottom",
			zIndex: "4",
		});
		const [, scale] = /^translate\(-50%, -100%\) scale\(([\d.]+)\)$/.exec(transform ?? "") ?? [];
		expect(Number(scale)).toBeCloseTo(0.73 / 6, 5);
	});

	it("crops a flat piece's diamond by 4 art px and grows it 1 px past its tile (#1244)", () => {
		setArt();
		renderMap();
		const key = "roads/road_dirt_brown_corner_nw_ne_1.webp@9,0";
		const piece = decorations.find((each) => each.key === key);
		const { left, top, transform, clipPath } =
			document.querySelector<HTMLElement>(`[data-decoration="${key}"]`)?.style ?? {};
		const [, scale] = /^translate\(-50%, -100%\) scale\(([\d.]+)\)$/.exec(transform ?? "") ?? [];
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
		expect(findEdgeDistance(art) - findEdgeDistance(clip)).toBeCloseTo(4, 2);
		// Drawn at its scale, the cropped diamond's edge sits 1 px past its tile's, its middle on the
		// tile's middle, so roads still line up with the lots.
		expect(findEdgeDistance(clip) * Number(scale) - findEdgeDistance(tileSize)).toBeCloseTo(1, 2);
		expect(left).toBe(`${String(piece?.x)}px`);
		expect(centre).toBeCloseTo((piece?.y ?? Number.NaN) - tileSize.height / 2, 3);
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

		expect(fence?.style.transform).toMatch(/^translate\(-50%, -100%\) scale\(-([\d.]+), \1\)$/);
	});

	it("lays the roads under every lot and stacks the props with the lots by depth", () => {
		setArt();
		const map = renderMap();
		const content = map.firstElementChild as HTMLElement;
		const children = [...content.children] as HTMLElement[];
		const firstLot = children.findIndex((child) => child.querySelector("button") !== null);
		const roads = children.filter((child) => child.dataset["decoration"]?.startsWith("roads/"));
		const props = children.filter((child) => child.dataset["decoration"]?.startsWith("props/"));

		expect(roads).toHaveLength(47);
		for (const road of roads) {
			expect(children.indexOf(road)).toBeLessThan(firstLot);
			expect(road.style.zIndex).toBe("");
		}
		expect(props).toHaveLength(35);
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

		expect(listDrawn(map)).toHaveLength(81);
		expect(readKeys(map)).not.toContain("roads/road_dirt_brown_corner_se_ne_1.webp@8,0");
		expect(map.querySelector('img[src*="placeholder/road"]')).toBeNull();
	});

	it("doesn't redraw on a new farm that buys nothing, and does when a building is bought", () => {
		setArt();
		const store = createHeldStore(farm);
		const onRender = vi.fn();
		renderWithStore(
			<Profiler id="scenery" onRender={onRender}>
				<Scenery layer="props" />
			</Profiler>,
			store,
		);
		onRender.mockClear();

		holdFarm(store, { ...farm, time: farm.time + 1_000, coins: farm.coins + 1 });
		expect(onRender).not.toHaveBeenCalled();

		holdFarm(store, buyBuildings(false));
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

describe("Scenery's animals (#1320)", () => {
	const hens: OwnedPen = { ...cowPen, animals: Array(4).fill({ status: "idle" }) };

	function listAnimals(map: HTMLElement): HTMLElement[] {
		return [...map.querySelectorAll<HTMLElement>("[data-animal]")];
	}

	it("draws a bought chicken pen's chickens, a rooster and two chicks, and a cow pen's cows", () => {
		setArt();
		const map = renderMap({ ...farm, pens: [hens, cowPen] });
		const keys = listAnimals(map).map((each) => each.dataset["animal"]);

		expect(keys.filter((key) => key?.startsWith("chickenPen/"))).toHaveLength(4 + 3);
		expect(keys.filter((key) => key?.startsWith("cowPen/"))).toHaveLength(1);
	});

	it("draws none for an unbought pen", () => {
		setArt();

		expect(listAnimals(renderMap())).toEqual([]);
	});

	it("draws none while the art is unset", () => {
		expect(listAnimals(renderMap({ ...farm, pens: [hens, cowPen] }))).toEqual([]);
	});

	it("plays its idle and eat sheets from the art bucket, its feet where it stands, at its depth", () => {
		setArt();
		const [cow] = listAnimals(renderMap({ ...farm, pens: [null, cowPen] }));
		const sheets = [...(cow?.querySelectorAll<HTMLElement>("[style*='background-image']") ?? [])];

		expect(sheets.map((each) => each.style.backgroundImage)).toEqual([
			'url("https://art.example.test/sprites/animals/cow/cow-idle-side.webp")',
			'url("https://art.example.test/sprites/animals/cow/cow-eat.webp")',
		]);
		expect(cow?.style.transform).toBe("translate(-50%, -100%)");
		expect(Number(cow?.style.zIndex)).toBeGreaterThanOrEqual(0);
	});

	it("takes no press, so a press falls through to its pen's tile", () => {
		setArt();
		const [hen] = listAnimals(renderMap({ ...farm, pens: [hens, null] }));

		expect(hen?.style.pointerEvents).toBe("none");
		expect(hen?.closest("button")).toBeNull();
	});

	it("stacks with the props by its feet, among the pen's parts", () => {
		setArt();
		const map = renderMap({ ...farm, pens: [hens, null] });
		const drawn = [
			...map.querySelectorAll<HTMLElement>("[data-animal], img[data-decoration^='props/']"),
		];
		const tops = drawn.map((each) => parseFloat(each.style.top));

		expect(tops).toEqual(tops.toSorted((a, b) => a - b));
	});
});
