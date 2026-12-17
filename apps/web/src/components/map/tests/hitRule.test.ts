import { describe, expect, it } from "vitest";

import {
	buildAlphaMask,
	findTileMask,
	hitCell,
	isInDiamond,
	isShapeAt,
	mirrorMask,
	placePicture,
	traceMask,
	type HitShape,
	type PlacedShape,
} from "../hits";
import { findFootprintBox, lotDepth, type Lot, type LotKind } from "../lots";

// #1207's rule on small pictures made here: each piece's shapes come from `placePicture` and
// `findTileMask`, and `findPieceAt` stacks them as the browser does, back to front by depth, so a
// point belongs to the frontmost piece with a shape there.

function makeLot(kind: LotKind, index: number, col: number, row: number, footprint: 1 | 2): Lot {
	return { kind, index, label: `${kind} ${String(index)}`, sprite: "barn", col, row, footprint };
}

/** A picture's shape at (`x`, `y`), `width` × `height` content px, visible where `isVisible`. */
function drawShape(
	box: { x: number; y: number; width: number; height: number },
	isVisible: (point: { x: number; y: number }) => boolean,
): HitShape {
	const cols = Math.ceil(box.width / hitCell);
	const rows = Math.ceil(box.height / hitCell);
	const cells = Array.from({ length: cols * rows }, (_, i) =>
		isVisible({
			x: box.x + ((i % cols) + 0.5) * hitCell,
			y: box.y + (Math.floor(i / cols) + 0.5) * hitCell,
		}),
	);
	return { x: box.x, y: box.y, mask: { cols, rows, cells } };
}

interface Piece {
	readonly lot: Lot;
	readonly order: number;
	/** The picture as drawn, before the rule places it; null with no picture read. */
	readonly drawn: HitShape | null;
}

/** Every piece's hit areas, as the map builds them. */
function buildMap(pieces: readonly Piece[]) {
	const plots = pieces.map((piece) => piece.lot).filter((lot) => lot.kind === "plot");
	const placed: PlacedShape[] = pieces.flatMap(({ lot, order, drawn }) =>
		drawn === null ? [] : [{ lot, order, shape: placePicture(lot, drawn, plots) }],
	);
	return pieces.map(({ lot, order }) => ({
		lot,
		order,
		picture: placed.find((each) => each.order === order)?.shape ?? null,
		tile: findTileMask(lot, order, placed),
	}));
}

/** The piece a press at `point` reaches, or null on the grass. */
function findPieceAt(pieces: readonly Piece[], point: { x: number; y: number }): string | null {
	const front = buildMap(pieces)
		.sort((a, b) => lotDepth(b.lot) - lotDepth(a.lot) || b.order - a.order)
		.find(({ lot, picture, tile }) => {
			const box = findFootprintBox(lot);
			const isOnTile =
				tile === null
					? isInDiamond(box, point)
					: isShapeAt({ x: box.x, y: box.y, mask: tile }, point);
			return isOnTile || (picture !== null && isShapeAt(picture, point));
		});
	return front?.lot.label ?? null;
}

