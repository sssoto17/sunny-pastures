import { expect, test } from "@playwright/test";

// The privacy policy (#1362): Google's OAuth review and a player who hasn't signed in both open it,
// so it must answer 200 on its own and read whole with JavaScript off, at phone width too (BASE-02).

test.describe("the privacy page", () => {
	test.use({ javaScriptEnabled: false });

	test("answers 200 and reads whole without JavaScript or a sign-in", async ({ page }) => {
		const response = await page.goto("/privacy");
		expect(response?.status()).toBe(200);

		await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
		await expect(page.getByRole("heading", { level: 2 })).toHaveCount(5);
		await expect(page.getByRole("link", { name: "GitHub issues" })).toBeVisible();
	});

	test("never scrolls sideways", async ({ page }) => {
		await page.goto("/privacy");

		const box = await page.getByRole("main").boundingBox();
		expect(box?.x).toBeGreaterThanOrEqual(0);
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
	});
});
