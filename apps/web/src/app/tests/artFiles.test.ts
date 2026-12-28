import { afterEach, describe, expect, it, vi } from "vitest";

import { findArtUrl } from "@/client/art";
import { artFiles } from "@/client/art/files";
import { artPictureNames, findTroughArt, spriteManifest } from "@/client/sprites";
import { decorations } from "@/components/map/decorations";
import { findAnimalSheets } from "@/components/pens/view";

/** The pens' own sprites, which have no art: the map builds a pen from its parts (#952). */
const withoutArt = ["chicken-pen.webp", "cow-pen.webp"];

/** Every art file the game asks for, by the name it calls it. */
function listNames(): string[] {
	const names = [
		...Object.values(spriteManifest).map(({ name }) => `${name}.webp`),
		...decorations.map(({ path }) => path),
		...["chicken", "cow"].flatMap((kind) => Object.values(findAnimalSheets(kind))),
		...artPictureNames,
		"props/feed_trough_1.webp",
		"icons/favicon-64.png",
		"icons/favicon-180.png",
	];
	return [...new Set(names)].toSorted();
}

describe("the art bucket's files (#1037)", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("has a file for every picture the game asks for, and no file it never asks for", () => {
		expect(Object.keys(artFiles).toSorted()).toEqual(
			listNames().filter((name) => !withoutArt.includes(name)),
		);
	});

	it("names each file by its path in the bucket's folder", () => {
		for (const file of Object.values(artFiles)) {
			expect(file).toMatch(/^[\w-]+(\/[\w-]+)*\.(webp|png)$/);
		}
	});

	it("serves the art from this code's folder of the bucket, whichever version the address names", () => {
		const tree = artFiles["props/tree_3.webp"] ?? "";
		for (const base of ["https://art.example.test/art/v3", "https://art.example.test/art/v3/"]) {
			vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", base);
			expect(findArtUrl("props/tree_3.webp")).toBe(`https://art.example.test/art/v4/${tree}`);
			expect(findTroughArt()).toContain("/art/v4/");
		}
	});

	it("serves a folder without a version as it is, as a local one", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "http://127.0.0.1:3100");
		expect(findArtUrl("props/tree_3.webp")).toBe(
			`http://127.0.0.1:3100/${artFiles["props/tree_3.webp"] ?? ""}`,
		);
	});
});
