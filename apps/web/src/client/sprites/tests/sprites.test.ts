import { existsSync, readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { currentContent, type Content } from "@sunny-pastures/sim";

import { findArtUrl, isArtSet } from "@/client/art";
import { artUrl } from "@/client/art/tests/artUrl";

import {
	listSpriteUrls,
	readSpriteScale,
	spriteManifest,
	spriteUrl,
	type SpriteId,
} from "../index";

const placeholderDir = new URL("../../../../public/sprites/placeholder/", import.meta.url);
const designFile = new URL("../../../../../../DESIGN.md", import.meta.url);

/**
 * The colours a placeholder may use (#843): the `scene-*`, `ink` and `card` values in DESIGN.md's
 * front matter, read from the file so the design system stays the one source of the values.
 */
function readPlaceholderPalette(): Set<string> {
	const design = readFileSync(designFile, "utf8");
	const entries = design.matchAll(/^ {2}(scene-[a-z0-9-]+|ink|card): "(#[0-9a-f]{6})"$/gimu);
	return new Set(
		[...entries].flatMap(([, , hex]) => (hex === undefined ? [] : [hex.toLowerCase()])),
	);
}

/** Every id the slice's content names: crops, goods (recipe outputs, feed, pen products), pens, facilities. */
function listContentIds(content: Content = currentContent): string[] {
	const ids = new Set<string>(Object.keys(content.crops));
	for (const facility of content.facilities) {
		ids.add(facility.id);
		for (const recipe of Object.values(facility.recipes)) ids.add(recipe.output.good);
	}
	for (const pen of content.pens) {
		ids.add(pen.id);
		ids.add(pen.feed);
		ids.add(pen.product);
	}
	return [...ids];
}

describe("the sprite manifest", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("has an entry for every crop, good, pen and facility the content lists", () => {
		const ids = listContentIds();
		expect(ids).toEqual(expect.arrayContaining(["wheat", "egg", "bread", "chickenPen", "bakery"]));
		for (const id of ids) expect(spriteManifest, id).toHaveProperty(id);
	});

	it("has a map sprite for each of the three stages of every crop the content lists (#950)", () => {
		const crops = Object.keys(currentContent.crops);
		expect(crops).toEqual(expect.arrayContaining(["wheat", "corn"]));
		for (const crop of crops) {
			for (const stage of [1, 2, 3]) {
				expect(spriteManifest, crop).toHaveProperty(
					`${crop}${String(stage)}.name`,
					`${crop}-${String(stage)}`,
				);
			}
		}
	});

	it("tells the real art from the placeholders by the art base URL", () => {
		for (const base of [undefined, ""]) {
			vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", base);
			expect(isArtSet()).toBe(false);
		}
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		expect(isArtSet()).toBe(true);
	});

	it("names a placeholder file that exists, with a title, for every entry", () => {
		for (const { name } of Object.values(spriteManifest)) {
			const file = `${name}.svg`;
			const url = new URL(file, placeholderDir);
			expect(existsSync(url), file).toBe(true);
			expect(readFileSync(url, "utf8"), file).toMatch(/<title>[^<]+<\/title>/);
		}
	});

	it("draws every placeholder file only in the scene, ink and card colours", () => {
		const palette = readPlaceholderPalette();
		// ink, card and a scene colour: guards against the pattern silently matching none.
		for (const token of ["#3a332b", "#f7f2e7", "#d8b25a"]) expect(palette).toContain(token);
		const files = readdirSync(placeholderDir, { encoding: "utf8", recursive: true }).filter(
			(file) => file.endsWith(".svg"),
		);
		expect(files.length).toBeGreaterThan(0);
		for (const file of files) {
			const svg = readFileSync(new URL(file, placeholderDir), "utf8");
			// A style sheet or style attribute could paint around the attribute check below.
			expect(svg, file).not.toMatch(/<style|\bstyle=/u);
			// Every paint attribute, so a named colour can't slip past, and every hex, wherever it sits.
			const paints = [
				...svg.matchAll(/\b(?:fill|stroke|stop-color|flood-color|color)=["']([^"']+)["']/gu),
			].map(([, paint]) => paint ?? "");
			const hexes = [...svg.matchAll(/#[0-9a-f]{3,8}\b/giu)].map(([hex]) => hex);
			expect(paints.length, file).toBeGreaterThan(0);
			for (const colour of [...paints, ...hexes]) {
				if (colour === "none") continue;

				expect(palette, `${file}: ${colour}`).toContain(colour.toLowerCase());
			}
		}
	});

	it("names each file, in a folder or not, without an extension, which the source decides (#943)", () => {
		for (const { name } of Object.values(spriteManifest)) {
			expect(name).toMatch(/^(?:[a-z]+\/)*[a-z0-9]+(?:[-_][a-z0-9]+)*$/u);
		}
	});

	it("gives each entry its own file", () => {
		const files = Object.values(spriteManifest).map(({ name }) => name);
		expect(new Set(files).size).toBe(files.length);
	});

	it("serves the placeholder SVG for every sprite when the art base URL is unset or empty", () => {
		for (const base of [undefined, ""]) {
			vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", base);
			expect(spriteUrl("wheat")).toBe("/sprites/placeholder/wheat.svg");
			for (const [id, { name }] of Object.entries(spriteManifest)) {
				expect(spriteUrl(id as SpriteId)).toBe(`/sprites/placeholder/${name}.svg`);
			}
		}
	});

	it("serves the real WebP for every sprite from the art base URL, with or without a trailing slash (#1035)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		expect(spriteUrl("chickenPen")).toBe(artUrl("chicken-pen.webp"));
		for (const [id, { name }] of Object.entries(spriteManifest)) {
			expect(spriteUrl(id as SpriteId)).toBe(artUrl(`${name}.webp`));
		}
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites/");
		expect(spriteUrl("chickenPen")).toBe(artUrl("chicken-pen.webp"));
	});

	it("asks for the Farm Animals HD pictures for egg, milk and cheese, and keeps butter's and cream's (#1239)", () => {
		const base = "https://art.example.test/v3";
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", base);
		expect(spriteUrl("egg")).toBe(artUrl("icons/egg.webp", "https://art.example.test/v4"));
		expect(spriteUrl("milk")).toBe(artUrl("icons/milk.webp", "https://art.example.test/v4"));
		expect(spriteUrl("cheese")).toBe(artUrl("icons/cheese.webp", "https://art.example.test/v4"));
		expect(spriteUrl("butter")).toBe(artUrl("butter.webp", "https://art.example.test/v4"));
		expect(spriteUrl("cream")).toBe(artUrl("cream.webp", "https://art.example.test/v4"));
	});

	it("asks for the pack's egg basket and milk pail for the map's goods token (#1365)", () => {
		const base = "https://art.example.test/v3";
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", base);
		expect(spriteUrl("eggBasket")).toBe(
			artUrl("icons/egg-basket.webp", "https://art.example.test/v4"),
		);
		expect(spriteUrl("milkPail")).toBe(
			artUrl("icons/milk-pail.webp", "https://art.example.test/v4"),
		);
		expect(listSpriteUrls()).toEqual(
			expect.arrayContaining([spriteUrl("eggBasket"), spriteUrl("milkPail")]),
		);
	});

	it("serves a file with no placeholder from the art base URL, and nothing while it is unset (#1179)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "");
		expect(findArtUrl("props/tree_3.webp")).toBeNull();
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites/");
		expect(findArtUrl("props/tree_3.webp")).toBe(artUrl("props/tree_3.webp"));
	});

	it("draws a sprite's real art at 1/2 of its natural size since the v3 WebP exports are 1/3 of the pack exports' pixel size (#950, #1067, #1274)", () => {
		expect(readSpriteScale("bakery")).toBe(1 / 2);
		for (const id of Object.keys(spriteManifest)) {
			expect(readSpriteScale(id as SpriteId), id).toBe(1 / 2);
		}
	});

	it("pictures the dairy as its storehouse, the prop the map builds it from (#1497)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/v3");
		expect(spriteUrl("dairy")).toBe(
			artUrl("props/hay_storehouse_2.webp", "https://art.example.test/v4"),
		);
	});
});

describe("listSpriteUrls", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("lists every sprite's art once, though two sprites share a file, for the background preload (#1295)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const urls = listSpriteUrls();

		expect(new Set(urls)).toEqual(
			new Set(Object.values(spriteManifest).map(({ name }) => artUrl(`${name}.webp`))),
		);
		expect(new Set(urls).size).toBe(urls.length);
	});

	it("lists nothing with the art unset, so loading stays as it was", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "");

		expect(listSpriteUrls()).toEqual([]);
	});
});
