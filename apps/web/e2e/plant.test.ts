import { test as base, expect, type Locator, type Page } from "@playwright/test";

import { answerNamePrompt, skipSaveNote } from "./firstVisit";

// Drag to plant (#1091, #1134): a press on a crop bubble in an empty plot's strip, dragged across
// the field, plants the plot the strip opened on and every empty plot it passes. The unit tests
// stub the hit-testing, so this spec drags through the real popover and the real layout, as a
// mouse at desktop width and as a touch at phone width. It passes on 4af8855 in Chromium, which
// neither starts its own drag of the bubble's picture under Playwright's mouse nor keeps a touch's
// events on a bubble that left the page; the unit tests hold those causes. Only Chromium gives a
// trusted touch here: Firefox and WebKit drag with a mouse at phone width too.

/**
 * Firefox's phone project drags in a touch-capable page without Playwright's `isMobile`, which
 * Playwright documents as unsupported in Firefox (#1134). There it puts the tab in Responsive
 * Design Mode (`inRDMPane`), where we saw Firefox send no pointer events for mouse input, as if
 * DevTools were to turn the mouse into touches, which Playwright doesn't. So the press never reached
 * the sweep, and the bubble's picture started the browser's own drag. No page a player opens runs in
 * that mode.
 * Without `isMobile` the page keeps its touch (`hasTouch`, a coarse pointer), as on a laptop with a
 * touch screen and a mouse, and the mouse drag is the one a real Firefox delivers.
 */
const test = base.extend({
	isMobile: async ({ isMobile, browserName }, use) => {
		await use(isMobile && browserName !== "firefox");
	},
});

// A new farm starts with 50 coins, and a wheat seed costs 2 (sliceContent).
const startCoins = 50;
const seedPrice = 2;

interface Point {
	readonly x: number;
	readonly y: number;
}

/** The middle of an element's box on the screen. */
async function findMiddle(element: Locator): Promise<Point> {
	const box = await element.boundingBox();
	if (box === null) throw new Error("The element isn't drawn.");

	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The middle of plot `index`'s footprint (from 0), which a pointer over the field hits. */
function findPlot(page: Page, index: number): Promise<Point> {
	return findMiddle(page.locator(`[data-lot-tile="plot"][data-lot-index="${String(index)}"]`));
}

/** The points of a straight line from `from` to `to`, in 12 steps. */
function walk(from: Point, to: Point): Point[] {
	return Array.from({ length: 12 }, (_, step) => ({
		x: from.x + ((to.x - from.x) * (step + 1)) / 12,
		y: from.y + ((to.y - from.y) * (step + 1)) / 12,
	}));
}

/**
 * Presses at `from` and moves through `to` in turn, then lets go, calling `during` once the first
 * stretch is walked, while the drag still holds. A trusted touch where the engine gives one
 * (Chromium's DevTools protocol), so the touch keeps its implicit capture on the bubble it pressed;
 * a mouse otherwise, since Playwright's touchscreen only taps.
 */
async function drag(
	page: Page,
	from: Point,
	to: readonly Point[],
	isTouch: boolean,
	during: () => Promise<void>,
) {
	const stretches = to.map((point, i) => walk(i === 0 ? from : (to[i - 1] ?? from), point));
	if (!isTouch) {
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		for (const [i, stretch] of stretches.entries()) {
			for (const point of stretch) await page.mouse.move(point.x, point.y);
			if (i === 0) await during();
		}
		await page.mouse.up();
		return;
	}

	const session = await page.context().newCDPSession(page);
	await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
	for (const [i, stretch] of stretches.entries()) {
		for (const point of stretch) {
			await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
		}
		if (i === 0) await during();
	}
	await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	await session.detach();
}

test.describe("drag to plant", () => {
	test("plants the plot the strip opened on and each empty plot a drag passes", async ({
		page,
		hasTouch,
		browserName,
	}) => {
		await answerNamePrompt(page);
		await skipSaveNote(page);
		await page.goto("/");
		const plot = page.getByRole("button", { name: "Plot 6: empty" });
		await expect(plot).toBeVisible();
		// A touch project's page stays touch-capable, in Firefox too (see `test` above).
		if (hasTouch) {
			expect(await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches)).toBe(true);
		}
		// Plot 6 is the front-most plot; the drag runs back across Plots 5 and 4.
		const path = [await findPlot(page, 4), await findPlot(page, 3)];

		if (hasTouch) await plot.tap();
		else await plot.click();
		const strip = page.getByRole("dialog", { name: "Plot 6" });
		const wheat = strip.getByRole("button", { name: "Plant wheat, 2 coins, 2 min" });
		await expect(wheat).toBeVisible();
		// While the drag holds, the crop's picture follows the pointer (#1158).
		const carried = page.locator("[data-carried='wheat']");
		// A mouse's cursor gives way to it; Firefox and WebKit drag with a mouse at phone width too.
		const isTouch = hasTouch && browserName === "chromium";
		await drag(page, await findMiddle(wheat), path, isTouch, async () => {
			await expect(carried).toBeVisible();
			await expect(page.locator("html[data-carrying]")).toHaveCount(isTouch ? 0 : 1);
		});

		// The picture went with the drag, and the cursor is back; the strip got out of the way,
		// and each plot the drag passed holds wheat.
		await expect(carried).toHaveCount(0);
		await expect(page.locator("html[data-carrying]")).toHaveCount(0);
		await expect(strip).toBeHidden();
		for (const n of [6, 5, 4]) {
			await expect(
				page.getByRole("button", { name: `Plot ${String(n)}: wheat, growing` }),
			).toBeVisible();
		}
		// One seed price per planted plot, so no plot was planted twice. The path may cross another
		// plot's footprint on the way, so the count is read, not assumed.
		const planted = await page.getByRole("button", { name: /^Plot \d: wheat, growing$/ }).count();
		await expect(page.getByText(`${String(startCoins - seedPrice * planted)} coins`)).toBeVisible();
	});
});
