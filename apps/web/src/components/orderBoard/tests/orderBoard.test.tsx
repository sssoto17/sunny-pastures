import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { currentRulesVersion, type FarmState } from "@sunny-pastures/sim";

import type { Api } from "@/client/api";
import { clientSim as sim } from "@/client/sim";
import { createFarmStore, selectCoins, type FarmStore } from "@/client/store";
import { renderWithStore } from "@/client/store/tests/held";

import { OrderBoard } from "../index";

const start = 1_000_000;

// The seed "farm-test" draws three wheat orders: 3, 4 and 6 wheat. With 4 wheat in the silo, the
// first two can be delivered and the third is short by 2.
const seeded: FarmState = sim.advance({ ...sim.newFarm("farm-test"), silo: { wheat: 4 } }, start);

/** A fake game API that answers every action as the server would, with the same sim. */
function createFakeServer(state: FarmState): Api {
	let farm = { seq: 0, at: start, state, rulesVersion: currentRulesVersion };
	return {
		loadFarm: () => Promise.resolve({ ok: true, farm, name: "Clover" }),
		setName: () => Promise.reject(new Error("The order board names no one.")),
		sendAction: ({ action }) => {
			const at = Math.max(Date.now(), farm.at);
			const result = sim.apply(farm.state, action, at);
			if (!result.ok) {
				return Promise.resolve({
					ok: false,
					error: "refused",
					message: result.reason,
					retryAfterMs: null,
				});
			}

			farm = { seq: farm.seq + 1, at, state: result.state, rulesVersion: currentRulesVersion };
			return Promise.resolve({
				ok: true,
				answer: { seq: farm.seq, hash: "fake-hash", rebased: false, retries: 0 },
				farm,
			});
		},
	};
}

let store: ReturnType<typeof createFarmStore>;
const state = (): FarmStore => store.getState();

beforeEach(() => {
	// Only the farm's clock is fake: the store's tick and `Date.now`. React Aria and user-event keep
	// their real timeouts and animation frames.
	vi.useFakeTimers({ now: start, toFake: ["Date", "setInterval", "clearInterval"] });
});

afterEach(() => {
	store.getState().stop();
	vi.useRealTimers();
});

async function setup(farm = seeded) {
	store = createFarmStore({ api: createFakeServer(farm) });
	await act(() => state().load());
	renderWithStore(<OrderBoard />, store);
	return userEvent.setup();
}

async function openBoard(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: /^Orders/ }));
	return screen.getByRole("dialog", { name: "Orders" });
}

/** The panel with the picked slot's detail, named by its heading. */
function getPanel(board: HTMLElement, number: number): HTMLElement {
	return within(board).getByRole("region", { name: `Order ${String(number)}` });
}

/** A slot's tile on the grid, named for its slot and what it holds. */
function getTile(board: HTMLElement, number: number): HTMLElement {
	return within(board).getByRole("button", { name: new RegExp(`^Order ${String(number)}:`) });
}

/** Opens the board and asks to discard the short third order from the panel or from its tile. */
async function askToDiscardThird(from: "panel" | "tile") {
	const user = await setup();
	const board = await openBoard(user);
	if (from === "tile") {
		await user.click(within(board).getByRole("button", { name: "Discard order 3" }));
	} else {
		await user.click(getTile(board, 3));
		await user.click(within(getPanel(board, 3)).getByRole("button", { name: "Discard" }));
	}
	return { user, board, confirm: screen.getByRole("dialog", { name: "Discard order 3?" }) };
}

