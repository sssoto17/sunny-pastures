import { expect, type Page } from "@playwright/test";

/**
 * Answers the first visit's name prompt (#872; MUST-09.1) whenever it shows, before the next action
 * or assertion, so a spec about the farm can sign in a new player as before. Playwright's locator
 * handler runs only while the dialog is visible, so a return visit, which isn't asked, is unchanged.
 */
export async function answerNamePrompt(page: Page): Promise<void> {
	const prompt = page.getByRole("dialog", { name: "What should we call you?" });
	await page.addLocatorHandler(prompt, async () => {
		await prompt.getByRole("textbox", { name: "Your name" }).fill("Tester");
		await prompt.getByRole("button", { name: "Start farming" }).click();
		await expect(prompt).toBeHidden();
	});
}

/**
 * Marks the save note as already opened once in this browser (MUST-09.3), so it waits behind its ⓘ
 * and a spec about the map can press what the note would cover: on a desktop it opens downward over
 * the farm (#1230).
 */
export async function skipSaveNote(page: Page): Promise<void> {
	await page.addInitScript(() => {
		localStorage.setItem("sunny-pastures:save-note-shown", "1");
	});
}
