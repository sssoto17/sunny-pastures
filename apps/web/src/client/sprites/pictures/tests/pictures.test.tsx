import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { decodePicture, pictureWaitCap, preloadSprites, waitForVisiblePictures } from "../index";
import { stubDecode, type DecodeStub } from "./decode";

let decode: DecodeStub;
beforeEach(() => {
	decode = stubDecode();
});
afterEach(() => {
	decode.restore();
});

describe("decodePicture", () => {
	it("decodes the picture with crossOrigin, so the sprite's <img> reuses the cached copy", async () => {
		const url = "https://art.example.test/wheat-2.webp";
		const decoded = decodePicture(url, "low");
		decode.settle(url, true);

		await expect(decoded).resolves.toBe(true);
		expect(
			decode.requested.map((image) => [image.src, image.crossOrigin, image.fetchPriority]),
		).toEqual([[url, "anonymous", "low"]]);
	});

	it("says false for a picture that fails, so the caller draws it and its <img> falls back", async () => {
		const url = "https://art.example.test/missing.webp";
		const decoded = decodePicture(url);
		decode.settle(url, false);

		await expect(decoded).resolves.toBe(false);
	});
});

describe("preloadSprites", () => {
	const drawn = "https://art.example.test/plot-empty.webp";
	const rest = ["https://art.example.test/wheat-1.webp", "https://art.example.test/egg.webp"];

	it("fetches each sprite the page doesn't draw yet, once, at low priority, in idle time", async () => {
		vi.useFakeTimers();
		onTestFinished(() => {
			vi.useRealTimers();
			document.body.replaceChildren();
		});
		const image = document.createElement("img");
		image.src = drawn;
		document.body.append(image);

		preloadSprites([drawn, ...rest, ...rest]);
		expect(decode.requested).toEqual([]);

		await vi.runAllTimersAsync();
		expect(decode.requested.map((each) => [each.src, each.fetchPriority])).toEqual(
			rest.map((url) => [url, "low"]),
		);
	});

	it("fetches nothing once cancelled, as the farm leaves the screen", async () => {
		vi.useFakeTimers();
		onTestFinished(() => {
			vi.useRealTimers();
		});

		const cancel = preloadSprites(rest);
		cancel();

		await vi.runAllTimersAsync();
		expect(decode.requested).toEqual([]);
	});
});

describe("waitForVisiblePictures", () => {
	const inView = "https://art.example.test/wheat-3.webp";
	const outOfView = "https://art.example.test/bakery.webp";

	/** Draws `url` in the page, its box at `left` px. */
	function drawPicture(url: string, left: number) {
		const image = document.createElement("img");
		image.src = url;
		image.getBoundingClientRect = () => new DOMRect(left, 0, 0, 0);
		document.body.append(image);
	}

	beforeEach(() => {
		vi.useFakeTimers();
		drawPicture(inView, 10);
		drawPicture(outOfView, window.innerWidth + 400);
	});
	afterEach(() => {
		vi.useRealTimers();
		document.body.replaceChildren();
	});

	it("ends once every picture in view has decoded, leaving the ones out of view to load later", async () => {
		const waiting = trackWait();
		await vi.advanceTimersByTimeAsync(20);
		expect(decode.requested.map((image) => image.src)).toEqual([inView]);
		expect(waiting.isDone).toBe(false);

		decode.settle(inView, true);
		await vi.advanceTimersByTimeAsync(0);
		expect(waiting.isDone).toBe(true);
	});

	it("asks for a lazy picture in view at once, as a road piece never starts by itself in Chromium", async () => {
		const road = "https://art.example.test/roads/road_wood_surface_1.webp";
		drawPicture(road, 20);
		const image = Array.from(document.images).find((each) => each.src === road);
		if (image === undefined) throw new Error("The road isn't drawn.");
		image.loading = "lazy";

		trackWait();
		await vi.advanceTimersByTimeAsync(20);
		expect(image.loading).toBe("eager");
		expect(decode.requested.map((each) => each.src)).toEqual([inView, road]);
	});

	it("ends at the cap when a picture never loads, so the map shows anyway", async () => {
		const waiting = trackWait();
		await vi.advanceTimersByTimeAsync(pictureWaitCap - 1);
		expect(waiting.isDone).toBe(false);

		await vi.advanceTimersByTimeAsync(20);
		expect(waiting.isDone).toBe(true);
	});

	/** Starts the wait and says whether it has ended. */
	function trackWait() {
		const waiting = { isDone: false };
		void (async () => {
			await waitForVisiblePictures();
			waiting.isDone = true;
		})();
		return waiting;
	}
});
