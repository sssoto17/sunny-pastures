import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { currentContent, type FarmState } from "@sunny-pastures/sim";

import { selectStorage } from "@/client/store";
import { useFarmHarness } from "@/client/store/tests/clock";
import { accept, failure, newEnvelope } from "@/client/store/tests/fakeApi";
import { renderWithStore } from "@/client/store/tests/held";
import { formatTimeLeft } from "@/components/words";

import Game from "../../Game";
import { getLotTile } from "../../map/tests/press";

const start = 1_000_000;
const growMs = currentContent.crops.wheat.growSeconds * 1000;

const harness = useFarmHarness(start);

afterEach(() => {
	vi.unstubAllGlobals();
});

type User = ReturnType<typeof userEvent.setup>;

/** Renders the game and answers its load with `state`, so the map is on screen. */
async function renderFarm(change: (farm: FarmState) => FarmState = (farm) => farm) {
	const user = userEvent.setup();
	const envelope = newEnvelope(start);
	renderWithStore(<Game />, harness.store);
	const farm = { ...envelope, state: change(envelope.state) };
	await act(() => harness.fake.loads[0]?.answer({ ok: true, farm }));
	return { user, envelope: farm };
}

/** A farm whose plots at `indexes` hold ripe wheat. */
function withRipe(...indexes: number[]) {
	return (farm: FarmState): FarmState => ({
		...farm,
		plots: farm.plots.map((plot, index) =>
			indexes.includes(index) ? { status: "ready", crop: "wheat" } : plot,
		),
	});
}

/** Opens empty Plot `n`'s strip and returns it. */
async function openPlot(user: User, n: number) {
	await user.click(getLotTile(new RegExp(`^Plot ${String(n)}:`)));
	return screen.getByRole("dialog", { name: `Plot ${String(n)}` });
}

function spriteOf(name: string): string | null {
	return screen.getByRole("button", { name }).querySelector("img")?.getAttribute("src") ?? null;
}

/** The tile of plot `index` (from 0), which a pointer over the field hits. */
function plotTile(index: number): HTMLElement {
	const tile = document.querySelector<HTMLElement>(
		`[data-lot-tile="plot"][data-lot-index="${String(index)}"]`,
	);
	if (tile === null) throw new Error(`No tile for plot ${String(index)}.`);

	return tile;
}

/**
 * Presses `from`, then moves across the plots at `indexes` in turn: jsdom has no layout, so the
 * plot under the pointer is answered by a stubbed `elementFromPoint`.
 */
function sweep(from: HTMLElement, indexes: readonly number[]) {
	let under: Element | null = null;
	document.elementFromPoint = () => under;
	fireEvent.pointerDown(from, { pointerId: 1, clientX: 0, clientY: 0 });
	for (const [step, index] of indexes.entries()) {
		under = plotTile(index);
		fireEvent.pointerMove(window, {
			pointerId: 1,
			clientX: 20 * (step + 1),
			clientY: 0,
			buttons: 1,
		});
	}
	fireEvent.pointerUp(window, { pointerId: 1 });
}

/** The predicted plots' statuses, in content order. */
function statuses() {
	return harness.store.getState().predicted?.plots.map((plot) => plot.status);
}

function sentActions() {
	return harness.fake.sends.map((send) => send.request.action);
}

