import { describe, expect, it } from "vitest";

import { findStartingFrame } from "../lots";
import {
	bringIntoView,
	centreOn,
	clampView,
	findArtCorner,
	findArtTop,
	findBleed,
	findDoubleTapView,
	findGlideTarget,
	findOpenBleed,
	frameRect,
	fromScreen,
	middleOf,
	offerDown,
	panBy,
	placeAt,
	startingFill,
	zoomAt,
	zoomRange,
	zoomStep,
	zoomToMiddle,
	type View,
	type Visible,
} from "../view";
import type { Rect } from "../world";

// A 360 × 640 phone whose HUD covers the top 226 px (#612 audit, WCAG 2.4.11).
const visible = { left: 0, top: 226, right: 360, bottom: 640 };

describe("middleOf", () => {
	it("is the middle of the part the HUD leaves visible", () => {
		expect(middleOf(visible)).toEqual({ x: 180, y: 433 });
	});
});

describe("frameRect", () => {
	it("fills the given share of the visible part's tighter side, centred in it (#1039)", () => {
		const frame = { x: -100, y: 0, width: 200, height: 200 };

		// A laptop below a 100 px HUD: 1280 × 700 visible, so the height is the tighter side.
		const view = frameRect(frame, screen(1280, 800, 100), 0.8);

		expect(view.scale).toBeCloseTo(2.8);
		expect(view.x).toBeCloseTo(640);
		expect(view.y + 100 * view.scale).toBeCloseTo(450);
	});

	it("is limited by the width on a phone held upright", () => {
		const view = frameRect({ x: 0, y: 0, width: 200, height: 100 }, phone, 0.5);

		expect(view.scale).toBeCloseTo(0.9);
		expect(view.x + 100 * view.scale).toBeCloseTo(180);
	});

	it("stays within the zoom range", () => {
		const frame = { x: 0, y: 0, width: 10, height: 10 };

		expect(frameRect(frame, fourK, 1).scale).toBe(zoomRange.max);
		expect(frameRect({ ...frame, width: 10_000 }, phone, 1).scale).toBe(zoomRange.min);
	});

	it("frames at scale 1 while the map has no area", () => {
		const empty = { left: 0, top: 0, right: 0, bottom: 0 };

		expect(frameRect({ x: 0, y: 0, width: 200, height: 100 }, empty, 0.8)).toEqual({
			scale: 1,
			x: -100,
			y: -50,
		});
	});
});

describe("the first view (#1080)", () => {
	it("frames the starting lots one zoom step in from 0.7 of the visible part's tighter side (#1084)", () => {
		expect(startingFill).toBe(0.875);
		expect(startingFill).toBeCloseTo(0.7 * zoomStep);
	});

	it("puts the middle of every lot in the middle of the visible part (#1084)", () => {
		// Every lot's footprint together spans x -320..768 and y 37..592, so the middle is (224, 314.5).
		const view = frameRect(findStartingFrame(), visible, startingFill);
		const middle = middleOf(visible);

		expect(view.x + 224 * view.scale).toBeCloseTo(middle.x);
		expect(view.y + 314.5 * view.scale).toBeCloseTo(middle.y);
	});
});

describe("bringIntoView", () => {
	it("leaves the view alone when the point is already inside the visible part", () => {
		const view = { x: 0, y: 0, scale: 1 };

		expect(bringIntoView(view, { x: 180, y: 400 }, visible, 64)).toBe(view);
	});

	it("pans a point under the HUD to the middle of the visible part, keeping the scale", () => {
		const view = { x: 0, y: 0, scale: 2 };

		const next = bringIntoView(view, { x: 50, y: 50 }, visible, 64);

		expect(next.scale).toBe(2);
		expect(next.x + 50 * next.scale).toBe(180);
		expect(next.y + 50 * next.scale).toBe(433);
	});

	it("leaves the view alone while the map has no area", () => {
		const view = { x: 0, y: 0, scale: 1 };
		const empty = { left: 0, top: 0, right: 0, bottom: 0 };

		expect(bringIntoView(view, { x: 500, y: 500 }, empty, 64)).toBe(view);
	});

	it("pans a point within the margin of an edge", () => {
		const view = { x: 0, y: 0, scale: 1 };

		expect(bringIntoView(view, { x: 340, y: 400 }, visible, 64)).not.toBe(view);
	});
});