describe("OrderBoard", () => {
	it("counts the orders the farm can deliver on the Orders button", async () => {
		await setup();

		expect(screen.getByRole("button", { name: "Orders 2 to deliver" })).toBeTruthy();
	});

	it("names the Orders button without a count when nothing can be delivered", async () => {
		await setup(sim.advance(sim.newFarm("farm-test"), start));

		expect(screen.getByRole("button", { name: "Orders" })).toBeTruthy();
	});

	it("shows a tile per slot, each naming only the goods its order asks for (#914)", async () => {
		const user = await setup();
		const board = await openBoard(user);

		const slots = within(board).getByRole("list", { name: "Order slots" });
		expect(
			within(slots)
				.getAllByRole("button", { name: /^Order \d/ })
				.map((tile) => tile.getAttribute("aria-label")),
		).toEqual(["Order 1: wheat", "Order 2: wheat", "Order 3: wheat"]);
		expect(within(slots).queryByText(/need|Pays/)).toBeNull();
	});

	it("opens on the first order the farm can deliver, with its goods, pay and Deliver", async () => {
		const user = await setup();
		const board = await openBoard(user);

		expect(getTile(board, 1).getAttribute("aria-pressed")).toBe("true");
		const panel = getPanel(board, 1);
		expect(within(panel).getByText("Wheat: have 4, need 3")).toBeTruthy();
		expect(within(panel).getByText("Pays 9 coins and 3 XP")).toBeTruthy();
		const deliver = within(panel).getByRole("button", { name: "Deliver" });
		expect(deliver.getAttribute("data-variant")).toBe("primary");
	});

	it("shows the order the player picks in the panel", async () => {
		const user = await setup();
		const board = await openBoard(user);

		await user.click(getTile(board, 2));

		expect(getTile(board, 1).getAttribute("aria-pressed")).toBe("false");
		expect(getTile(board, 2).getAttribute("aria-pressed")).toBe("true");
		expect(within(getPanel(board, 2)).getByText("Wheat: have 4, need 4")).toBeTruthy();
	});

	it("delivers the picked order: it pays, and the slot shows its refill time", async () => {
		const user = await setup();
		const board = await openBoard(user);

		await user.click(within(getPanel(board, 1)).getByRole("button", { name: "Deliver" }));

		expect(selectCoins(state())).toBe(50 + 9);
		// A fountain of 12 coins springs out of the button (#1054).
		expect(document.querySelectorAll("[data-fountain] svg")).toHaveLength(12);
		expect(state().predicted?.silo).toEqual({ wheat: 1 });
		expect(within(getPanel(board, 1)).getByText("New order in 2 min")).toBeTruthy();
		expect(getTile(board, 1).getAttribute("aria-label")).toBe("Order 1: new order in 2 min");
		expect(document.activeElement).toBe(within(board).getByRole("heading", { name: "Order 1" }));
		// The open dialog hides the page behind it from the accessibility tree.
		expect(screen.getByRole("button", { name: "Orders", hidden: true })).toBeTruthy();
		await act(() => vi.advanceTimersByTimeAsync(0));
		expect(state().pending).toEqual([]);
		expect(state().confirmed?.state.coins).toBe(50 + 9);
	});

	it("disables Deliver on a short order in its own barn red, faded, and says what is missing (#1051)", async () => {
		const user = await setup();
		const board = await openBoard(user);
		await user.click(getTile(board, 3));
		const panel = getPanel(board, 3);

		const deliver = within(panel).getByRole("button", { name: "Deliver" });
		expect(deliver.hasAttribute("disabled")).toBe(true);
		expect(deliver.getAttribute("data-variant")).toBe("primary");
		expect(within(panel).getByText("You need 2 more wheat to deliver this order.")).toBeTruthy();
		await user.click(deliver);
		expect(state().pending).toEqual([]);
	});

	it("opens on the first open order, its Deliver disabled, when the farm can deliver none", async () => {
		const user = await setup(sim.advance(sim.newFarm("farm-test"), start));
		const board = await openBoard(user);

		const deliver = within(getPanel(board, 1)).getByRole("button", { name: "Deliver" });
		expect(deliver.hasAttribute("disabled")).toBe(true);
		expect(deliver.getAttribute("data-variant")).toBe("primary");
	});

	it("draws the panel's Discard in brick, not as a second barn-red button", async () => {
		const user = await setup();
		const board = await openBoard(user);

		const discard = within(getPanel(board, 1)).getByRole("button", { name: "Discard" });
		expect(discard.getAttribute("data-variant")).toBe("dangerQuiet");
	});

	it.each(["panel", "tile"] as const)(
		"asks before discarding from the %s, and keeps the order when the player says no",
		async (from) => {
			const { user, board, confirm } = await askToDiscardThird(from);
			await user.click(within(confirm).getByRole("button", { name: "Keep it" }));

			expect(screen.queryByRole("dialog", { name: "Discard order 3?" })).toBeNull();
			expect(state().pending).toEqual([]);
			expect(getTile(board, 3).getAttribute("aria-label")).toBe("Order 3: wheat");
		},
	);

	it.each(["panel", "tile"] as const)(
		"discards from the %s on confirm: the panel shows the refill, and the clock refills it",
		async (from) => {
			const { user, board, confirm } = await askToDiscardThird(from);
			await user.click(within(confirm).getByRole("button", { name: "Discard order" }));

			expect(within(getPanel(board, 3)).getByText("New order in 5 min")).toBeTruthy();
			await vi.waitFor(() => {
				expect(document.activeElement).toBe(
					within(board).getByRole("heading", { name: "Order 3" }),
				);
			});
			await act(() => vi.advanceTimersByTimeAsync(61_000));
			expect(within(getPanel(board, 3)).getByText("New order in 3 min 59 s")).toBeTruthy();
			await act(() => vi.advanceTimersByTimeAsync(239_000));
			expect(within(getPanel(board, 3)).queryByText(/New order in/)).toBeNull();
			expect(within(getPanel(board, 3)).getByRole("button", { name: "Deliver" })).toBeTruthy();
		},
	);

	it("sums up the orders ready to deliver in its header (#1147)", async () => {
		const user = await setup();
		const board = await openBoard(user);

		expect(within(board).getByText("2 ready to deliver")).toBeTruthy();
	});

	it("says none are ready when every order is short", async () => {
		const user = await setup(sim.advance(sim.newFarm("farm-test"), start));
		const board = await openBoard(user);

		expect(within(board).getByText("None ready yet")).toBeTruthy();
	});

	it("sums up the next order's wait when every slot waits", async () => {
		const empty = sim.advance(sim.newFarm("farm-test"), start);
		const waiting: FarmState = {
			...empty,
			board: empty.board.map((_slot, i) => ({ status: "empty", refillAt: start + 34_000 + i })),
		};
		const user = await setup(waiting);
		const board = await openBoard(user);

		expect(within(board).getByText("Next order in 34 s")).toBeTruthy();
	});

	it("closes with its close button", async () => {
		const user = await setup();
		const board = await openBoard(user);

		await user.click(within(board).getByRole("button", { name: "Close Orders" }));

		expect(screen.queryByRole("dialog", { name: "Orders" })).toBeNull();
	});
});