describe("the plots", () => {
	it("plants from a bubble, counts down on hover and in the popover, ripens and harvests on a tap", async () => {
		const { user, envelope } = await renderFarm();
		expect(spriteOf("Plot 1: empty")).toMatch(/plot-empty/);

		const strip = await openPlot(user, 1);
		// Bubbles only: picture, price and time, named for what a tap does (#1091).
		expect(within(strip).queryByText(/is empty/)).toBeNull();
		await user.click(within(strip).getByRole("button", { name: "Plant wheat, 2 coins, 2 min" }));

		// A tap plants the plot and closes the strip; the prediction shows at once (MUST-12).
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(sentActions()).toEqual([{ type: "plant", plot: 0, crop: "wheat" }]);
		await act(() =>
			harness.fake.sends[0]?.answer(accept(envelope, harness.fake.sends[0].request.action, start)),
		);

		act(() => {
			vi.advanceTimersByTime(30_000);
		});
		const growing = screen.getByRole("button", { name: "Plot 1: wheat, growing" });
		// The hover pill is there for a pointer to show; the popover says it in words.
		expect(growing.closest(".group")?.textContent).toContain("1 min 30 s");
		await user.click(getLotTile("Plot 1: wheat, growing"));
		const popover = screen.getByRole("dialog", { name: "Plot 1" });
		expect(
			within(popover).getByRole("meter", { name: "Wheat" }).getAttribute("aria-valuetext"),
		).toBe("ready in 1 min 30 s");
		await user.keyboard("{Escape}");

		act(() => {
			vi.advanceTimersByTime(growMs - 30_000);
		});
		expect(spriteOf("Harvest the wheat on plot 1")).toMatch(/wheat-3/);
		const ripe = screen.getByRole("button", { name: "Harvest the wheat on plot 1" });
		expect(ripe.getAttribute("data-motion")).toBe("hop");
		await user.click(getLotTile("Harvest the wheat on plot 1"));

		// No popover: the tap harvests, the crop flies to Storage and "+n" rises at the plot.
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(sentActions()[1]).toEqual({ type: "harvest", plot: 0 });
		const silo = selectStorage(harness.store.getState())?.silo.goods["wheat"] ?? 0;
		expect(silo).toBeGreaterThanOrEqual(2);
		expect(document.querySelector("[data-flight]")).not.toBeNull();
		expect(screen.getByText(`+${String(silo)} wheat`)).toBeTruthy();
		expect(spriteOf("Plot 1: empty")).toMatch(/plot-empty/);
	});

	it("leaves a ripe plot the silo can't hold, shakes it and says Silo full! once", async () => {
		const { user } = await renderFarm((farm) => ({
			...withRipe(0)(farm),
			silo: { wheat: currentContent.silo.capacity },
		}));

		await user.click(getLotTile("Harvest the wheat on plot 1"));

		expect(sentActions()).toEqual([]);
		const plot = screen.getByRole("button", { name: "Harvest the wheat on plot 1" });
		expect(plot.getAttribute("data-motion")).toBe("shake");
		expect(screen.getAllByText("Silo full!")).toHaveLength(1);
		expect(document.querySelector("[aria-live='polite']")?.textContent).toBe(
			"Silo full! The wheat stays on plot 1.",
		);
	});

	it("harvests each ripe plot a swipe passes, and skips the rest", async () => {
		await renderFarm(withRipe(0, 1, 2));

		sweep(plotTile(0), [1, 3, 2]);

		// One action per plot, predicted at once; the sends go one after another.
		expect(statuses()).toEqual(["empty", "empty", "empty", "empty", "empty", "empty"]);
		expect(sentActions()).toEqual([{ type: "harvest", plot: 0 }]);
	});

	it("stops a swipe at the first plot that doesn't fit the silo", async () => {
		// Room for one harvest of two or three wheat, not two.
		await renderFarm((farm) => ({
			...withRipe(0, 1, 2)(farm),
			silo: { wheat: currentContent.silo.capacity - 3 },
		}));

		sweep(plotTile(0), [1, 2]);

		expect(statuses()).toEqual(["empty", "ready", "ready", "empty", "empty", "empty"]);
		expect(screen.getAllByText("Silo full!")).toHaveLength(1);
	});

	it("plants each empty plot a drag from a bubble passes, one seed price each", async () => {
		const { user, envelope } = await renderFarm();
		const strip = await openPlot(user, 1);
		const wheat = within(strip).getByRole("button", { name: "Plant wheat, 2 coins, 2 min" });

		sweep(wheat, [1, 2, 3, 4, 5]);

		// The strip gets out of the way as the drag starts; the plot it opened on is planted first.
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).toBeNull();
		});
		expect(statuses()).toEqual(Array(6).fill("growing"));
		expect(harness.store.getState().predicted?.coins).toBe(envelope.state.coins - 12);
	});

	it("stops a drag that runs out of coins and says why once", async () => {
		const { user } = await renderFarm((farm) => ({ ...farm, coins: 4 }));
		const strip = await openPlot(user, 1);

		sweep(within(strip).getByRole("button", { name: "Plant wheat, 2 coins, 2 min" }), [1, 2, 3]);

		expect(statuses()).toEqual(["growing", "growing", "empty", "empty", "empty", "empty"]);
		// Once above the field; the live region says it too.
		const shown = screen
			.getAllByText("Needs 2 more coins.")
			.filter((element) => !element.hasAttribute("aria-live"));
		expect(shown).toHaveLength(1);
	});

	it("fades a locked crop with its lock, and a tap shows Reach Level 3 to unlock", async () => {
		const { user } = await renderFarm();
		const strip = await openPlot(user, 1);
		const corn = within(strip).getByRole("button", { name: /^Plant corn, 4 coins, .*, locked$/ });
		expect(corn.getAttribute("data-state")).toBe("locked");

		// A tap on touch, where there is no hover to open it.
		await user.pointer({ keys: "[TouchA]", target: corn });

		// The open strip hides the rest of the page from assistive tech, the portalled tooltip too;
		// the bubble's `aria-describedby` still reads it.
		const tooltip = screen.getByRole("tooltip", { hidden: true });
		expect(tooltip.textContent).toBe("Reach Level 3 to unlock");
		expect(corn.getAttribute("aria-describedby")).toBe(tooltip.id);
		expect(sentActions()).toEqual([]);
		// It goes after about 2 s; `setTimeout` is real here (the farm clock fakes only the clock).
		await waitFor(
			() => {
				expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
			},
			{ timeout: 3_000 },
		);
	});

	it("fades a crop the farm can't afford, with one reason line, and never sends it", async () => {
		const { user } = await renderFarm((farm) => ({ ...farm, coins: 1 }));
		const strip = await openPlot(user, 1);

		const wheat = within(strip).getByRole("button", { name: "Plant wheat, 2 coins, 2 min" });
		expect(wheat.getAttribute("data-state")).toBe("short");
		expect(wheat.hasAttribute("disabled")).toBe(true);
		expect(within(strip).getAllByText(/^Needs \d more coins?\.$/)).toHaveLength(1);
		await user.click(wheat);
		expect(sentActions()).toEqual([]);
	});

	it("rolls the plot back when the server refuses a planting, and the HUD shows why", async () => {
		const { user } = await renderFarm();
		const strip = await openPlot(user, 2);
		await user.click(within(strip).getByRole("button", { name: "Plant wheat, 2 coins, 2 min" }));

		await act(() => harness.fake.sends[0]?.answer(failure("refused")));

		expect(screen.getByRole("button", { name: "Plot 2: empty" })).toBeTruthy();
		expect(screen.getByRole("alert").textContent).toBe(
			"The farm had changed, so that action was undone.",
		);
	});

	it("disables the bubbles while a lost connection retries (MUST-12.5)", async () => {
		const { user, envelope } = await renderFarm();
		const strip = await openPlot(user, 1);
		await user.click(within(strip).getByRole("button", { name: "Plant wheat, 2 coins, 2 min" }));
		await act(() => harness.fake.sends[0]?.answer(failure("network", 1)));

		expect(screen.getByRole("status").textContent).toBe("Reconnecting…");
		const other = await openPlot(user, 2);
		const wheat = within(other).getByRole("button", { name: "Plant wheat, 2 coins, 2 min" });
		expect(wheat.hasAttribute("disabled")).toBe(true);

		await waitFor(() => {
			expect(harness.fake.sends).toHaveLength(2);
		});
		const plant = { type: "plant", plot: 0, crop: "wheat" } as const;
		await act(() => harness.fake.sends[1]?.answer(accept(envelope, plant, start)));
		expect(wheat.hasAttribute("disabled")).toBe(false);
	});

	it("keeps keyboard focus on the plot after a plant from a bubble and a harvest (WCAG 2.4.3)", async () => {
		const { user } = await renderFarm(withRipe(1));
		screen.getByRole("button", { name: "Plot 1: empty" }).focus();
		await user.keyboard("{Enter}");
		const strip = screen.getByRole("dialog", { name: "Plot 1" });
		within(strip).getByRole("button", { name: "Plant wheat, 2 coins, 2 min" }).focus();
		await user.keyboard("{Enter}");
		act(() => {
			vi.advanceTimersByTime(100);
		});
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Plot 1: wheat, growing" }),
		);

		screen.getByRole("button", { name: "Harvest the wheat on plot 2" }).focus();
		await user.keyboard("{Enter}");
		expect(document.activeElement).toBe(screen.getByRole("button", { name: "Plot 2: empty" }));
	});

	it("sweeps only with the primary button, and ends once no button is down", async () => {
		await renderFarm(withRipe(0, 1, 2));
		let under: Element | null = plotTile(1);
		document.elementFromPoint = () => under;

		// A right-click's menu takes its pointerup: no sweep starts.
		fireEvent.pointerDown(plotTile(0), { pointerId: 1, button: 2, buttons: 2 });
		fireEvent.pointerMove(window, { pointerId: 1, clientX: 40, clientY: 0, buttons: 0 });
		// A lost pointerup: the first move with no button down ends the sweep.
		fireEvent.pointerDown(plotTile(2), { pointerId: 1, button: 0, buttons: 1 });
		fireEvent.pointerMove(window, { pointerId: 1, clientX: 40, clientY: 0, buttons: 0 });
		under = plotTile(0);
		fireEvent.pointerMove(window, { pointerId: 1, clientX: 80, clientY: 0, buttons: 0 });

		expect(statuses()).toEqual(["ready", "ready", "ready", "empty", "empty", "empty"]);
	});

	it("opens from the keyboard, and Escape returns focus to the lot", async () => {
		const { user } = await renderFarm();
		const lot = screen.getByRole("button", { name: "Plot 1: empty" });
		await user.tab();
		await user.tab();
		expect(document.activeElement).toBe(lot);
		await user.keyboard("{Enter}");

		const strip = screen.getByRole("dialog", { name: "Plot 1" });
		await user.tab();
		expect(strip.contains(document.activeElement)).toBe(true);
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		act(() => {
			vi.advanceTimersByTime(100);
		});
		expect(document.activeElement).toBe(lot);
	});
});

describe("formatTimeLeft", () => {
	it("shows the two largest units, rounding a part second up", () => {
		expect(formatTimeLeft(45_000)).toBe("45 s");
		expect(formatTimeLeft(400)).toBe("1 s");
		expect(formatTimeLeft(120_000)).toBe("2 min");
		expect(formatTimeLeft(90_500)).toBe("1 min 31 s");
		expect(formatTimeLeft(3_900_000)).toBe("1 h 5 min");
		expect(formatTimeLeft(3_605_000)).toBe("1 h");
	});

	it("never shows a negative time", () => {
		expect(formatTimeLeft(0)).toBe("0 s");
		expect(formatTimeLeft(-5_000)).toBe("0 s");
	});
});
