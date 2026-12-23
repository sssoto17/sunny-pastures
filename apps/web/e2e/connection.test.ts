import { expect, test, type Page } from "@playwright/test";

import { answerNamePrompt } from "./firstVisit";

// The connection specs (#868; MUST-12.5, MUST-12.6): a lost connection shows "Reconnecting…" and
// blocks new actions until the same key gets its answer, two tabs on one farm each show the
// server's farm after their next answer, and a page older than the server reloads (#1477). All run
// in the six engine projects, each test with a fresh browser context, so a new anonymous player and
// farm (e2e/farm.test.ts).

// A new farm starts with 50 coins, and a wheat seed costs 2 (sliceContent).
const startCoins = 50;
const seedPrice = 2;

test.describe("the connection", () => {
	test("shows Reconnecting… and blocks actions while it is lost, then lands the action once", async ({
		page,
		context,
	}) => {
		const keys: string[] = [];
		let isOffline = false;
		await page.route(
			(url) => url.pathname === "/api/farm/actions",
			async (route) => {
				keys.push((await route.request().headerValue("idempotency-key")) ?? "");
				if (keys.length === 1) {
					// The first send reaches the server, then the network drops before its answer.
					await route.fetch();
					isOffline = true;
					await context.setOffline(true);
					await route.abort("internetdisconnected");
					return;
				}

				if (isOffline) await route.abort("internetdisconnected");
				else await route.continue();
			},
		);
		await answerNamePrompt(page);
		await page.goto("/");

		await plantWheat(page, 6);
		const status = page.getByRole("status");
		await expect(status).toHaveText("Reconnecting…");
		// The client gives up after 3 retries, 1 s apart (ADR-0010, section 5), so the checks
		// while offline stay short.
		const other = await openPlot(page, 5);
		await expect(other.getByRole("button", { name: wheatBubble })).toBeDisabled();

		// The retry after reconnecting is the one answered: the client didn't give up and undo it.
		const landed = page.waitForResponse(
			(response) => isActionUrl(response.url()) && response.status() === 200,
		);
		isOffline = false;
		await context.setOffline(false);
		await landed;
		await expect(status).toHaveText("");
		await expect(other.getByRole("button", { name: wheatBubble })).toBeEnabled();
		// No "the action was undone" toast: the retries didn't give up (store/sync.ts).
		await expect(page.getByText("The game server did not answer", { exact: false })).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(page.getByRole("button", { name: planted(6) })).toBeVisible();
		expect(keys.length).toBeGreaterThan(1);
		expect(new Set(keys).size).toBe(1);

		// The server's farm holds the planting once: one seed paid, Plot 6 growing.
		await page.reload();
		await expect(page.getByText(`${String(startCoins - seedPrice)} coins`)).toBeVisible();
		await expect(page.getByRole("button", { name: planted(6) })).toBeVisible();
	});

	test("Reload gets a page with old code into the game after an update", async ({ page }) => {
		// Stands in for a release: the server answers under the next rules version, which this build
		// doesn't run, until the page is loaded again.
		let pageLoads = 0;
		page.on("request", (request) => {
			if (request.isNavigationRequest()) pageLoads += 1;
		});
		await page.route(
			(url) => url.pathname === "/api/farm",
			async (route) => {
				if (pageLoads > 1) {
					await route.continue();
					return;
				}

				const response = await route.fetch();
				const body = (await response.json()) as { farm: { rulesVersion: number } };
				body.farm.rulesVersion += 1;
				await route.fulfill({ response, json: body });
			},
		);
		await answerNamePrompt(page);
		await page.goto("/");

		await expect(page.getByText("The game has been updated.", { exact: false })).toBeVisible();
		// With the keyboard, as the other presses here: Firefox's phone project sends no pointer events
		// for a mouse click, so React Aria never sees the press (plant.test.ts).
		await page.getByRole("button", { name: "Reload" }).press("Enter");
		await expect(page.getByRole("button", { name: "Plot 6: empty" })).toBeVisible();
		expect(pageLoads).toBe(2);
	});

	test("two pages on one farm each show the server's farm after their next answer", async ({
		context,
	}) => {
		// The session lives in the context's `localStorage`, so the second page opens the same farm
		// once the first has signed in.
		const first = await context.newPage();
		await answerNamePrompt(first);
		await first.goto("/");
		await expect(first.getByRole("button", { name: "Plot 6: empty" })).toBeVisible();
		const second = await context.newPage();
		await second.goto("/");
		await expect(second.getByRole("button", { name: "Plot 5: empty" })).toBeVisible();

		await plantWheatAnswered(first, 6);
		await plantWheatAnswered(second, 5);
		// The second page's answer is the server's farm, which holds the first page's planting.
		await expect(second.getByRole("button", { name: planted(6) })).toBeVisible();
		await expect(second.getByText(`${String(startCoins - 2 * seedPrice)} coins`)).toBeVisible();

		await plantWheatAnswered(first, 4);
		await expect(first.getByRole("button", { name: planted(5) })).toBeVisible();
		await expect(first.getByText(`${String(startCoins - 3 * seedPrice)} coins`)).toBeVisible();
	});
});

/**
 * Plot `n`'s name once it holds wheat: a new farm's wheat ripens in 12 s (#1439), which a slow run
 * can pass.
 */
function planted(n: number): RegExp {
	return new RegExp(`^(Plot ${String(n)}: wheat, growing|Harvest the wheat on plot ${String(n)})$`);
}

/** The wheat bubble in an empty plot's strip (#1091). */
const wheatBubble = "Plant wheat, 2 coins, 12 s";

/**
 * Opens Plot `n`'s popover with the keyboard: a tap on a lot's middle can land on the lot in front
 * of it (e2e/farm.test.ts), so the lot is focused instead.
 */
async function openPlot(page: Page, n: number) {
	const label = `Plot ${String(n)}`;
	await page.getByRole("button", { name: `${label}: empty` }).focus();
	await page.keyboard.press("Enter");
	const dialog = page.getByRole("dialog", { name: label });
	await expect(dialog).toBeVisible();
	return dialog;
}

/** Plants wheat on empty Plot `n` from its popover; the prediction shows before any answer. */
async function plantWheat(page: Page, n: number): Promise<void> {
	const dialog = await openPlot(page, n);
	await dialog.getByRole("button", { name: wheatBubble }).press("Enter");
	// The bubble plants and closes the strip (#1091); the plot shows the prediction at once.
	await expect(dialog).toBeHidden();
	await expect(
		page.getByRole("button", { name: `Plot ${String(n)}: wheat, growing` }),
	).toBeVisible();
}

/** `plantWheat`, then waits for the server's answer to it. */
async function plantWheatAnswered(page: Page, n: number): Promise<void> {
	const answered = page.waitForResponse((response) => isActionUrl(response.url()));
	await plantWheat(page, n);
	await answered;
}

function isActionUrl(url: string): boolean {
	return new URL(url).pathname === "/api/farm/actions";
}
