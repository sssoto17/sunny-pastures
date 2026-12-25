import { expect, test } from "@playwright/test";

// The favicon (#1289): the production build answers the browser's automatic `/favicon.ico`
// request and serves the SVG icon, and the page's <head> links both. The files live in public/ and
// the root layout's metadata names them, since this build has no art; with the art set it links the
// bucket's PNGs instead (#1366), which src/app/tests/pages.test.tsx covers.

test.describe("the favicon", () => {
	test("is served as /favicon.ico and /icon.svg", async ({ request }) => {
		const ico = await request.get("/favicon.ico");
		expect(ico.status()).toBe(200);
		expect(ico.headers()["content-type"]).toBe("image/x-icon");

		const svg = await request.get("/icon.svg");
		expect(svg.status()).toBe(200);
		expect(svg.headers()["content-type"]).toBe("image/svg+xml");
	});

	test("is linked from the page's head", async ({ page }) => {
		await page.goto("/");

		await expect(page.locator('head link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute(
			"href",
			/^\/icon\.svg/,
		);
		await expect(page.locator('head link[rel="icon"][href^="/favicon.ico"]')).toHaveCount(1);
	});
});
