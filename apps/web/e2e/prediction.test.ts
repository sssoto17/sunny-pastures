import { expect, test, type Locator, type Page, type Route, type TestInfo } from "@playwright/test";

// The BASE-05 timing spec (#674; ADR-0011, section 3; CONSTRAINTS.md, "Prediction (BASE-05)"): a
// tap's prediction shows within 100 ms, before the server answers (MUST-12.1). It runs only in the
// three `*-phone-timing` projects, one at a time and after every other spec (playwright.config.mts;
// ADR-0011, section 5).
// Pattern: a probe the test injects times the tap in the page, so the app carries no test code and
// no runner-to-browser round trip is counted. Rejected (ADR-0011): an app-side `performance.mark`,
// and a clock read on the test side.

/** MUST-12.1's budget, in ms. */
const budgetMs = 100;
// CONSTRAINTS.md, "Timing checks": taps discarded first, then taps per measured set.
const warmUpTaps = 3;
const measuredTaps = 10;
// A new farm starts with six plots (sliceContent's `start`), so each farm gives six taps.
const plotsPerFarm = 6;

/** What the injected probe puts on `window`. */
interface Probe {
	/** Starts watching: the next trusted tap is the start, `text` inside `selector` the end. */
	arm(selector: string, text: string): void;
	/** The ms from the armed tap to just after the frame that shows the prediction. */
	result: Promise<number> | null;
}

type ProbeWindow = Window & { base05Probe?: Probe };

test.describe("the prediction (BASE-05)", () => {
	test("shows within 100 ms of a tap, while the answer is held", async ({ page }, testInfo) => {
		// Up to 23 taps, with a new farm every six.
		test.setTimeout(180_000);
		await page.addInitScript(installProbe);
		const answers = await holdActionAnswers(page);
		const tapper = createTapper(page, answers);
		await page.goto("/");

		for (let i = 0; i < warmUpTaps; i += 1) await tapper.tapNext();

		// One automatic re-measure with a full new set, never more (CONSTRAINTS.md, "Timing checks").
		const sets = [await measureSet(tapper)];
		if (median(sets[0] ?? []) > budgetMs) sets.push(await measureSet(tapper));

		await reportSets(testInfo, sets);
		const medians = sets.map(median);
		expect(
			medians.some((value) => value <= budgetMs),
			`every median over ${String(budgetMs)} ms: ${medians.join(", ")}`,
		).toBe(true);
	});
});

/**
 * The probe, run in the page before its own scripts by `page.addInitScript`. It reads the trusted
 * tap's `event.timeStamp` (pointer, touch or mouse, whichever the engine fires first), sees the
 * prediction appear through a `MutationObserver`, then waits for the next `requestAnimationFrame`
 * and a `setTimeout(0)` queued from it, which approximates "after that frame's paint" (ADR-0011,
 * section 3, "the after-paint step"). Self-contained: Playwright sends its source to the page.
 */
function installProbe(): void {
	let isArmed = false;
	let tapAt: number | null = null;
	const markTap = (event: Event) => {
		if (isArmed && tapAt === null && event.isTrusted) tapAt = event.timeStamp;
	};
	for (const type of ["pointerdown", "touchstart", "mousedown"]) {
		window.addEventListener(type, markTap, { capture: true, passive: true });
	}

	const probe: Probe = {
		result: null,
		arm(selector, text) {
			isArmed = true;
			tapAt = null;
			probe.result = new Promise((resolve) => {
				const observer = new MutationObserver(() => {
					const start = tapAt;
					if (start === null) return;
					if (document.querySelector(selector)?.textContent.includes(text) !== true) return;

					observer.disconnect();
					isArmed = false;
					requestAnimationFrame(() => {
						setTimeout(() => {
							resolve(performance.now() - start);
						}, 0);
					});
				});
				observer.observe(document, { subtree: true, childList: true, characterData: true });
			});
		},
	};
	(window as ProbeWindow).base05Probe = probe;
}

interface HeldAnswers {
	/** The action requests held and not yet let through. */
	held(): number;
	/** The action answers the page has received. */
	answered(): number;
	/** Lets every held request through and waits for their answers. */
	release(): Promise<void>;
}

