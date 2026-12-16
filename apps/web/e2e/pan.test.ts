import { test as base, expect, type Page } from "@playwright/test";

import { answerNamePrompt } from "./firstVisit";

// A drag from a building pans the map (#1206): the press the barn's button keeps to itself becomes
// the map's once it moves 4 px, and letting go opens nothing. The unit tests cover each kind of
// piece; this spec drags through the real layout and the real React Aria press, as a mouse at
// desktop width and as a trusted touch at phone width, which only Chromium's DevTools protocol
// gives; Firefox and WebKit drag with a mouse at phone width too, as plant.test.ts does.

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

/**
 * Presses at `from`, moves 60 px across and 30 px down or up towards the screen's middle in 12
 * steps, so the barn stays on screen for the tap after, and lets go.
 */
async function drag(page: Page, from: Point, isTouch: boolean) {
	const middle = await page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));
	const to = {
		x: from.x + Math.sign(middle.x - from.x) * 60,
		y: from.y + Math.sign(middle.y - from.y) * 30,
	};
	if (!isTouch) {
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(to.x, to.y, { steps: 12 });
		await page.mouse.up();
		return;
	}

	const session = await page.context().newCDPSession(page);
	await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
	for (let step = 1; step <= 12; step++) {
		const point = {
			x: from.x + ((to.x - from.x) * step) / 12,
			y: from.y + ((to.y - from.y) * step) / 12,
		};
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
		const barn = page.getByRole("button", { name: "Barn", exact: true });
		await expect(barn).toBeVisible();
		const storage = page.getByRole("dialog", { name: "Storage" });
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
		await expect(storage).toBeVisible();
	});
});
