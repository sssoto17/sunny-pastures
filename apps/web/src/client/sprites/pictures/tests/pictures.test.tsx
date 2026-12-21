import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { decodePicture, preloadSprites } from "../index";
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
