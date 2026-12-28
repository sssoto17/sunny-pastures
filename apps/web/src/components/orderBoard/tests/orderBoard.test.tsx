import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { currentRulesVersion, type FarmState } from "@sunny-pastures/sim";

import type { Api } from "@/client/api";
import { clientSim as sim } from "@/client/sim";
import { setUpServedArt } from "@/client/sprites/tests/servedArt";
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

/** Slot `number`'s slip, by its name: "Order 1, ready to deliver", "Order 3" or "Order 3: …". */
function getSlip(board: HTMLElement, number: number): HTMLElement {
	return within(board).getByRole("group", {
		name: new RegExp(`^(Discard )?[Oo]rder ${String(number)}(,|:|\\?|$)`),
	});
}

/** Opens the board and presses the short third order's bin, which turns its slip into the question. */
async function askToDiscardThird() {
	const user = await setup();
	const board = await openBoard(user);
	await user.click(within(board).getByRole("button", { name: "Discard order 3" }));
	return { user, board };
}

/** Checks the board is still open, then that the next Escape closes it. */
async function expectEscapeToClose(user: ReturnType<typeof userEvent.setup>) {
	expect(screen.getByRole("dialog", { name: "Orders" })).toBeTruthy();
	await user.keyboard("{Escape}");
	expect(screen.queryByRole("dialog", { name: "Orders" })).toBeNull();
}

