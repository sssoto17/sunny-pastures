import { expect, test, type Page } from "@playwright/test";

// The privacy policy (#1362): Google's OAuth review and a player who hasn't signed in both open it,
// so it must answer 200 on its own and read whole with JavaScript off, at phone width too (BASE-02).

test.describe("the privacy page", () => {
	test.describe("with JavaScript off", () => {
		test.use({ javaScriptEnabled: false });

		test("answers 200 and reads whole without a sign-in", async ({ page }) => {
			const response = await page.goto("/privacy");
			expect(response?.status()).toBe(200);

			await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
			await expect(page.getByRole("heading", { level: 2 })).toHaveCount(5);
			await expect(page.getByRole("link", { name: "GitHub issues" })).toBeVisible();
		});

		// Focused by script, since WebKit's Tab skips links by default.
		test("shows which link has the keyboard's focus", async ({ page }) => {
			await page.goto("/privacy");
			const link = page.getByRole("link", { name: "GitHub issues" });
			await link.focus();

			await expect(link).toHaveCSS("outline-style", "solid");
			await expect(link).toHaveCSS("outline-width", "3px");
		});
	});

	test("never scrolls sideways", async ({ page }) => {
		await page.goto("/privacy");

		expect(await readOverflow(page)).toBe(0);
	});
});

/** How many px the page's content runs past the screen's width. */
function readOverflow(page: Page): Promise<number> {
	return page.evaluate(() => {
		const { scrollWidth, clientWidth } = document.documentElement;
		return scrollWidth - clientWidth;
	});
}
