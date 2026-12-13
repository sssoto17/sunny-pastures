import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { currentContent } from "@sunny-pastures/sim";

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

/** Opens Plot `n`'s popover by its lot, whatever its state, and returns the dialog. */
async function openPlot(user: ReturnType<typeof userEvent.setup>, n: number) {
	await user.click(getLotTile(new RegExp(`^Plot ${String(n)}:`)));
	return screen.getByRole("dialog", { name: `Plot ${String(n)}` });
}

function spriteOf(name: string): string | null {
	return screen.getByRole("button", { name }).querySelector("img")?.getAttribute("src") ?? null;
}

describe("PlotPopover", () => {
	it("plants wheat, counts down, ripens on the clock and harvests into the silo", async () => {
		const { user, envelope } = await renderFarm();
		expect(spriteOf("Plot 1: empty")).toMatch(/plot-empty/);

		let dialog = await openPlot(user, 1);
		expect(within(dialog).getByText("Wheat: 2 coins")).toBeTruthy();
		// Corn is listed by name, locked until Level 3 with the sim's reason (#857).
		expect(within(dialog).getByText("Corn: 4 coins")).toBeTruthy();
		expect(
			within(dialog).getByRole("button", { name: "Plant corn" }).hasAttribute("disabled"),
		).toBe(true);
		expect(
			within(dialog).getByText(
				"The crop corn isn't unlocked: it unlocks at Level 3, and you're at Level 1.",
			),
		).toBeTruthy();
		await user.click(within(dialog).getByRole("button", { name: "Plant wheat" }));

		// The prediction shows at once, before the server answers (MUST-12).
		const growing = within(dialog).getByText("Wheat is growing: 2 min left.");
		expect(document.activeElement).toBe(growing);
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
		expect(within(dialog).getByText("Wheat is growing: 1 min 30 s left.")).toBeTruthy();
		await user.keyboard("{Escape}");
		// The crop's stages follow the store's clock, as the time left does (#950, decision 6).
		expect(spriteOf("Plot 1: wheat, growing")).toMatch(/wheat-1/);
		act(() => {
			vi.advanceTimersByTime(growMs / 2 - 30_000);
		});
		expect(spriteOf("Plot 1: wheat, growing")).toMatch(/wheat-2/);

		act(() => {
			vi.advanceTimersByTime(growMs / 2);
		});
		expect(spriteOf("Plot 1: wheat, ready")).toMatch(/wheat-3/);
		dialog = await openPlot(user, 1);
		expect(within(dialog).getByText("Wheat is ready.")).toBeTruthy();
		expect(selectStorage(harness.store.getState())?.silo.goods["wheat"]).toBeUndefined();
		await user.click(within(dialog).getByRole("button", { name: "Harvest wheat" }));

		expect(harness.fake.sends[1]?.request.action).toEqual({ type: "harvest", plot: 0 });
		expect(selectStorage(harness.store.getState())?.silo.goods["wheat"]).toBeGreaterThanOrEqual(2);
		expect(within(dialog).getByText("Plot 1 is empty.")).toBeTruthy();
		await user.keyboard("{Escape}");
		expect(spriteOf("Plot 1: empty")).toMatch(/plot-empty/);
	});

	it("rolls the plot back when the server refuses a planting, and the HUD shows why", async () => {
		const { user } = await renderFarm();
		const dialog = await openPlot(user, 2);
		await user.click(within(dialog).getByRole("button", { name: "Plant wheat" }));

		await act(() => harness.fake.sends[0]?.answer(failure("refused")));

		expect(within(dialog).getByRole("button", { name: "Plant wheat" })).toBeTruthy();
		await user.keyboard("{Escape}");
		expect(screen.getByRole("button", { name: "Plot 2: empty" })).toBeTruthy();
		// The HUD is the one reader of `lastRefusal` (#600): it shows the reason as a toast.
		expect(screen.getByRole("alert").textContent).toBe("The server said refused.");
	});

	it("announces Reconnecting… and disables Plant while a lost connection retries (MUST-12.5)", async () => {
		const { user, envelope } = await renderFarm();
		expect(screen.getByRole("status").textContent).toBe("");
		const dialog = await openPlot(user, 1);
		await user.click(within(dialog).getByRole("button", { name: "Plant wheat" }));
		// The farm clock is fake, but the retry's wait is a real timer: 1 ms here.
		await act(() => harness.fake.sends[0]?.answer(failure("network", 1)));

		expect(screen.getByRole("status").textContent).toBe("Reconnecting…");
		await user.keyboard("{Escape}");
		const other = await openPlot(user, 2);
		expect(
			within(other).getByRole("button", { name: "Plant wheat" }).hasAttribute("disabled"),
		).toBe(true);

		await waitFor(() => {
			expect(harness.fake.sends).toHaveLength(2);
		});
		const plant = { type: "plant", plot: 0, crop: "wheat" } as const;
		await act(() => harness.fake.sends[1]?.answer(accept(envelope, plant, start)));
		expect(screen.getByRole("status").textContent).toBe("");
		expect(
			within(other).getByRole("button", { name: "Plant wheat" }).hasAttribute("disabled"),
		).toBe(false);
		await user.keyboard("{Escape}");
	});

	it("disables a crop the farm can't afford, says why, and never sends it", async () => {
		const poor = newEnvelope(start);
		const { user } = await renderFarm({ ...poor, state: { ...poor.state, coins: 1 } });
		const dialog = await openPlot(user, 1);

		const plant = within(dialog).getByRole("button", { name: "Plant wheat" });
		expect(plant.hasAttribute("disabled")).toBe(true);
		expect(
			within(dialog).getByText("Planting wheat costs 2 coins, and the farm has 1."),
		).toBeTruthy();
		await user.click(plant);
		expect(harness.fake.sends).toHaveLength(0);
	});

	it("opens from the keyboard, keeps its keys from the map, and Escape returns focus to the lot", async () => {
		const { user } = await renderFarm();
		const lot = screen.getByRole("button", { name: "Plot 1: empty" });
		await user.tab();
		await user.tab();
		expect(document.activeElement).toBe(lot);
		await user.keyboard("{Enter}");

		const dialog = screen.getByRole("dialog", { name: "Plot 1" });
		await user.tab();
		expect(dialog.contains(document.activeElement)).toBe(true);
		// Keys pressed in the popover stay there: the map behind it doesn't pan or zoom.
		const map = screen.getByRole("group", { name: "Farm map", hidden: true });
		const { transform } = (map.firstElementChild as HTMLElement).style;
		act(() => {
			within(dialog).getByText("Plot 1 is empty.").focus();
		});
		await user.keyboard("{ArrowLeft}+0");
		expect((map.firstElementChild as HTMLElement).style.transform).toBe(transform);
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		flushFrames();
		expect(document.activeElement).toBe(lot);
	});

	it("keeps every Plant secondary, since a list of crops has no one next action (the One Red Rule)", async () => {
		const { user } = await renderFarm();
		const dialog = await openPlot(user, 1);

		const plants = within(dialog).getAllByRole("button", { name: /^Plant / });
		expect(plants.map((plant) => plant.getAttribute("data-variant"))).toEqual(
			plants.map(() => "secondary"),
		);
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
