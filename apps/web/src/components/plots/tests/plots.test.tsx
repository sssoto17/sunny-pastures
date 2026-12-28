import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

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

/** The wheat bubble at Level 1, where wheat is quick (#1439). */
const quickWheat = "Plant wheat, 2 coins, 12 s";

const harness = useFarmHarness(start);

function flushFrames() {
	act(() => {
		vi.advanceTimersByTime(100);
	});
}

/** Renders the game and answers its load with `envelope`, so the map is on screen. */
async function renderFarm(envelope = newEnvelope(start)) {
	const user = userEvent.setup();
	renderWithStore(<Game />, harness.store);
	await act(() => harness.fake.loads[0]?.answer({ ok: true, farm: envelope }));
	return { user, envelope };
}

/**
 * Opens Plot `n`'s popover by its lot, whatever its state, and returns the dialog: an empty plot's
 * strip is "Plant on plot n" (#1139), a growing plot's popover "Wheat on plot n" (#1290).
 */
async function openPlot(user: ReturnType<typeof userEvent.setup>, n: number) {
	await user.click(getLotTile(new RegExp(`^Plot ${String(n)}:`)));
	return screen.getByRole("dialog", { name: new RegExp(` on plot ${String(n)}$`) });
}

/** The time left over the plot under the pointer; null while there is none. */
function queryTimePill(): HTMLElement | null {
	return document.querySelector<HTMLElement>("[data-time-pill]");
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

/** What the field's polite live region says now. */
function readLiveRegion(): string | null | undefined {
	return document.querySelector("[aria-live='polite']:not([data-hint-status])")?.textContent;
}

/**
 * What rises over plot `index` (from 0): its words and each picture's sprite name, or null when
 * nothing rises or the rise isn't hidden from assistive tech, which hears the live region instead.
 */
function readPlotRise(index: number): { words: string; pictures: readonly string[] } | null {
	const rising = document.querySelector(`[data-plot="${String(index)}"] [data-tone="plain"]`);
	if (rising?.getAttribute("aria-hidden") !== "true") return null;

	const pictures = [...rising.querySelectorAll("img")];
	return {
		words: rising.textContent,
		pictures: pictures.map((picture) => /([\w-]+)\.svg$/.exec(picture.src)?.[1] ?? ""),
	};
}

function spriteOf(name: string): string | null {
	return screen.getByRole("button", { name }).querySelector("img")?.getAttribute("src") ?? null;
}

/** A new farm, changed by `change`, to load. */
function farmWith(change: (farm: FarmState) => FarmState) {
	const envelope = newEnvelope(start);
	return { ...envelope, state: change(envelope.state) };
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
 * plot under the pointer is answered by a stubbed `elementFromPoint`. A mouse's moves go to what
 * is under it; a touch's stay with the element it pressed (implicit pointer capture), even once
 * that element has left the page, as a bubble does when its strip closes (#1134).
 */
function sweep(from: HTMLElement, indexes: readonly number[], pointerType = "mouse") {
	const drag = press(from, pointerType);
	for (const [step, index] of indexes.entries()) drag.move(20 * (step + 1), index);
	drag.end();
}

/**
 * Presses `from` and returns the press's moves and its end, as `sweep` sends them, for a check in
 * the middle of a drag: `move` puts the pointer `x` px right and 10 px down, over plot `index`.
 */
function press(from: HTMLElement, pointerType = "mouse") {
	let under: Element | null = null;
	document.elementFromPoint = () => under;
	const target = pointerType === "touch" ? from : window;
	fireEvent.pointerDown(from, { pointerId: 1, pointerType, clientX: 0, clientY: 0 });
	return {
		move: (x: number, index: number) => {
			under = plotTile(index);
			fireEvent.pointerMove(target, {
				pointerId: 1,
				pointerType,
				clientX: x,
				clientY: 10,
				buttons: 1,
			});
		},
		end: (type: "pointerUp" | "pointerCancel" = "pointerUp") => {
			fireEvent[type](target, { pointerId: 1, pointerType });
		},
	};
}

/** What a drag carries under the pointer now, if anything (#1158). */
function readCarried(): HTMLElement | null {
	return document.querySelector<HTMLElement>("[data-carried]");
}

function isCursorHidden(): boolean {
	return document.documentElement.hasAttribute("data-carrying");
}

/** Moves a mouse with no button down to `x`, over `target`. */
function hover(target: Element, x = 5, pointerType = "mouse") {
	fireEvent.pointerMove(target, { pointerId: 1, pointerType, clientX: x, clientY: 10, buttons: 0 });
}

/** The harvest cursor now (#1174): whether it pulses, or null while the cursor is the usual one. */
function readTool(): "pulsing" | "still" | null {
	const tool = document.querySelector("[data-carried='pitchfork'] [data-pulsing]");
	expect(isCursorHidden()).toBe(tool !== null);
	if (tool === null) return null;

	return tool.getAttribute("data-pulsing") === "true" ? "pulsing" : "still";
}

/** Renders a new farm and opens Plot 1's strip, for its wheat bubble. */
async function openWheatBubble() {
	const { user, envelope } = await renderFarm();
	const strip = await openPlot(user, 1);
	return {
		envelope,
		wheat: within(strip).getByRole("button", { name: quickWheat }),
	};
}

/** The predicted plots' statuses, in content order. */
function statuses() {
	return harness.store.getState().predicted?.plots.map((plot) => plot.status);
}

function sentActions() {
	return harness.fake.sends.map((send) => send.request.action);
}

describe("PlotField", () => {
	it("plants wheat, counts down, ripens on the clock and harvests into the silo", async () => {
		const { user, envelope } = await renderFarm(farmWith((farm) => ({ ...farm, xp: 10 })));
		expect(spriteOf("Plot 1: empty")).toMatch(/plot-empty/);

		const strip = await openPlot(user, 1);
		// Bubbles only: picture, price and time, named for what a tap does (#1091), with no header,
		// no "Plot 1" and no ×, but still named for a screen reader (#1139).
		expect(within(strip).queryByText(/is empty/)).toBeNull();
		expect(strip.getAttribute("aria-label")).toBe("Plant on plot 1");
		expect(within(strip).queryByRole("heading")).toBeNull();
		expect(within(strip).queryByText(/Plot 1/i)).toBeNull();
		expect(within(strip).queryByRole("button", { name: /^Close/ })).toBeNull();
		await user.click(within(strip).getByRole("button", { name: "Plant wheat, 2 coins, 2 min" }));

		// A tap plants the plot and closes the strip; the prediction shows at once (MUST-12).
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(harness.fake.sends[0]?.request.action).toEqual({
			type: "plant",
			plot: 0,
			crop: "wheat",
		});
		await act(() =>
			harness.fake.sends[0]?.answer(accept(envelope, harness.fake.sends[0].request.action, start)),
		);

		act(() => {
			vi.advanceTimersByTime(30_000);
		});
		const growing = await openPlot(user, 1);
		// Only its status: no header, no "Plot 1" and no ×, but named for a screen reader (#1290).
		expect(growing.getAttribute("aria-label")).toBe("Wheat on plot 1");
		expect(within(growing).queryByRole("heading")).toBeNull();
		expect(within(growing).queryByText(/Plot 1/i)).toBeNull();
		expect(within(growing).queryByRole("button", { name: /^Close/ })).toBeNull();
		const meter = within(growing).getByRole("meter", { name: "Wheat" });
		expect(meter.getAttribute("aria-valuetext")).toBe("ready in 1 min 30 s");
		// It closes on a click outside it, as with Escape, having no × (#1290).
		await user.click(document.body);
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).toBeNull();
		});
		await openPlot(user, 1);
		await user.keyboard("{Escape}");
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).toBeNull();
		});
		// A pointer on the plot shows the time pill; the popover says it in words (#1091).
		expect(queryTimePill()?.textContent).toBe("1 min 30 s");
		// It draws in the map's layer over every lot and prop, on its plot (#1555).
		const box = queryTimePill()?.parentElement;
		const lot = getLotTile("Plot 1: wheat, growing").closest<HTMLElement>("div[style]");
		expect(box?.parentElement?.hasAttribute("data-lot-labels")).toBe(true);
		expect([box?.style.left, box?.style.top, box?.style.width]).toEqual([
			lot?.style.left,
			lot?.style.top,
			lot?.style.width,
		]);
		await user.hover(document.body);
		expect(queryTimePill()).toBeNull();
		// The crop's stages follow the store's clock, as the time left does (#950, decision 6).
		expect(spriteOf("Plot 1: wheat, growing")).toMatch(/wheat-1/);
		act(() => {
			vi.advanceTimersByTime(growMs / 2 - 30_000);
		});
		expect(spriteOf("Plot 1: wheat, growing")).toMatch(/wheat-2/);

		act(() => {
			vi.advanceTimersByTime(growMs / 2);
		});
		expect(spriteOf("Harvest the wheat on plot 1")).toMatch(/wheat-3/);
		const ripe = screen.getByRole("button", { name: "Harvest the wheat on plot 1" });
		expect(ripe.getAttribute("data-motion")).toBe("hop");
		expect(selectStorage(harness.store.getState())?.silo.goods["wheat"]).toBeUndefined();
		await user.click(getLotTile("Harvest the wheat on plot 1"));

		// No popover: the tap harvests, the crop flies to Storage, "+n" rises at the plot and the
		// live region says it (#1091).
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(harness.fake.sends[1]?.request.action).toEqual({ type: "harvest", plot: 0 });
		const silo = selectStorage(harness.store.getState())?.silo.goods["wheat"] ?? 0;
		expect(silo).toBeGreaterThanOrEqual(2);
		expect(document.querySelector("[data-flight]")).not.toBeNull();
		// The crop's picture and "+n", as collected goods rise, with no crop name (#1140).
		expect(readPlotRise(0)).toEqual({ words: `+${String(silo)}`, pictures: ["wheat"] });
		expect(readLiveRegion()).toBe(`Harvested ${String(silo)} wheat.`);
		expect(spriteOf("Plot 1: empty")).toMatch(/plot-empty/);
	});

	it("rolls the plot back when the server refuses a planting, and the HUD shows why", async () => {
		const { user } = await renderFarm();
		const strip = await openPlot(user, 2);
		await user.click(within(strip).getByRole("button", { name: quickWheat }));

		await act(() => harness.fake.sends[0]?.answer(failure("refused")));

		expect(screen.getByRole("button", { name: "Plot 2: empty" })).toBeTruthy();
		// The HUD is the one reader of `lastRefusal` (#600): it shows the reason as a toast. The
		// prediction still plants, so the farms differ (#1052).
		expect(screen.getByRole("alert").textContent).toBe(
			"The farm had changed, so that action was undone.",
		);
	});

	it("announces Reconnecting… and disables the bubbles while a lost connection retries (MUST-12.5)", async () => {
		const { user, envelope } = await renderFarm();
		expect(screen.getByRole("status").textContent).toBe("");
		const strip = await openPlot(user, 1);
		await user.click(within(strip).getByRole("button", { name: quickWheat }));
		// The farm clock is fake, but the retry's wait is a real timer: 1 ms here.
		await act(() => harness.fake.sends[0]?.answer(failure("network", 1)));

		expect(screen.getByRole("status").textContent).toBe("Reconnecting…");
		const other = await openPlot(user, 2);
		const wheat = within(other).getByRole("button", { name: quickWheat });
		expect(wheat.hasAttribute("disabled")).toBe(true);

		await waitFor(() => {
			expect(harness.fake.sends).toHaveLength(2);
		});
		const plant = { type: "plant", plot: 0, crop: "wheat" } as const;
		await act(() => harness.fake.sends[1]?.answer(accept(envelope, plant, start)));
		expect(screen.getByRole("status").textContent).toBe("");
		expect(wheat.hasAttribute("disabled")).toBe(false);
	});

	it("fades a locked crop with its lock, and a tap shows Reach Level 4 to unlock", async () => {
		const { user } = await renderFarm();
		const strip = await openPlot(user, 1);
		const corn = within(strip).getByRole("button", { name: /^Plant corn, 4 coins, .*, locked$/ });
		expect(corn.getAttribute("data-state")).toBe("locked");

		// A tap on touch, where there is no hover to open it.
		await user.pointer({ keys: "[TouchA]", target: corn });

		// The open strip hides the rest of the page from assistive tech, the portalled tooltip too;
		// the bubble's `aria-describedby` still reads it.
		const tooltip = screen.getByRole("tooltip", { hidden: true });
		expect(tooltip.textContent).toBe("Reach Level 4 to unlock");
		expect(corn.getAttribute("aria-describedby")).toBe(tooltip.id);
		expect(harness.fake.sends).toHaveLength(0);
		// It goes after about 2 s; `setTimeout` is real here (the farm clock fakes only the clock).
		await waitFor(
			() => {
				expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
			},
			{ timeout: 3_000 },
		);
	});

	it("shows the locked crop's tooltip on hover and on keyboard focus, and hides it when focus moves on", async () => {
		const { user } = await renderFarm();
		const strip = await openPlot(user, 1);
		const corn = within(strip).getByRole("button", { name: /^Plant corn, 4 coins, .*, locked$/ });
		const findTooltip = () => screen.findByRole("tooltip", { hidden: true }, { timeout: 2_000 });

		await user.hover(corn);
		expect((await findTooltip()).textContent).toBe("Reach Level 4 to unlock");
		await user.unhover(corn);
		await waitFor(() => {
			expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
		});

		while (document.activeElement !== corn) await user.tab();
		expect((await findTooltip()).textContent).toBe("Reach Level 4 to unlock");
		await user.tab();
		// The next tab stop is strawberries, locked too: corn's tooltip gives way to its own.
		await waitFor(() => {
			expect(
				screen.getAllByRole("tooltip", { hidden: true }).map((tip) => tip.textContent),
			).toEqual(["Reach Level 11 to unlock"]);
		});
	});

	it("fades a crop the farm can't afford, with one reason line, and never sends it", async () => {
		const poor = newEnvelope(start);
		const { user } = await renderFarm({ ...poor, state: { ...poor.state, coins: 1 } });
		const strip = await openPlot(user, 1);

		const wheat = within(strip).getByRole("button", { name: quickWheat });
		expect(wheat.getAttribute("data-state")).toBe("short");
		expect(wheat.hasAttribute("disabled")).toBe(true);
		expect(within(strip).getAllByText(/^Needs \d more coins?\.$/)).toHaveLength(1);
		await user.click(wheat);
		expect(harness.fake.sends).toHaveLength(0);
	});

	it("leaves a ripe plot the silo can't hold, shakes it and says Silo full! once", async () => {
		const full = newEnvelope(start);
		const { user } = await renderFarm({
			...full,
			state: { ...withRipe(0)(full.state), silo: { wheat: currentContent.silo.capacity } },
		});

		await user.click(getLotTile("Harvest the wheat on plot 1"));

		expect(harness.fake.sends).toHaveLength(0);
		const plot = screen.getByRole("button", { name: "Harvest the wheat on plot 1" });
		expect(plot.getAttribute("data-motion")).toBe("shake");
		expect(screen.getAllByText("Silo full!")).toHaveLength(1);
		expect(readLiveRegion()).toBe("Silo full! The wheat stays on plot 1.");
	});

	it("harvests each ripe plot a swipe passes, and skips the rest", async () => {
		await renderFarm(farmWith(withRipe(0, 1, 2)));

		sweep(plotTile(0), [1, 3, 2]);

		// One action per plot, predicted at once; the sends go one after another.
		expect(statuses()).toEqual(["empty", "empty", "empty", "empty", "empty", "empty"]);
		expect(sentActions()).toEqual([{ type: "harvest", plot: 0 }]);
		// The last plot passed rises as its picture and "+n" (#1140).
		const rise = readPlotRise(2);
		expect(rise?.words).toMatch(/^\+\d+$/);
		expect(rise?.pictures).toEqual(["wheat"]);
	});

	it("stops a swipe at the first plot that doesn't fit the silo", async () => {
		// Room for one harvest of two or three wheat, not two.
		await renderFarm(
			farmWith((farm) => ({
				...withRipe(0, 1, 2)(farm),
				silo: { wheat: currentContent.silo.capacity - 3 },
			})),
		);

		sweep(plotTile(0), [1, 2]);

		expect(statuses()).toEqual(["empty", "ready", "ready", "empty", "empty", "empty"]);
		expect(screen.getAllByText("Silo full!")).toHaveLength(1);
	});

	// A touch's moves stay with the bubble it pressed, which leaves the page as the strip closes.
	it.each(["mouse", "touch"])(
		"plants each empty plot a drag from a bubble passes, one seed price each, by %s",
		async (pointerType) => {
			const { envelope, wheat } = await openWheatBubble();

			sweep(wheat, [1, 2, 3, 4, 5], pointerType);

			// The strip gets out of the way as the drag starts; the plot it opened on is planted first.
			await waitFor(() => {
				expect(screen.queryByRole("dialog")).toBeNull();
			});
			expect(wheat.isConnected).toBe(false);
			expect(statuses()).toEqual(Array(6).fill("growing"));
			expect(harness.store.getState().predicted?.coins).toBe(envelope.state.coins - 12);
		},
	);

	it("keeps a drag from a bubble from becoming the browser's own drag of its picture", async () => {
		const { wheat } = await openWheatBubble();
		const picture = wheat.querySelector("img");
		if (picture === null) throw new Error("The wheat bubble has no picture.");

		fireEvent.pointerDown(picture, { pointerId: 1, clientX: 0, clientY: 0 });

		// A native drag would cancel the pointer and end the sweep before it plants (#1134).
		expect(fireEvent.dragStart(picture)).toBe(false);
		fireEvent.pointerUp(window, { pointerId: 1 });
	});

	it("stops a drag that runs out of coins and says why once", async () => {
		const { user } = await renderFarm(farmWith((farm) => ({ ...farm, coins: 4 })));
		const strip = await openPlot(user, 1);

		sweep(within(strip).getByRole("button", { name: quickWheat }), [1, 2, 3]);

		expect(statuses()).toEqual(["growing", "growing", "empty", "empty", "empty", "empty"]);
		// Once above the field; the live region says it too.
		const shown = screen
			.getAllByText("Needs 2 more coins.")
			.filter((element) => !element.hasAttribute("aria-live"));
		expect(shown).toHaveLength(1);
	});

	it("carries the crop's picture centred on a mouse in place of the cursor, from the drag's start to its end", async () => {
		const { wheat } = await openWheatBubble();
		const drag = press(wheat);

		// A press is still a tap until it moves past the threshold.
		expect(readCarried()).toBeNull();
		drag.move(20, 1);
		const carried = readCarried();
		expect(carried?.getAttribute("data-carried")).toBe("wheat");
		expect(carried?.getAttribute("aria-hidden")).toBe("true");
		expect(carried?.className).toContain("pointer-events-none");
		expect(carried?.parentElement).toBe(document.body);
		expect(carried?.querySelector("img")?.className).toContain("size-10");
		expect(carried?.style.transform).toBe("translate(20px, 10px) translate(-50%, -50%)");
		expect(isCursorHidden()).toBe(true);
		drag.move(40, 2);
		expect(readCarried()?.style.transform).toBe("translate(40px, 10px) translate(-50%, -50%)");

		drag.end();
		expect(readCarried()).toBeNull();
		expect(isCursorHidden()).toBe(false);
	});

	it.each(["pointerCancel", "a lost pointerup"] as const)(
		"drops the picture and gives the cursor back after %s",
		async (ending) => {
			const { wheat } = await openWheatBubble();
			const drag = press(wheat);
			drag.move(20, 1);
			expect(isCursorHidden()).toBe(true);

			if (ending === "pointerCancel") drag.end("pointerCancel");
			else fireEvent.pointerMove(window, { pointerId: 1, clientX: 60, clientY: 0, buttons: 0 });

			expect(readCarried()).toBeNull();
			expect(isCursorHidden()).toBe(false);
		},
	);

	it("carries the picture above a finger, with the cursor left alone", async () => {
		const { wheat } = await openWheatBubble();
		const drag = press(wheat, "touch");

		drag.move(20, 1);
		expect(readCarried()?.style.transform).toBe(
			"translate(20px, 10px) translate(-50%, calc(-100% - 24px))",
		);
		expect(isCursorHidden()).toBe(false);
		drag.end();
		expect(readCarried()).toBeNull();
	});

	it("carries no crop on a tap on a bubble or on a swipe to harvest", async () => {
		const { user } = await renderFarm(farmWith(withRipe(2, 3)));
		const strip = await openPlot(user, 1);

		await user.click(within(strip).getByRole("button", { name: quickWheat }));
		expect(statuses()?.[0]).toBe("growing");
		const swipe = press(plotTile(2));
		swipe.move(20, 3);

		expect(statuses()?.slice(2, 4)).toEqual(["empty", "empty"]);
		expect(readCarried()).toBeNull();
		expect(isCursorHidden()).toBe(false);
		swipe.end();
	});

	it("fades and shakes the carried picture once a drag runs out of coins", async () => {
		const { user } = await renderFarm(farmWith((farm) => ({ ...farm, coins: 4 })));
		const strip = await openPlot(user, 1);
		const drag = press(within(strip).getByRole("button", { name: quickWheat }));

		drag.move(20, 1);
		expect(readCarried()?.querySelector("[data-refused]")?.getAttribute("data-refused")).toBe(
			"false",
		);
		drag.move(40, 2);

		expect(statuses()).toEqual(["growing", "growing", "empty", "empty", "empty", "empty"]);
		// Still following, so the player sees what stopped.
		expect(readCarried()?.querySelector("[data-refused]")?.getAttribute("data-refused")).toBe(
			"true",
		);
		drag.end();
		expect(readCarried()).toBeNull();
	});

	it("sweeps only with the primary button, and ends once no button is down", async () => {
		await renderFarm(farmWith(withRipe(0, 1, 2)));
		let under: Element | null = plotTile(1);
		document.elementFromPoint = () => under;

		// A right-click's menu takes its pointerup: no sweep starts.
		fireEvent.pointerDown(plotTile(0), { pointerId: 1, button: 2, buttons: 2 });
		fireEvent.pointerMove(window, { pointerId: 1, clientX: 40, clientY: 0, buttons: 2 });
		// A lost pointerup: the first move with no button down ends the sweep.
		fireEvent.pointerDown(plotTile(2), { pointerId: 1, button: 0, buttons: 1 });
		fireEvent.pointerMove(window, { pointerId: 1, clientX: 40, clientY: 0, buttons: 0 });
		under = plotTile(0);
		fireEvent.pointerMove(window, { pointerId: 1, clientX: 80, clientY: 0, buttons: 0 });

		expect(statuses()).toEqual(["ready", "ready", "ready", "empty", "empty", "empty"]);
	});

	it("keeps keyboard focus on the plot after a plant from a bubble and a harvest (WCAG 2.4.3)", async () => {
		const ripe = newEnvelope(start);
		const { user } = await renderFarm({ ...ripe, state: withRipe(1)(ripe.state) });
		screen.getByRole("button", { name: "Plot 1: empty" }).focus();
		await user.keyboard("{Enter}");
		const strip = screen.getByRole("dialog", { name: "Plant on plot 1" });
		within(strip).getByRole("button", { name: quickWheat }).focus();
		await user.keyboard("{Enter}");
		flushFrames();
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Plot 1: wheat, growing" }),
		);

		screen.getByRole("button", { name: "Harvest the wheat on plot 2" }).focus();
		await user.keyboard("{Enter}");

		expect(document.activeElement).toBe(screen.getByRole("button", { name: "Plot 2: empty" }));
	});

	it("opens from the keyboard, keeps its keys from the map, and Escape returns focus to the lot", async () => {
		const { user } = await renderFarm();
		const lot = screen.getByRole("button", { name: "Plot 1: empty" });
		await user.tab();
		await user.tab();
		expect(document.activeElement).toBe(lot);
		await user.keyboard("{Enter}");

		const dialog = screen.getByRole("dialog", { name: "Plant on plot 1" });
		await user.tab();
		expect(dialog.contains(document.activeElement)).toBe(true);
		// Keys pressed in the popover stay there: the map behind it doesn't pan or zoom.
		const map = screen.getByRole("group", { name: "Farm map", hidden: true });
		const { transform } = (map.firstElementChild as HTMLElement).style;
		await user.keyboard("{ArrowLeft}+0");
		expect((map.firstElementChild as HTMLElement).style.transform).toBe(transform);
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		flushFrames();
		expect(document.activeElement).toBe(lot);
	});

	it("closes the strip, which has no ×, on a click outside it, and focus returns to the lot (#1139)", async () => {
		const { user } = await renderFarm();
		const lot = screen.getByRole("button", { name: "Plot 1: empty" });
		lot.focus();
		await user.keyboard("{Enter}");
		expect(screen.getByRole("dialog", { name: "Plant on plot 1" })).toBeTruthy();

		await user.click(document.body);
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).toBeNull();
		});
		flushFrames();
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

