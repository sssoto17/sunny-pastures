import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { decodePicture } from "../index";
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