/** Holds each `POST /api/farm/actions` at the network until `release`, so its answer waits. */
async function holdActionAnswers(page: Page): Promise<HeldAnswers> {
	let held: Route[] = [];
	let answered = 0;
	page.on("response", (response) => {
		if (isActionCall(response.url(), response.request().method())) answered += 1;
	});
	await page.route(
		(url) => url.pathname === "/api/farm/actions",
		(route) => {
			held.push(route);
		},
	);

	return {
		held: () => held.length,
		answered: () => answered,
		async release() {
			const routes = held;
			held = [];
			const expected = answered + routes.length;
			await Promise.all(routes.map((route) => route.continue()));
			await expect.poll(() => answered).toBe(expected);
		},
	};
}

function isActionCall(url: string, method: string): boolean {
	return method === "POST" && new URL(url).pathname === "/api/farm/actions";
}

/** Plants wheat on the next empty plot, one tap each, and starts a new farm when they run out. */
function createTapper(page: Page, answers: HeldAnswers): { tapNext(): Promise<number> } {
	let plot = 0;
	return {
		async tapNext() {
			if (plot === plotsPerFarm) {
				await startNewFarm(page);
				plot = 0;
			}
			plot += 1;
			return await tapPlant(page, answers, `Plot ${String(plot)}`);
		},
	};
}

/** A new anonymous player: the session lives in `localStorage`, so clearing it signs in anew. */
async function startNewFarm(page: Page): Promise<void> {
	await page.evaluate(() => {
		localStorage.clear();
	});
	await page.reload();
}

/** One measured tap: Plant on `label`'s popover. Returns the probe's time, in ms. */
async function tapPlant(page: Page, answers: HeldAnswers, label: string): Promise<number> {
	const dialog = await openPopover(page, label);
	const answeredBefore = answers.answered();

	await page.evaluate((name) => {
		const probe = (window as ProbeWindow).base05Probe;
		if (probe === undefined) throw new Error("The probe isn't installed.");
		probe.arm(`[role="dialog"][aria-label="${name}"]`, "Wheat is growing");
	}, label);
	await dialog.getByRole("button", { name: "Plant wheat" }).tap();
	const elapsed = await page.evaluate(async () => {
		const result = (window as ProbeWindow).base05Probe?.result;
		if (result === null || result === undefined) throw new Error("The probe wasn't armed.");
		return await result;
	});

	// The prediction showed while the answer was held: the action reached the route and is still
	// there, and no action answer arrived since the tap.
	await expect.poll(() => answers.held()).toBe(1);
	expect(answers.answered()).toBe(answeredBefore);
	await answers.release();

	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	return elapsed;
}

/**
 * Opens `label`'s popover with the keyboard. Only the Plant tap is measured, and a tap on a lot's
 * middle can land on the lot in front of it (e2e/farm.test.ts), so the lot is focused instead.
 */
async function openPopover(page: Page, label: string): Promise<Locator> {
	const lot = page.getByRole("button", { name: `${label}: empty` });
	await expect(lot).toBeVisible();
	await lot.focus();
	await page.keyboard.press("Enter");
	const dialog = page.getByRole("dialog", { name: label });
	await expect(dialog.getByText(`${label} is empty.`)).toBeVisible();
	return dialog;
}

async function measureSet(tapper: { tapNext(): Promise<number> }): Promise<number[]> {
	const samples: number[] = [];
	for (let i = 0; i < measuredTaps; i += 1) samples.push(await tapper.tapNext());
	return samples;
}

/** The median; the mean of the middle two for an even count. */
function median(samples: readonly number[]): number {
	const sorted = [...samples].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	if (sorted.length % 2 === 1) return sorted[middle] ?? Number.NaN;

	return ((sorted[middle - 1] ?? Number.NaN) + (sorted[middle] ?? Number.NaN)) / 2;
}

/** Each set's samples and median, in the run's output and as a JSON attachment. */
async function reportSets(testInfo: TestInfo, sets: readonly (readonly number[])[]): Promise<void> {
	const report = sets.map((samples, i) => ({
		set: i + 1,
		samplesMs: samples.map((value) => Math.round(value * 10) / 10),
		medianMs: Math.round(median(samples) * 10) / 10,
	}));
	for (const { set, samplesMs, medianMs } of report) {
		console.log(
			`BASE-05 ${testInfo.project.name} set ${String(set)}: median ${String(medianMs)} ms ` +
				`(budget ${String(budgetMs)}); samples ${samplesMs.join(", ")}`,
		);
	}
	await testInfo.attach("base05-samples.json", {
		body: JSON.stringify({ budgetMs, sets: report }, null, "\t"),
		contentType: "application/json",
	});
}