describe("the harvest cursor (#1174)", () => {
	it("pulses over a ripe plot in place of a mouse's cursor, follows it, and leaves the other plots alone", async () => {
		await renderFarm(farmWith(withRipe(1, 2)));

		hover(plotTile(0));
		expect(readTool()).toBeNull();
		hover(plotTile(1));
		expect(readTool()).toBe("pulsing");
		hover(plotTile(2), 40);
		expect(readTool()).toBe("pulsing");
		expect(readCarried()?.style.transform).toBe("translate(40px, 10px) translate(-50%, -50%)");
		expect(sentActions()).toEqual([]);
		hover(document.body);
		expect(readTool()).toBeNull();
	});

	it("is three quarters of the plot's width on the screen, also after the map zooms under it", async () => {
		await renderFarm(farmWith(withRipe(1)));
		const tile = plotTile(1);
		const widths = [128, 192];
		for (const width of widths) {
			tile.getBoundingClientRect = () => new DOMRect(0, 0, width, 74);
			hover(tile, width);
			expect(readCarried()?.querySelector("img")?.style.width).toBe(`${String(width * 0.75)}px`);
		}
	});

	it("holds still from the press, follows the drag past plots that aren't ripe, and goes on release", async () => {
		await renderFarm(farmWith(withRipe(1, 2)));
		hover(plotTile(1));

		const drag = press(plotTile(1));
		expect(readTool()).toBe("still");
		drag.move(20, 2);
		drag.move(60, 3);
		expect(readTool()).toBe("still");
		expect(readCarried()?.style.transform).toBe("translate(60px, 10px) translate(-50%, -50%)");
		expect(sentActions()).toHaveLength(1);
		expect(statuses()?.slice(1, 3)).toEqual(["empty", "empty"]);
		drag.end();
		expect(readTool()).toBeNull();
	});

	it.each(["pointerUp", "pointerCancel", "a lost pointerup"] as const)(
		"gives the cursor back after %s, until the pointer leaves the ripe plot it is still on",
		async (ending) => {
			await renderFarm(farmWith(withRipe(1)));
			hover(plotTile(1));
			const held = press(plotTile(1));
			expect(readTool()).toBe("still");

			if (ending === "a lost pointerup") hover(plotTile(1));
			else held.end(ending);
			expect(readTool()).toBeNull();
			hover(plotTile(1), 8);
			expect(readTool()).toBeNull();

			hover(plotTile(0));
			hover(plotTile(1));
			expect(readTool()).toBe("pulsing");
		},
	);

	it("shows once a crop that a drag just planted ripens under the pointer", async () => {
		const { wheat } = await openWheatBubble();
		const drag = press(wheat);
		drag.move(20, 1);
		drag.end();
		hover(plotTile(1));
		expect(readTool()).toBeNull();

		act(() => {
			vi.advanceTimersByTime(growMs + 1000);
		});
		hover(plotTile(1), 6);
		expect(readTool()).toBe("pulsing");
	});

	it("stays away while the game reconnects, since nothing can be harvested then (MUST-12.5)", async () => {
		await renderFarm(farmWith(withRipe(1, 2)));
		hover(plotTile(1));
		const tap = press(plotTile(1));
		tap.move(20, 1);
		tap.end();
		await act(() => harness.fake.sends[0]?.answer(failure("network", 1)));
		expect(harness.store.getState().isReconnecting).toBe(true);

		hover(plotTile(2));
		expect(readTool()).toBeNull();
	});

	it("goes when a hovering mouse leaves the page", async () => {
		await renderFarm(farmWith(withRipe(1)));
		hover(plotTile(1));
		expect(readTool()).toBe("pulsing");

		act(() => {
			document.documentElement.dispatchEvent(new Event("pointerleave"));
		});
		expect(readTool()).toBeNull();
	});

	it("never shows for a finger, whose swipe harvests as before", async () => {
		await renderFarm(farmWith(withRipe(1, 2)));
		hover(plotTile(1), 5, "touch");
		expect(readTool()).toBeNull();

		const swipe = press(plotTile(1), "touch");
		swipe.move(20, 2);
		expect(readTool()).toBeNull();
		swipe.end();
		expect(statuses()?.slice(1, 3)).toEqual(["empty", "empty"]);
	});
});
