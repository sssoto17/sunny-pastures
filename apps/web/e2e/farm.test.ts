import { expect, test } from "@playwright/test";

import { answerNamePrompt } from "./firstVisit";

// The smoke spec (#673; ADR-0011, section 5): it runs in all six projects, so every engine at both
// widths loads the farm and takes a tap. Each test has a fresh browser context with no stored
// session, so the page signs in a new anonymous player and creates its farm (MUST-09.1). Elements
// are found by role and accessible name, as a player using a screen reader would find them.

test.describe("the farm page", () => {
	test("asks a new player for a display name, then loads the farm, and not again on return (#872)", async ({
		page,
	}) => {
		await page.goto("/");

		const prompt = page.getByRole("dialog", { name: "What should we call you?" });
		await expect(prompt).toBeVisible();
		await expect(page.getByRole("group", { name: "Farm map" })).toHaveCount(0);
		await prompt.getByRole("textbox", { name: "Your name" }).fill("Clover");
		await prompt.getByRole("textbox", { name: "Your name" }).press("Enter");

		await expect(page.getByRole("group", { name: "Farm map" })).toBeVisible();
		await expect(page.getByRole("button", { name: "Plot 1: empty" })).toBeVisible();
		// The same browser opens the same farm, and the player already has a name (MUST-09.2).
		await page.reload();
		await expect(page.getByRole("button", { name: "Plot 1: empty" })).toBeVisible();
		await expect(prompt).toHaveCount(0);
	});

	test("answers a tap on a plot", async ({ page, hasTouch }) => {
		await answerNamePrompt(page);
		await page.goto("/");
		// Plot 6 is the front-most plot. Each lot's sprite is square while its tile is half as tall,
		// so a lot's button reaches over the lots behind it: a tap at the middle of Plot 1's button
		// lands on Plot 5 (found by this spec, #673).
		const plot = page.getByRole("button", { name: "Plot 6: empty" });
		await expect(plot).toBeVisible();
		const popover = page.getByRole("dialog", { name: "Plot 6" });
		await expect(popover).toBeHidden();

		// A trusted touch on the phone projects; a mouse click at desktop width, which has no touch.
		if (hasTouch) await plot.tap();
		else await plot.click();

		// The plot's strip of crop bubbles opens (#683, #1091).
		await expect(popover).toBeVisible();
		await expect(
			popover.getByRole("button", { name: "Plant wheat, 2 coins, 2 min" }),
		).toBeVisible();
	});
});
