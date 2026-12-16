import { test as base, expect, type Page } from "@playwright/test";

import { answerNamePrompt } from "./firstVisit";

// A drag from a building pans the map and opens nothing (#1206), through the real layout and React
// Aria's real press: a mouse at desktop width, a trusted touch at phone width in Chromium (its
// DevTools protocol), and a mouse at phone width in Firefox and WebKit, as plant.test.ts does.

/** Firefox's phone project without `isMobile`, which Playwright doesn't support there (plant.test.ts). */
const test = base.extend({
	isMobile: async ({ isMobile, browserName }, use) => {
		await use(isMobile && browserName !== "firefox");
	},
});

interface Point {
	readonly x: number;
	readonly y: number;
}

/** The middle of the barn's footprint, the part of its button that takes a press (#699). */
async function findBarn(page: Page): Promise<Point> {
	const box = await page.locator('[data-lot-tile="barn"]').boundingBox();
	if (box === null) throw new Error("The barn isn't drawn.");

	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Presses at `from`, moves 60 px across and 30 px towards the screen's middle, and lets go. */
async function drag(page: Page, from: Point, isTouch: boolean) {
	const middle = await page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));
	const [dx, dy] = [Math.sign(middle.x - from.x) * 60, Math.sign(middle.y - from.y) * 30];
	const steps = Array.from({ length: 12 }, (_, i) => ({
		x: from.x + (dx * (i + 1)) / 12,
		y: from.y + (dy * (i + 1)) / 12,
	}));
	if (!isTouch) {
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		for (const point of steps) await page.mouse.move(point.x, point.y);
		await page.mouse.up();
		return;
	}

	const session = await page.context().newCDPSession(page);
	await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
	for (const point of steps) {
		await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
	}
	await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	await session.detach();
}

test.describe("a drag from a building", () => {
	test("pans the map and opens nothing, while a tap still opens it", async ({
		page,
		hasTouch,
		browserName,
	}) => {
		const isTouch = hasTouch && browserName === "chromium";
		await answerNamePrompt(page);
		await page.goto("/");
		await expect(page.getByRole("button", { name: "Barn", exact: true })).toBeVisible();
		const before = await findBarn(page);

		await drag(page, before, isTouch);
		// React Aria clicks for a touch 80 ms after it lifts: past that, nothing has opened.
		await page.waitForTimeout(300);

		// The barn moved with the pointer, and neither it nor anything else opened.
		const after = await findBarn(page);
		expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(20);
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await expect(page.locator("[data-dragging]")).toHaveCount(0);

		// A tap on the same building still opens its dialog.
		if (isTouch) await page.touchscreen.tap(after.x, after.y);
		else await page.mouse.click(after.x, after.y);
		await expect(page.getByRole("dialog", { name: "Storage" })).toBeVisible();
	});
});
