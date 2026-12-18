import { afterEach, describe, expect, it, vi } from "vitest";

import { createHitBoard, readPicturePixels, type ReadPixels } from "../board";
import { lots } from "../lots";

/** Opaque pixels at the size `fit` asks for, counting each read. */
function makeReader() {
	const reader = vi.fn<ReadPixels>((_src, toSize) => {
		const size = toSize({ width: 60, height: 30 });
		const data = Array.from({ length: size.width * size.height * 4 }, () => 255);
		return Promise.resolve({ size, pixels: { ...size, data } });
	});
	return reader;
}

const half = ({ width, height }: { width: number; height: number }) => ({
	width: width / 2,
	height: height / 2,
});

describe("createHitBoard", () => {
	it("reads each picture once, at the size the map draws it, in squares of 4 px", async () => {
		const reader = makeReader();
		const board = createHitBoard(reader);

		const [first, second] = await Promise.all([
			board.readMask("/barn.svg", half),
			board.readMask("/barn.svg", half),
		]);

		expect(reader).toHaveBeenCalledOnce();
		expect(second).toBe(first);
		expect(first).toMatchObject({ width: 30, height: 15, mask: { cols: 8, rows: 4 } });
	});

	it("reads a file again for each size it is drawn at, named by its key (#952)", async () => {
		const reader = makeReader();
		const board = createHitBoard(reader);
		const third = ({ width, height }: { width: number; height: number }) => ({
			width: width / 3,
			height: height / 3,
		});

		const [small, large] = await Promise.all([
			board.readMask("/trough.webp", third, "1/3"),
			board.readMask("/trough.webp", half, "1/2"),
		]);

		expect(reader).toHaveBeenCalledTimes(2);
		expect([small?.width, large?.width]).toEqual([20, 30]);
	});

	it("answers null for a picture it can't read", async () => {
		const board = createHitBoard(() => Promise.resolve(null));

		expect(await board.readMask("/missing.webp", half)).toBeNull();
	});

	it("answers null, not a rejection, when reading or masking throws", async () => {
		const board = createHitBoard(() => Promise.reject(new Error("The canvas broke.")));
		const pixels = { width: 2, height: 2, data: null as unknown as number[] };
		const broken = createHitBoard(() => Promise.resolve({ size: { width: 1, height: 1 }, pixels }));

		expect(await board.readMask("/barn.webp", half)).toBeNull();
		expect(await broken.readMask("/barn.webp", half)).toBeNull();
	});

	it("tells its listeners when a lot's shape changes, and only then", () => {
		const board = createHitBoard(makeReader());
		const listener = vi.fn();
		const unsubscribe = board.subscribe(listener);
		const placed = {
			lot: lots[0],
			order: 0,
			shape: { x: 0, y: 0, mask: { cols: 1, rows: 1, cells: [true] } },
		};

		board.report(0, placed);
		const shapes = board.readShapes();
		board.report(0, placed);
		board.report(1, null);

		expect(shapes).toEqual([placed]);
		expect(board.readShapes()).toBe(shapes);
		expect(listener).toHaveBeenCalledOnce();
		board.report(0, null);
		expect(board.readShapes()).toEqual([]);
		unsubscribe();
		board.report(0, placed);
		expect(listener).toHaveBeenCalledTimes(2);
	});
});

describe("readPicturePixels", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	/** Captures the next image the reader makes, with the natural size the browser would read. */
	function catchImage() {
		const images: HTMLImageElement[] = [];
		// A constructor, as `new Image()` calls it.
		vi.stubGlobal("Image", function makeCaughtImage() {
			const image = document.createElement("img");
			Object.defineProperties(image, {
				naturalWidth: { value: 600 },
				naturalHeight: { value: 300 },
			});
			images.push(image);
			return image;
		});
		return images;
	}

	it("loads the picture with crossOrigin and reads its pixels from a canvas", async () => {
		const images = catchImage();
		const pixels = { width: 100, height: 50, data: new Uint8ClampedArray(100 * 50 * 4) };
		const drawImage = vi.fn();
		vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
			drawImage,
			getImageData: () => pixels,
		} as unknown as CanvasRenderingContext2D);

		const read = readPicturePixels("/art/barn.webp", ({ width, height }) => ({
			width: width / 6,
			height: height / 6,
		}));
		await vi.waitFor(() => {
			expect(images).toHaveLength(1);
		});
		const [image] = images;
		expect(image?.crossOrigin).toBe("anonymous");
		image?.dispatchEvent(new Event("load"));

		expect(await read).toEqual({ size: { width: 100, height: 50 }, pixels });
		expect(drawImage).toHaveBeenCalledWith(image, 0, 0, 100, 50);
	});

	it("answers null when the picture fails to load or the canvas can't be read", async () => {
		const images = catchImage();
		vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
		const fit = (size: { width: number; height: number }) => size;

		const failed = readPicturePixels("/art/missing.webp", fit);
		await vi.waitFor(() => {
			expect(images).toHaveLength(1);
		});
		images[0]?.dispatchEvent(new Event("error"));
		const noCanvas = readPicturePixels("/art/barn.webp", fit);
		await vi.waitFor(() => {
			expect(images).toHaveLength(2);
		});
		images[1]?.dispatchEvent(new Event("load"));

		expect(await failed).toBeNull();
		expect(await noCanvas).toBeNull();
	});
});