// A world wider than it is tall, as the farm's is (world.test.ts), and a phone, a laptop and a 4K
// screen with nothing over the map.
const world: Rect = { x: -512, y: -222, width: 1344, height: 777 };
const phone = screen(360, 640);
const laptop = screen(1280, 800);
const fourK = screen(3840, 2160);

function screen(width: number, height: number, top = 0): Visible {
	return { left: 0, top, right: width, bottom: height };
}

/**
 * Whether the view keeps to the world (#1040): along each side, the visible part, mapped into the
 * content, lies inside the world, or the whole world lies in the middle of the visible part.
 */
function isKeptToWorld(view: View, visible: Visible): boolean {
	const isKept = (start: number, end: number, worldStart: number, worldEnd: number) => {
		const before = start - worldStart;
		const after = worldEnd - end;
		const isCentred = before <= 0 && after <= 0 && Math.abs(before - after) < 1e-6;
		return isCentred || (before >= -1e-6 && after >= -1e-6);
	};
	const from = fromScreen(view, { x: visible.left, y: visible.top });
	const to = fromScreen(view, { x: visible.right, y: visible.bottom });
	return (
		isKept(from.x, to.x, world.x, world.x + world.width) &&
		isKept(from.y, to.y, world.y, world.y + world.height)
	);
}

/** Whether the ground, the world widened by its bleed, covers the whole container. */
function isCovered(view: View, visible: Visible): boolean {
	const bleed = findBleed(view, visible, world) + 1e-6;
	const from = fromScreen(view, { x: 0, y: 0 });
	const to = fromScreen(view, { x: visible.right, y: visible.bottom });
	return (
		from.x >= world.x - bleed &&
		from.y >= world.y - bleed &&
		to.x <= world.x + world.width + bleed &&
		to.y <= world.y + world.height + bleed
	);
}

describe("clampView", () => {
	it("raises the scale to the smallest at which the whole world fits the viewport (#1040)", () => {
		const tiny = { x: 0, y: 0, scale: 0.1 };

		// A phone held upright would fit it only below the zoom range.
		expect(clampView(tiny, phone, world).scale).toBe(zoomRange.min);
		expect(clampView(tiny, fourK, world).scale).toBeCloseTo(2160 / 777);
		expect(clampView(tiny, screen(10, 10), world).scale).toBe(zoomRange.min);
		expect(clampView({ ...tiny, scale: 9 }, laptop, world).scale).toBe(zoomRange.max);
	});

	it("brings a lot at the world's top edge out from under the HUD's box on a phone", () => {
		// The lot's tile centre is the world's top margin below its top; the HUD covers 300 px.
		const visible = screen(360, 640, 300);
		const lot = { x: 64, y: 37 };
		const view = clampView({ x: 0, y: 0, scale: 1 }, visible, world);

		const shown = clampView(bringIntoView(view, lot, visible, 64), visible, world);

		expect(view.y + lot.y * view.scale).toBeLessThan(visible.top);
		expect(shown.y + lot.y * shown.scale).toBeGreaterThan(visible.top);
	});

	it.each([
		["phone", phone],
		["laptop", laptop],
		["4K", fourK],
	] as const)(
		"keeps a %s's view to the world, with ground all over, through any sequence of moves and resizes",
		(_name, start) => {
			let seed = 950;
			const next = () => {
				seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
				return seed / 2_147_483_648;
			};
			const sizes = [
				start,
				phone,
				laptop,
				fourK,
				screen(start.bottom, start.right),
				screen(360, 640, 300),
			];
			let viewport = start;
			let view: View = { x: 0, y: 0, scale: 1 };
			const moves: (() => View)[] = [
				() => panBy(view, (next() - 0.5) * 4000, (next() - 0.5) * 4000),
				() => zoomAt(view, Math.exp((next() - 0.5) * 6), { x: 300, y: 200 }),
				() => frameRect(findStartingFrame(), viewport, startingFill),
				() => bringIntoView(view, { x: next() * 2000 - 600, y: next() * 900 }, viewport, 64),
				() => {
					viewport = sizes[Math.floor(next() * sizes.length)] ?? start;
					return view;
				},
			];
			for (let step = 0; step < 500; step++) {
				view = clampView(moves[Math.floor(next() * moves.length)]?.() ?? view, viewport, world);
				expect(isKeptToWorld(view, viewport), `step ${String(step)}`).toBe(true);
				expect(isCovered(view, viewport), `step ${String(step)}`).toBe(true);
			}
		},
	);
});

