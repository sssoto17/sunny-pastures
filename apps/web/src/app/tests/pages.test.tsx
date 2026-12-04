import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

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

describe("the home page", () => {
	it("shows the game's name as its heading", () => {
		expect(renderToStaticMarkup(<Home />)).toContain("<h1>Sunny Pastures</h1>");
	});

	it("mounts the game, which shows its loading state first", () => {
		expect(renderToStaticMarkup(<Home />)).toContain('<p role="status">Loading your farm…</p>');
	});
});
