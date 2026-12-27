import { test as base, expect, type Locator, type Page } from "@playwright/test";

import { answerNamePrompt } from "./firstVisit";

// Where the save note's ⓘ stands (#1230): right of the player panel in the top row on a desktop,
// on top of the corner rail on a phone, as before. The desktop projects check the desktop sizes,
// and the phone projects a phone upright and on its side.

/** Firefox's phone project without `isMobile`, which Playwright doesn't support there (plant.test.ts). */
const test = base.extend({
	isMobile: async ({ isMobile, browserName }, use) => {
		await use(isMobile && browserName !== "firefox");
	},
});

const noteName = "Where your farm is saved";
// The last is a narrow desktop window with a mouse, as 1280 px at 400% zoom is: the note keeps to
// the screen there too (WCAG 1.4.10; #1249).
const desktopSizes = [
	{ width: 1024, height: 680 },
	{ width: 1440, height: 900 },
	{ width: 320, height: 600 },
] as const;
const phoneSizes = [
	{ width: 360, height: 720 },
	{ width: 720, height: 360 },
] as const;
// The `phone` variant's query (globals.css), which Firefox's touch emulation may not meet.
const phoneQuery =
	"(pointer: coarse) and (max-width: 699px), (pointer: coarse) and (max-height: 499px)";

interface Size {
	readonly width: number;
	readonly height: number;
}

/** A box that must be drawn. */
async function measure(locator: Locator) {
	const box = await locator.boundingBox();
	if (box === null) throw new Error("The piece isn't drawn.");

	return box;
}

/** Opens a new player's farm at `size`; the note opens itself on this first visit (MUST-09.3). */
async function openFarm(page: Page, size: Size) {
	await page.setViewportSize(size);
	await answerNamePrompt(page);
	await page.goto("/");
	const hud = page.getByRole("region", { name: "Farm status" });
	await expect(hud.getByRole("button", { name: "Storage" })).toBeVisible();
	return hud;
}

/** Resizes the page to `size`; whether the screen then has the phone layout. */
async function resize(page: Page, size: Size) {
	await page.setViewportSize(size);
	return await page.evaluate((query) => matchMedia(query).matches, phoneQuery);
}

/** The ⓘ, in the top row between the player panel and the coins. */
async function expectBesidePanel(page: Page, hud: Locator) {
	const [infoBox, panelBox, coinsBox] = await Promise.all([
		measure(hud.getByRole("button", { name: noteName, exact: true })),
		measure(page.locator("[data-player-panel]")),
		measure(hud.getByText(/ coins$/u)),
	]);
	expect(infoBox.x).toBeGreaterThanOrEqual(panelBox.x + panelBox.width);
	expect(infoBox.x + infoBox.width).toBeLessThan(coinsBox.x);
	expect(infoBox.y).toBeGreaterThanOrEqual(panelBox.y);
	expect(infoBox.y + infoBox.height).toBeLessThanOrEqual(panelBox.y + panelBox.height);
}

/** The ⓘ, on top of the corner rail, in the Storage button's column. */
async function expectOnRail(hud: Locator, size: Size) {
	const [infoBox, storageBox] = await Promise.all([
		measure(hud.getByRole("button", { name: noteName, exact: true })),
		measure(hud.getByRole("button", { name: "Storage" })),
	]);
	const middle = (box: { x: number; width: number }) => box.x + box.width / 2;
	expect(Math.abs(middle(infoBox) - middle(storageBox))).toBeLessThan(1);
	expect(infoBox.y).toBeLessThan(storageBox.y);
	expect(infoBox.y).toBeGreaterThan(size.height / 3);
}

/** The note, wholly on screen, and under the ⓘ on a desktop. */
async function expectNoteOnScreen(hud: Locator, size: Size, isPhone: boolean) {
	const [noteBox, infoBox] = await Promise.all([
		measure(hud.getByRole("group", { name: noteName })),
		measure(hud.getByRole("button", { name: noteName, exact: true })),
	]);
	expect(noteBox.x).toBeGreaterThanOrEqual(0);
	expect(noteBox.y).toBeGreaterThanOrEqual(0);
	expect(noteBox.x + noteBox.width).toBeLessThanOrEqual(size.width);
	expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(size.height);
	if (!isPhone) expect(noteBox.y).toBeGreaterThan(infoBox.y + infoBox.height);
}

/** Closes the note by its ×, then, opened again, by Escape from inside it: focus back on ⓘ. */
async function expectNoteCloses(page: Page, hud: Locator) {
	const info = hud.getByRole("button", { name: noteName, exact: true });
	const note = hud.getByRole("group", { name: noteName });
	await note.getByRole("button", { name: `Close ${noteName}` }).click();
	await expect(note).toBeHidden();
	await expect(info).toBeFocused();
	await info.click();
	await page.keyboard.press("Tab");
	await expect(note.getByRole("button", { name: `Close ${noteName}` })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(note).toBeHidden();
	await expect(info).toBeFocused();
}

/** The names of the HUD's buttons in the screen's lower half. */
async function listLowerButtons(hud: Locator, size: Size) {
	const names = await Promise.all(
		(await hud.getByRole("button").all()).map(async (button) => {
			const box = await measure(button);
			return box.y > size.height / 2 ? await button.getAttribute("aria-label") : null;
		}),
	);
	return names.filter((name) => name !== null);
}

test.describe("the save note's ⓘ (#1230)", () => {
	test("stands where the layout puts it at each size, and its note opens on screen and closes", async ({
		page,
		hasTouch,
		browserName,
	}) => {
		const sizes = hasTouch ? phoneSizes : desktopSizes;
		const hud = await openFarm(page, sizes[0]);

		for (const size of sizes) {
			const isPhone = await resize(page, size);
			// A desktop project has the desktop layout; a phone project the phone's, but Firefox's.
			if (!hasTouch || browserName !== "firefox") expect(isPhone).toBe(hasTouch);

			if (isPhone) await expectOnRail(hud, size);
			else await expectBesidePanel(page, hud);

			const note = hud.getByRole("group", { name: noteName });
			if (!(await note.isVisible())) {
				await hud.getByRole("button", { name: noteName, exact: true }).click();
			}
			await expectNoteOnScreen(hud, size, isPhone);
			await expectNoteCloses(page, hud);
		}
	});

	test("leaves the desktop's bottom row to the order board and Storage, and the map's box as it was", async ({
		page,
		hasTouch,
	}) => {
		// The bottom row is the desktop's; a phone has the rail, which the test above checks.
		const sizes = hasTouch ? [{ width: 1024, height: 680 }] : desktopSizes.slice(0, 2);
		const hud = await openFarm(page, sizes[0] ?? desktopSizes[0]);
		for (const size of sizes) {
			const isPhone = await resize(page, size);

			expect(await listLowerButtons(hud, size)).toEqual(
				isPhone ? [noteName, "Orders", "Storage"] : ["Orders", "Storage"],
			);
			// The box the HUD leaves the map (#1177): 84 px from the top and 88 px from the bottom on
			// a desktop, 76 px from the top and none from the bottom on a phone.
			const mapBox = await measure(hud.locator(":scope > div[aria-hidden]").first());
			expect(mapBox.y).toBe(isPhone ? 76 : 84);
			expect(size.height - (mapBox.y + mapBox.height)).toBe(isPhone ? 0 : 88);
		}
	});
});