describe("findBleed", () => {
	it("is the HUD's widest inset at the top or the left, in content px at the view's scale", () => {
		expect(findBleed({ x: 0, y: 0, scale: 1 }, visible, world)).toBe(226);
		expect(
			findBleed({ x: 0, y: 0, scale: 2 }, { left: 300, top: 40, right: 1280, bottom: 800 }, world),
		).toBe(150);
	});

	it("is the HUD's rail on the right or its row along the bottom too (#1177)", () => {
		const size = { width: 1280, height: 800 };
		const rail = { left: 0, top: 76, right: 1204, bottom: 800 };
		const row = { left: 0, top: 84, right: 1280, bottom: 712 };

		expect(findBleed({ x: 0, y: 0, scale: 1 }, rail, world, size)).toBe(76);
		expect(findBleed({ x: 0, y: 0, scale: 2 }, row, world, size)).toBe(44);
	});

	it("is nothing when the HUD covers no edge of the map", () => {
		expect(findBleed({ x: 0, y: 0, scale: 1 }, phone, world)).toBe(0);
	});

	it("is half of what a world smaller than the visible part leaves over (#1040)", () => {
		expect(findBleed({ x: 0, y: 0, scale: 1 }, screen(1544, 700), world)).toBe(100);
	});

	it("lets the ground cover the whole container at the world's top-left corner (#1038)", () => {
		const hud = screen(360, 640, 226);
		for (const scale of [0.1, 1, 9]) {
			const view = clampView({ x: 1e6, y: 1e6, scale }, hud, world);
			const bleed = findBleed(view, hud, world);

			// The container's top-left corner, mapped into the content, is on the widened ground.
			expect(-view.x / view.scale).toBeGreaterThanOrEqual(world.x - bleed - 1e-6);
			expect(-view.y / view.scale).toBeGreaterThanOrEqual(world.y - bleed - 1e-6);
		}
	});
});

describe("findArtTop", () => {
	// A 256 px wide lot whose art stands 180 px above its box's top, in the lot's own px (#1133).
	it.each([0.6, 1, 2, 3])("finds the art's top in the lot's px at zoom %s", (zoom) => {
		const lot = { top: 500, width: 256 * zoom, height: 148 * zoom };
		const art = { top: 500 - 180 * zoom, width: 200 * zoom, height: 328 * zoom };

		expect(findArtTop(lot, 256, art)).toBeCloseTo(-180);
	});

	it("is null until the lot and its art are drawn", () => {
		const drawn = { top: 0, width: 256, height: 148 };
		const empty = { top: 0, width: 0, height: 0 };

		expect(findArtTop(empty, 256, drawn)).toBeNull();
		expect(findArtTop(drawn, 0, drawn)).toBeNull();
		expect(findArtTop(drawn, 256, empty)).toBeNull();
	});
});

describe("findArtCorner (#1275)", () => {
	// The same lot, its 200 × 328 px art starting 20 px in from the box's left edge.
	it.each([0.6, 1, 2, 3])("finds the bell's place on the art at zoom %s", (zoom) => {
		const lot = { left: 100, top: 500, width: 256 * zoom, height: 148 * zoom };
		const art = {
			left: 100 + 20 * zoom,
			top: 500 - 180 * zoom,
			width: 200 * zoom,
			height: 328 * zoom,
		};
		const corner = findArtCorner(lot, 256, art);

		// 0.1 of the art's width in, and 0.25 of its height down (#1231).
		expect(corner?.x).toBeCloseTo(20 + 20);
		expect(corner?.y).toBeCloseTo(-180 + 82);
	});

	it("is null until the lot and its art are drawn", () => {
		const empty = { left: 0, top: 0, width: 0, height: 0 };

		expect(findArtCorner(empty, 256, empty)).toBeNull();
	});
});

