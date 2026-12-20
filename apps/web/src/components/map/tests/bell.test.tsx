import { act, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FarmState, OrderSlot } from "@sunny-pastures/sim";

import { useFarmHarness } from "@/client/store/tests/clock";

import { renderLoadedFarm } from "../../Game/tests/loaded";

const start = 1_000_000;

const harness = useFarmHarness(start);

function order(good: string, amount: number): OrderSlot {
	return { status: "open", order: { goods: [{ good, amount }], coins: 20, xp: 5 } };
}

/** A farm whose silo holds 3 wheat: `ready` of its slots ask for 2, the rest for 9. */
function withReady(ready: number): Partial<FarmState> {
	return {
		silo: { wheat: 3 },
		board: [0, 1, 2].map((index) => order("wheat", index < ready ? 2 : 9)),
	};
}

const bellName = /^Orders: \d+ orders? ready to deliver$/;

/** Waits past the token's 220 ms pop, on a real timer, as the map's does. */
async function waitPastPop() {
	await act(() => new Promise((resolve) => setTimeout(resolve, 260)));
}

describe("the order stall's bell (#1275)", () => {
	it("rings on the stall, named for the orders ready, while one can be delivered", async () => {
		await renderLoadedFarm(harness, start, withReady(1));

		const bell = screen.getByRole("button", { name: "Orders: 1 order ready to deliver" });
		expect(bell.getAttribute("data-motion")).toBe("ring");
	});

	it("carries no count, however many are ready: its name says how many", async () => {
		await renderLoadedFarm(harness, start, withReady(3));

		const bell = screen.getByRole("button", { name: "Orders: 3 orders ready to deliver" });
		expect(bell.textContent).toBe("");
	});

	it("shows nothing while no order can be delivered", async () => {
		await renderLoadedFarm(harness, start, withReady(0));

		expect(screen.queryByRole("button", { name: bellName })).toBeNull();
	});

	it("opens the order board on a tap, as the stall does", async () => {
		const user = await renderLoadedFarm(harness, start, withReady(2));

		await user.click(screen.getByRole("button", { name: bellName }));

		expect(screen.getByRole("dialog", { name: "Orders" })).toBeTruthy();
	});

	it("opens the order board on Enter", async () => {
		const user = await renderLoadedFarm(harness, start, withReady(2));

		screen.getByRole("button", { name: bellName }).focus();
		await user.keyboard("{Enter}");

		expect(screen.getByRole("dialog", { name: "Orders" })).toBeTruthy();
	});

	it("pops away once the last ready order is delivered", async () => {
		await renderLoadedFarm(harness, start, withReady(1));
		const bell = screen.getByRole("button", { name: bellName });

		act(() => {
			harness.store.getState().act({ type: "deliver", slot: 0 });
		});
		expect(bell.getAttribute("data-motion")).toBe("pop");
		await waitPastPop();
		expect(screen.queryByRole("button", { name: bellName })).toBeNull();
	});

	it("hands focus to the stall when the board closes after the last ready order went", async () => {
		const user = await renderLoadedFarm(harness, start, withReady(1));
		screen.getByRole("button", { name: bellName }).focus();
		await user.keyboard("{Enter}");

		act(() => {
			harness.store.getState().act({ type: "deliver", slot: 0 });
		});
		await waitPastPop();
		await user.keyboard("{Escape}");
		await waitPastPop();
		// React Aria hands focus back on an animation frame, which the harness fakes.
		act(() => {
			vi.advanceTimersByTime(100);
		});

		expect(screen.queryByRole("dialog", { name: "Orders" })).toBeNull();
		expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Order stall/ }));
	});

	it("hands focus to the stall when the focused bell pops away", async () => {
		await renderLoadedFarm(harness, start, withReady(1));
		screen.getByRole("button", { name: bellName }).focus();

		act(() => {
			harness.store.getState().act({ type: "deliver", slot: 0 });
		});
		await waitPastPop();

		expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Order stall/ }));
	});
});