/** The middle of a lot's footprint. */
function findMiddle(lot: Lot): { x: number; y: number } {
	const box = findFootprintBox(lot);
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A tower as wide as `lot`'s tile and `height` px tall, standing on its bottom corner. */
function drawTower(
	lot: Lot,
	height: number,
	isVisible: (point: { x: number; y: number }) => boolean = () => true,
): HitShape {
	const box = findFootprintBox(lot);
	return drawShape(
		{ x: box.x, y: box.y + box.height - height, width: box.width, height },
		isVisible,
	);
}

describe("the hit rule", () => {
	it("gives a tall building the press on its roof, outside its tile", () => {
		const mill = makeLot("facility", 0, 0, 0, 1);
		const box = findFootprintBox(mill);
		const pieces = [
			{ lot: mill, order: 0, drawn: drawTower(mill, 200, ({ x }) => Math.abs(x - 64) < 20) },
		];

		expect(findPieceAt(pieces, { x: 64, y: box.y - 80 })).toBe("facility 0");
		// Grass seen beside the tower, above the tile, opens nothing.
		expect(findPieceAt(pieces, { x: 10, y: box.y - 80 })).toBeNull();
		expect(findPieceAt(pieces, findMiddle(mill))).toBe("facility 0");
	});

	it("lets a press through a see-through corner to the lot behind it", () => {
		const behind = makeLot("pen", 0, 0, 0, 1);
		const front = makeLot("facility", 0, 1, 0, 1);
		const corner = { x: 70, y: 30 };
		const pieces = [
			{ lot: behind, order: 0, drawn: null },
			// Square art over the front tile and up over the one behind, clear in its top left.
			{ lot: front, order: 1, drawn: drawTower(front, 128, ({ x, y }) => x > 100 || y > 50) },
		];

		expect(isInDiamond(findFootprintBox(behind), corner)).toBe(true);
		expect(findPieceAt(pieces, corner)).toBe("pen 0");
		expect(findPieceAt(pieces, { x: 110, y: 30 })).toBe("facility 0");
	});

	it("gives the front building the overlap, and the one behind its own roof over a bare tile", () => {
		const back = makeLot("barn", 0, 0, 0, 1);
		const front = makeLot("facility", 0, 1, 0, 1);
		// The back tower is wide: its right half stands over the top of the front tile.
		const backTower = drawShape({ x: 0, y: -100, width: 160, height: 150 }, () => true);
		const pieces = [
			{ lot: back, order: 0, drawn: backTower },
			// The front building is a thin chimney on its tile's right: the rest of its tile is bare.
			{ lot: front, order: 1, drawn: drawTower(front, 120, ({ x }) => x > 150 && x < 170) },
		];

		// Where both show, the front one wins.
		expect(findPieceAt(pieces, { x: 158, y: 40 })).toBe("facility 0");
		// The back tower over the front's bare tile takes it.
		expect(findPieceAt(pieces, { x: 128, y: 45 })).toBe("barn 0");
		// Below the back tower, the front tile is the front building's.
		expect(findPieceAt(pieces, findMiddle(front))).toBe("facility 0");
		const tile = findTileMask(front, 1, [{ lot: back, order: 0, shape: backTower }]);
		expect(tile).not.toBeNull();
		expect(findTileMask(front, 1, [])).toBeNull();
	});

	it("keeps each plot's tile its own under a tall crop from the plot in front", () => {
		const behind = makeLot("plot", 0, 0, 0, 1);
		const front = makeLot("plot", 1, 1, 1, 1);
		const tallCorn = drawTower(front, 160);
		const pieces = [
			{ lot: behind, order: 0, drawn: drawTower(behind, 74) },
			{ lot: front, order: 1, drawn: tallCorn },
		];

		expect(findPieceAt(pieces, findMiddle(behind))).toBe("plot 0");
		expect(findPieceAt(pieces, findMiddle(front))).toBe("plot 1");
		// Above both tiles, the corn still counts for its own plot.
		const frontBox = findFootprintBox(front);
		expect(findPieceAt(pieces, { x: frontBox.x + 64, y: -5 })).toBe("plot 1");
		expect(isInDiamond(findFootprintBox(behind), { x: 64, y: -5 })).toBe(false);
		// A plot's tile never has holes.
		expect(findTileMask(behind, 0, [{ lot: front, order: 1, shape: tallCorn }])).toBeNull();
	});

	it("gives a plot's tile to a building in front that covers it", () => {
		const plot = makeLot("plot", 0, 0, 0, 1);
		const barn = makeLot("barn", 0, 1, 1, 1);
		const pieces = [
			{ lot: plot, order: 0, drawn: null },
			{ lot: barn, order: 1, drawn: drawTower(barn, 200) },
		];

		expect(findPieceAt(pieces, findMiddle(plot))).toBe("barn 0");
	});
});

describe("buildAlphaMask", () => {
	it("marks each square holding a pixel of half alpha or more", () => {
		// 4 × 2 px in squares of 2: one opaque pixel in the first, a faint one in the second.
		const data = Array.from({ length: 4 * 2 * 4 }, () => 0);
		data[3] = 255;
		data[(1 * 4 + 3) * 4 + 3] = 100;

		expect(buildAlphaMask({ width: 4, height: 2, data }, 2)).toEqual({
			cols: 2,
			rows: 1,
			cells: [true, false],
		});
	});
});

describe("mirrorMask", () => {
	it("mirrors each row left to right, for a picture drawn flipped (#952)", () => {
		const mask = { cols: 3, rows: 2, cells: [true, false, false, false, true, true] };

		expect(mirrorMask(mask)).toEqual({
			cols: 3,
			rows: 2,
			cells: [false, false, true, true, true, false],
		});
	});
});

describe("traceMask", () => {
	it("draws one rectangle per run of visible squares in a row", () => {
		const mask = { cols: 3, rows: 2, cells: [true, true, false, false, false, true] };

		expect(traceMask(mask)).toBe("M0 0h8v4h-8zM8 4h4v4h-4z");
		expect(traceMask({ cols: 1, rows: 1, cells: [false] })).toBe("");
	});
});