describe("fromScreen", () => {
	it("finds the content point under a point in the container, undoing the pan and the zoom", () => {
		const view: View = { x: 40, y: -60, scale: 2 };

		expect(fromScreen(view, { x: 240, y: 140 })).toEqual({ x: 100, y: 100 });
	});
});

describe("zoomToMiddle (#1177)", () => {
	it("zooms by the factor and brings the content under the point to the middle", () => {
		const view = { x: 10, y: 20, scale: 1 };
		const point = { x: 110, y: 220 };
		const next = zoomToMiddle(view, 1.6, point, { x: 200, y: 300 });

		expect(next.scale).toBeCloseTo(1.6);
		expect(fromScreen(next, { x: 200, y: 300 }).x).toBeCloseTo(fromScreen(view, point).x);
		expect(fromScreen(next, { x: 200, y: 300 }).y).toBeCloseTo(fromScreen(view, point).y);
		expect(zoomToMiddle({ ...view, scale: zoomRange.max }, 1.6, point, point).scale).toBe(
			zoomRange.max,
		);
	});
});

describe("findDoubleTapView (#1177)", () => {
	const visible = { left: 0, top: 76, right: 284, bottom: 720 };
	const starting = { x: 8, y: 209, scale: 0.6 };

	it("goes 1.6 times closer up to twice the starting scale, and back to the start past it", () => {
		expect(findDoubleTapView(starting, { x: 100, y: 640 }, visible, starting).scale).toBeCloseTo(
			0.96,
		);
		expect(
			findDoubleTapView({ ...starting, scale: 1.2 }, { x: 0, y: 0 }, visible, starting).scale,
		).toBeCloseTo(1.92);
		expect(findDoubleTapView({ x: 0, y: 0, scale: 1.21 }, { x: 0, y: 0 }, visible, starting)).toBe(
			starting,
		);
	});
});

describe("placeAt", () => {
	it("puts a point centred across the visible part and 0.3 of the way down it, at its zoom (#1288)", () => {
		const visible = { left: 0, top: 100, right: 400, bottom: 700 };
		const view = placeAt({ x: 5, y: 5, scale: 2 }, { x: 50, y: 40 }, visible, offerDown);

		expect(view.scale).toBe(2);
		expect(view.x + 50 * 2).toBeCloseTo(200);
		expect(view.y + 40 * 2).toBeCloseTo(100 + 600 * 0.3);
	});
});

describe("the glide to a lot (#1263)", () => {
	it("puts a content point at a container point, keeping the zoom", () => {
		const view = centreOn({ x: 10, y: 20, scale: 2 }, { x: 100, y: 50 }, { x: 300, y: 340 });
		expect(view).toEqual({ x: 100, y: 240, scale: 2 });
	});

	it("aims left of the docked panel on a desktop, and at the top middle on a phone", () => {
		expect(findGlideTarget({ width: 1024, height: 680 }, false)).toEqual({ x: 304, y: 340 });
		expect(findGlideTarget({ width: 360, height: 720 }, true)).toEqual({ x: 180, y: 240 });
	});

	it("reaches the ground as far past the world's edge as an unclamped glide shows", () => {
		const world = { x: 0, y: 0, width: 1000, height: 500 };
		const size = { width: 400, height: 300 };
		expect(findOpenBleed({ x: -100, y: -100, scale: 1 }, world, size)).toBe(0);
		// The world's left edge 120 px in from the screen's: 240 content px at half zoom.
		expect(findOpenBleed({ x: 120, y: -10, scale: 0.5 }, world, size)).toBe(240);
	});
});
