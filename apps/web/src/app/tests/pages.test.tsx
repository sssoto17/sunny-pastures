import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { artUrl } from "@/client/art/tests/artUrl";

import RootLayout, { metadata } from "../layout";
import Home from "../page";

// next/font's loaders only run under Next's compiler (#610): each stands in with the class that
// sets its CSS variable. Built from entries because the loaders' names are PascalCase.
vi.mock("next/font/google", () =>
	Object.fromEntries([
		["Fredoka", () => ({ variable: "font-fredoka-var" })],
		["Nunito", () => ({ variable: "font-nunito-var" })],
	]),
);

describe("the root layout", () => {
	it("renders its children inside an English document", () => {
		const html = renderToStaticMarkup(
			<RootLayout>
				<p>farm</p>
			</RootLayout>,
		);

		expect(html).toMatch(/^<html lang="en"/);
		expect(html).toContain("<body><p>farm</p></body>");
	});

	it("sets the heading and body font variables on the document", () => {
		const html = renderToStaticMarkup(
			<RootLayout>
				<p>farm</p>
			</RootLayout>,
		);

		expect(html).toMatch(/^<html lang="en" class="font-fredoka-var font-nunito-var">/);
	});

	it("names the game in the page title", () => {
		expect(metadata.title).toBe("Sunny Pastures");
	});
});

describe("the page's icons (#1366)", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.resetModules();
	});

	it("are the art bucket's two PNGs, and no other, when the art is set", async () => {
		expect(await readIcons("https://art.example.test/v3")).toEqual({
			icon: {
				url: artUrl("icons/favicon-64.png", "https://art.example.test/v4"),
				sizes: "64x64",
				type: "image/png",
			},
			apple: {
				url: artUrl("icons/favicon-180.png", "https://art.example.test/v4"),
				sizes: "180x180",
				type: "image/png",
			},
		});
	});

	it("are the committed favicon.ico and icon.svg when the art is unset", async () => {
		expect(await readIcons("")).toEqual({
			icon: [
				{ url: "/favicon.ico", sizes: "32x32", type: "image/x-icon" },
				{ url: "/icon.svg", sizes: "any", type: "image/svg+xml" },
			],
		});
	});
});

/** The layout's icons as a build with this art base URL has them: Next reads the metadata once. */
async function readIcons(base: string): Promise<unknown> {
	vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", base);
	vi.resetModules();
	const layout = await import("../layout");
	return layout.metadata.icons;
}

describe("the home page", () => {
	it("shows the game's name as its heading", () => {
		expect(renderToStaticMarkup(<Home />)).toContain("<h1>Sunny Pastures</h1>");
	});

	it("mounts the game, which shows its loading state first", () => {
		expect(renderToStaticMarkup(<Home />)).toContain('<p role="status">Loading your farm…</p>');
	});
});
