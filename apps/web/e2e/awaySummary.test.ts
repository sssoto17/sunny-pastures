import { expect, test } from "@playwright/test";

import { answerNamePrompt } from "./firstVisit";

// The away summary on return (#867; MUST-07.3), each test a fresh context, so a new player and farm
// (e2e/farm.test.ts). Times show in the browser's time zone, pinned so the test can name them.
test.use({ timezoneId: "UTC" });

const minute = 60_000;
// The feed mill's chicken feed recipe: 60 s for 2 chicken feed (sliceContent).
const recipeMs = minute;
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: "UTC" });

test.describe("the away summary", () => {
	test.beforeEach(async ({ page }) => {
		await answerNamePrompt(page);
	});

	test("shows a job that finished while the page was closed, with its count and time", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(page.getByRole("button", { name: "Plot 1: empty" })).toBeVisible();
		// A feed mill takes Level 2, so the reload gets the server's farm with a job started 2 h ago.
		const startedAt = Math.floor((Date.now() - 120 * minute) / minute) * minute;
		await page.route(
			(url) => url.pathname === "/api/farm",
			async (route) => {
				const response = await route.fetch();
				const json = (await response.json()) as {
					farm: { at: number; state: { time: number; facilities: unknown[] } };
				};
				json.farm.at = startedAt;
				json.farm.state.time = startedAt;
				json.farm.state.facilities[0] = {
					tier: 1,
					jobs: [{ status: "running", recipe: "chickenFeed", readyAt: startedAt + recipeMs }],
					lastRecipe: "chickenFeed",
					addOns: { loop: false, collector: false },
				};
				await route.fulfill({ response, json });
			},
		);
		await page.reload();

		const banner = page.getByRole("region", { name: "While you were away" });
		await expect(banner.getByText("Your farm made 2 chicken feed.")).toBeVisible();
		await banner.getByText("What happened when").click();
		await expect(banner.getByRole("listitem")).toHaveText([
			`${timeFormat.format(startedAt + recipeMs)} The feed mill finished 2 chicken feed.`,
		]);
		// It sits under the HUD's card, not over the map as a pop-up, and fits the width (BASE-02).
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await expect(banner).toBeInViewport({ ratio: 1 });

		// Tab past the map's lots to Dismiss (BASE-03); no lot is hidden under the banner (WCAG 2.4.11).
		const dismiss = banner.getByRole("button", { name: "Dismiss" });
		await page.getByRole("group", { name: "Farm map" }).focus();
		let lots = 0;
		for (let i = 0; i < 99 && !(await dismiss.evaluate((e) => e === document.activeElement)); i++) {
			await page.keyboard.press("Tab");
			const isHidden = await banner.evaluate((b) => {
				const [f, r] = [document.activeElement?.getBoundingClientRect(), b.getBoundingClientRect()];
				const isInside = f && f.top >= r.top && f.bottom <= r.bottom && f.left >= r.left;
				return !b.contains(document.activeElement) && isInside && f.right <= r.right;
			});
			expect(isHidden).toBe(false);
			lots += await page.locator(":focus [data-lot-tile]").count();
		}
		expect(lots).toBeGreaterThan(0);
		await expect(dismiss).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(banner).toHaveCount(0);
	});

	test("shows no summary when nothing happened since the last action", async ({ page }) => {
		await page.goto("/");
		const plot = page.getByRole("button", { name: "Plot 6: empty" });
		await plot.focus();
		await page.keyboard.press("Enter");
		const answered = page.waitForResponse(
			(response) => new URL(response.url()).pathname === "/api/farm/actions",
		);
		await page
			.getByRole("dialog", { name: "Plot 6" })
			.getByRole("button", { name: "Plant wheat, 2 coins, 2 min" })
			.press("Enter");
		await answered;

		// Wheat takes 2 minutes to grow, so nothing has finished by the reload.
		await page.reload();
		await expect(page.getByRole("button", { name: "Plot 6: wheat, growing" })).toBeVisible();
		await expect(page.getByRole("region", { name: "While you were away" })).toHaveCount(0);
	});
});