describe("OrderBoard", () => {
	it("counts the orders ready to deliver on the Orders tile", async () => {
		await setup();

		expect(screen.getByRole("button", { name: "Orders 2 to deliver" })).toBeTruthy();
	});

	it("names the Orders tile without a count when nothing can be delivered", async () => {
		await setup(sim.advance(sim.newFarm("farm-test"), start));

		expect(screen.getByRole("button", { name: "Orders" })).toBeTruthy();
	});

	it("shows a slip per slot in slot order, the header summing up the ready ones", async () => {
		const user = await setup();
		const board = await openBoard(user);

		const slips = within(board).getAllByRole("group");
		expect(slips.map((slip) => slip.getAttribute("aria-label"))).toEqual([
			"Order 1, ready to deliver",
			"Order 2, ready to deliver",
			"Order 3",
		]);
		expect(within(board).getByText("2 ready to deliver")).toBeTruthy();
	});

	it("says none are ready when every order is short", async () => {
		const user = await setup(sim.advance(sim.newFarm("farm-test"), start));
		const board = await openBoard(user);

		expect(within(board).getByText("None ready yet")).toBeTruthy();
	});

	it("shows each good's have and need, and what the farm still lacks", async () => {
		const user = await setup();
		const board = await openBoard(user);

		expect(
			within(getSlip(board, 1)).getByRole("button", { name: "Wheat. Have 4, need 3." }),
		).toBeTruthy();
		expect(
			within(getSlip(board, 3)).getByRole("button", { name: "Missing 2 wheat. Have 4, need 6." }),
		).toBeTruthy();
		expect(within(getSlip(board, 1)).getByText("Pays 9 coins and 3 XP")).toBeTruthy();
	});

	it("draws every ready order's Deliver in barn red, and switches a short one's off", async () => {
		const user = await setup();
		const board = await openBoard(user);

		const delivers = [1, 2, 3].map((number) =>
			within(getSlip(board, number)).getByRole("button", { name: "Deliver" }),
		);
		expect(delivers.map((button) => button.getAttribute("data-variant"))).toEqual([
			"primary",
			"primary",
			"quiet",
		]);
		const short = within(getSlip(board, 3)).getByRole("button", { name: "Deliver" });
		expect(short.hasAttribute("disabled")).toBe(true);
		await user.click(short);
		expect(state().pending).toEqual([]);
	});

	it("delivers in one tap: it pays, coins spring up and the slot waits in its own place", async () => {
		const user = await setup();
		const board = await openBoard(user);

		await user.click(within(getSlip(board, 1)).getByRole("button", { name: "Deliver" }));

		expect(selectCoins(state())).toBe(50 + 9);
		// A fountain of 12 coins springs out of the button (#1054).
		expect(document.querySelectorAll("[data-fountain] svg")).toHaveLength(12);
		const slips = within(board).getAllByRole("group");
		expect(slips.map((slip) => slip.getAttribute("aria-label"))).toEqual([
			"Order 1, waiting",
			"Order 2",
			"Order 3",
		]);
		expect(document.activeElement).toBe(slips[0]);
		await act(() => vi.advanceTimersByTimeAsync(0));
		expect(state().pending).toEqual([]);
		expect(state().confirmed?.state.coins).toBe(50 + 9);
	});

	it("shows a good's tooltip on a tap and on keyboard focus", async () => {
		const user = await setup();
		const board = await openBoard(user);
		const short = within(getSlip(board, 3)).getByRole("button", { name: /^Missing 2 wheat/ });
		const met = within(getSlip(board, 1)).getByRole("button", { name: /^Wheat\./ });

		// A tap on touch, where there is no hover; the open board hides the portalled tooltip from
		// assistive tech, and the good's own name already says its tip.
		await user.pointer({ keys: "[TouchA]", target: short });
		expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe("Missing 2 wheat");

		while (document.activeElement !== met) await user.tab();
		const tips = await screen.findAllByRole("tooltip", { hidden: true }, { timeout: 2_000 });
		expect(tips.map((tip) => tip.textContent)).toContain("Wheat");
	});

	it("closes a tapped good's held tooltip on Escape, and the board on the next", async () => {
		const user = await setup();
		const board = await openBoard(user);
		const good = within(getSlip(board, 3)).getByRole("button", { name: /^Missing 2 wheat/ });

		// A tap holds the tooltip open for 3 s, and the hold must not swallow Escape (#1217 review).
		await user.pointer({ keys: "[TouchA]", target: good });
		expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe("Missing 2 wheat");
		await user.keyboard("{Escape}");

		expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
		await expectEscapeToClose(user);
	});

	it("moves focus to the question when the bin is pressed, and back to the slip on Keep it", async () => {
		const { user, board } = await askToDiscardThird();

		expect(document.activeElement).toBe(getSlip(board, 3));
		await user.click(within(getSlip(board, 3)).getByRole("button", { name: "Keep it" }));
		expect(document.activeElement).toBe(getSlip(board, 3));
	});

	it("asks on the slip before discarding, and Keep it keeps the order", async () => {
		const { user, board } = await askToDiscardThird();
		const question = getSlip(board, 3);
		expect(question.getAttribute("aria-label")).toBe("Discard order 3?");
		expect(within(question).getByText("New one in 5 min.")).toBeTruthy();
		const answers = within(question).getAllByRole("button");
		expect(answers.map((answer) => answer.textContent)).toEqual(["Discard", "Keep it"]);
		await user.click(within(question).getByRole("button", { name: "Keep it" }));

		expect(getSlip(board, 3).getAttribute("aria-label")).toBe("Order 3");
		expect(state().pending).toEqual([]);
	});

	it("keeps the order on Escape, and only the next Escape closes the board", async () => {
		const { user, board } = await askToDiscardThird();
		await user.keyboard("{Escape}");

		expect(getSlip(board, 3).getAttribute("aria-label")).toBe("Order 3");
		await expectEscapeToClose(user);
	});

	it("discards nothing on a double tap on the bin", async () => {
		const user = await setup();
		const board = await openBoard(user);

		await user.dblClick(within(board).getByRole("button", { name: "Discard order 3" }));

		expect(state().pending).toEqual([]);
		expect(getSlip(board, 3).getAttribute("aria-label")).toBe("Discard order 3?");
	});

	it("discards on Discard: the slot waits, and the clock refills it", async () => {
		const { user, board } = await askToDiscardThird();
		await user.click(within(getSlip(board, 3)).getByRole("button", { name: "Discard" }));

		expect(getSlip(board, 3).getAttribute("aria-label")).toBe("Order 3, waiting");
		expect(within(getSlip(board, 3)).getByText("New order in 5 min")).toBeTruthy();
		expect(document.activeElement).toBe(getSlip(board, 3));
		await act(() => vi.advanceTimersByTimeAsync(61_000));
		expect(within(getSlip(board, 3)).getByText("New order in 3 min 59 s")).toBeTruthy();
		await act(() => vi.advanceTimersByTimeAsync(239_000));
		expect(within(getSlip(board, 3)).getByRole("button", { name: "Deliver" })).toBeTruthy();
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

describe("the order board's pictures (#1580)", () => {
	const { serveFrom, settle } = setUpServedArt();

	it("shows the order list beside the heading, and the order board's own picture on its tile", async () => {
		const url = serveFrom("order-list", "order-list.webp");
		const user = await setup();
		const tile = screen.getByRole("button", { name: /^Orders/ }).querySelector("img");
		await openBoard(user);
		const findList = () => document.querySelector(`img[src="${url}"]`);
		expect(findList()).toBeNull();

		await settle(url, true);
		expect(findList()).not.toBeNull();
		expect(tile?.getAttribute("src")).toMatch(/order-board\.webp$/);
	});
});
