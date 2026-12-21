import { test as base, expect, type Page } from "@playwright/test";

import { answerNamePrompt, skipSaveNote } from "./firstVisit";

// A building takes a press wherever its picture shows, not only on its tile (#1207). The barn's
// picture is replaced by one made here: a narrow tower that stands above the tile, on a clear
// square, so a press above the tile on the tower opens the barn and one on the grass beside it
// opens nothing. No art is read (#653): CI draws placeholders, each a square as wide as its lot.

/** Firefox's phone project without `isMobile`, which Playwright doesn't support there (plant.test.ts). */
const test = base.extend({
	isMobile: async ({ isMobile, browserName }, use) => {
		await use(isMobile && browserName !== "firefox");
	},
});

/** A tower across the middle eighth of a clear square, its full height. */
const tower = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="28" y="0" width="8" height="64" fill="#a8553a"/></svg>`;

async function findBarnTile(page: Page) {
	const box = await page.locator('[data-lot-tile="barn"]').boundingBox();
	if (box === null) throw new Error("The barn isn't drawn.");

	return box;
}

/**
 * Pans the map with its arrow keys until the barn's tile stands in the screen's middle, clear of
 * the HUD at the top, which opens on the barn's roof at desktop width.
 */
async function centreBarn(page: Page) {
	await page.getByRole("group", { name: "Farm map" }).focus();
	const screen = await page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));
	for (let i = 0; i < 20; i++) {
		const box = await findBarnTile(page);
		const [dx, dy] = [box.x + box.width / 2 - screen.x, box.y + box.height / 2 - screen.y];
		if (Math.abs(dx) < 60 && Math.abs(dy) < 60) return;

		const isAcross = Math.abs(dx) >= Math.abs(dy);
		const across = dx < 0 ? "ArrowLeft" : "ArrowRight";
		const down = dy < 0 ? "ArrowUp" : "ArrowDown";
		await page.keyboard.press(isAcross ? across : down);
	}
}

/** Points above the barn's tile: on the tower, and on the grass a tower's width beside it. */
async function findAboveTile(page: Page) {
	const box = await findBarnTile(page);

	// The square is as wide as the tile's box and centred on it, so it stands 54 px above the box at
	// zoom 1 (256 px over 148): a tenth of the width up is on it.
	const y = box.y - box.width * 0.1;
	const middle = box.x + box.width / 2;
	return { tower: { x: middle, y }, grass: { x: middle - box.width * 0.25, y } };
}

async function press(page: Page, at: { x: number; y: number }, isTouch: boolean) {
	if (isTouch) await page.touchscreen.tap(at.x, at.y);
	else await page.mouse.click(at.x, at.y);
}

test.describe("a building's picture", () => {
	test("takes a press above its tile where it shows, and none on the grass beside it", async ({
		page,
		hasTouch,
	}) => {
		await page.route("**/sprites/placeholder/barn-building.svg", (route) =>
			route.fulfill({ contentType: "image/svg+xml", body: tower }),
		);
		await answerNamePrompt(page);
		await skipSaveNote(page);
		await page.goto("/");
		const barn = page.getByRole("button", { name: "Barn", exact: true });
		await expect(barn).toBeVisible();
		// Its picture's shape is read once the picture loads.
		await expect(barn.locator("[data-lot-picture]")).toHaveCount(1);
		await centreBarn(page);
		const { tower: onTower, grass } = await findAboveTile(page);

		if (!hasTouch) {
			await page.mouse.move(grass.x, grass.y);
			await expect(barn).not.toHaveAttribute("data-hovered");
			await page.mouse.move(onTower.x, onTower.y);
			await expect(barn).toHaveAttribute("data-hovered");
		}

		await press(page, grass, hasTouch);
		// React Aria clicks for a touch 80 ms after it lifts: past that, nothing has opened.
		await page.waitForTimeout(300);
		await expect(page.getByRole("dialog")).toHaveCount(0);

		await press(page, onTower, hasTouch);
		await expect(page.getByRole("dialog", { name: "Storage" })).toBeVisible();
	});
});
