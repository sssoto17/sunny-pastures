import { test as base, expect, type Locator, type Page } from "@playwright/test";

import { answerNamePrompt, skipSaveNote } from "./firstVisit";

// A drag from a building pans the map and opens nothing (#1206): a trusted touch at phone width in
// Chromium (its DevTools protocol), a mouse everywhere else, as plant.test.ts does.

/** Firefox's phone project without `isMobile`, which Playwright doesn't support there (plant.test.ts). */
const test = base.extend({
	isMobile: async ({ isMobile, browserName }, use) => {
		await use(isMobile && browserName !== "firefox");
	},
});

/** The middle of the barn's footprint, the part of its button that takes a press (#699). */
async function findBarn(page: Page) {
	const box = await page.locator('[data-lot-tile="barn"]').boundingBox();
	if (box === null) throw new Error("The barn isn't drawn.");

	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Answers the farm's load with the chicken pen bought, which a new player's farm hasn't. */
async function ownPen(page: Page) {
	await page.route("**/api/farm", async (route) => {
		const response = await route.fetch();
		const body = (await response.json()) as { farm: { state: { xp: number; pens: unknown[] } } };
		const pen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
		// The other pens keep their entries: the sim throws on a farm without one per content pen.
		const pens = body.farm.state.pens.map((owned, index) => (index === 0 ? pen : owned));
		body.farm.state = { ...body.farm.state, xp: 100, pens };
		await route.fulfill({ response, json: body });
	});
}

/** The left and top of an element on screen. */
async function findCorner(target: Locator) {
	const box = await target.boundingBox();
	if (box === null) throw new Error("The element isn't on screen.");

	return { x: box.x, y: box.y };
}

/** Presses at `from`, moves 60 px across and 30 px towards the screen's middle, and lets go. */
async function drag(page: Page, from: { x: number; y: number }, isTouch: boolean) {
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
		await skipSaveNote(page);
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

test.describe("a drag beside an open panel (#1359)", () => {
	test("pans the map with the panel on a desktop, not under a phone's sheet; a tap closes it", async ({
		page,
		hasTouch,
		browserName,
	}) => {
		const isTouch = hasTouch && browserName === "chromium";
		await answerNamePrompt(page);
		await skipSaveNote(page);
		await ownPen(page);
		await page.goto("/");
		const tile = page.locator('[data-lot-tile="pen"]').first();
		await expect(tile).toBeVisible();
		await page.getByRole("button", { name: /^Chicken pen/ }).press("Enter");
		const panel = page.getByRole("dialog", { name: "Chicken pen" });
		await expect(panel).toBeVisible();
		// The sheet's glide and the panel's slide-in are 400 ms.
		await page.waitForTimeout(600);
		const lotBefore = await findCorner(tile);
		const panelBefore = await findCorner(panel);

		// The screen's left edge, below the HUD: the grass beside the panel, the scrim over the sheet.
		const spot = { x: 20, y: 200 };
		await drag(page, spot, isTouch);
		await page.waitForTimeout(300);

		if (hasTouch) {
			// A mouse's drag ends in a click, which closes the sheet as before; the map stays.
			if (isTouch) expect(await findCorner(tile)).toEqual(lotBefore);
			return;
		}
		await expect(panel).toBeVisible();
		const lotAfter = await findCorner(tile);
		const panelAfter = await findCorner(panel);
		expect(lotAfter.x - lotBefore.x).toBeGreaterThan(20);
		expect(panelAfter.x - panelBefore.x).toBeCloseTo(lotAfter.x - lotBefore.x, 0);

		// The map around the panel is in use as before: one click opens the barn, and the panel goes.
		const barn = await findBarn(page);
		await page.mouse.click(barn.x, barn.y);
		await expect(page.getByRole("dialog", { name: "Storage" })).toBeVisible();
		await expect(panel).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog")).toHaveCount(0);

		await page.getByRole("button", { name: /^Chicken pen/ }).press("Enter");
		await expect(panel).toBeVisible();
		await page.mouse.click(spot.x, spot.y);
		await expect(panel).toHaveCount(0);
	});
});
