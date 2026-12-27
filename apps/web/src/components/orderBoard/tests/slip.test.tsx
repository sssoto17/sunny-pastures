import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { selectStorage } from "@/client/store";
import { renderWithStore } from "@/client/store/tests/held";

import { BoardSlip, type BoardSlipProps } from "../slip";
import { listSlips } from "../view";
import { emptySlot, getSlot, loadStore } from "./pieces";

/**
 * Draws slot `index` of the seeded board, its second slot waiting, as a slip against the loaded
 * store's 4 wheat: the first order is ready, the third short by 2.
 */
async function renderSlip(index: number, handlers: Partial<BoardSlipProps> = {}) {
	const store = await loadStore();
	const board = [getSlot(0), emptySlot, getSlot(2)];
	const slip = listSlips(board, selectStorage(store.getState()))[index];
	if (slip === undefined) throw new Error("The board has no such slot.");

	renderWithStore(
		<BoardSlip
			slip={slip}
			isAsking={false}
			discardWait={300_000}
			isReconnecting={false}
			onDeliver={handlers.onDeliver ?? vi.fn()}
			onAsk={handlers.onAsk ?? vi.fn()}
			onDiscard={vi.fn()}
			onKeep={vi.fn()}
		/>,
		store,
	);
}

describe("BoardSlip", () => {
	it("delivers a ready order from its barn red Deliver", async () => {
		const user = userEvent.setup();
		const onDeliver = vi.fn();
		await renderSlip(0, { onDeliver });

		const slip = screen.getByRole("group", { name: "Order 1, ready to deliver" });
		const deliver = within(slip).getByRole("button", { name: "Deliver" });
		expect(deliver.getAttribute("data-variant")).toBe("primary");
		await user.click(deliver);
		expect(onDeliver.mock.calls.map(([index]: unknown[]) => index)).toEqual([0]);
	});

	it("switches a short order's Deliver off, and asks to discard from its bin", async () => {
		const user = userEvent.setup();
		const onAsk = vi.fn();
		await renderSlip(2, { onAsk });

		const slip = screen.getByRole("group", { name: "Order 3" });
		const deliver = within(slip).getByRole("button", { name: "Deliver" });
		expect([deliver.getAttribute("data-variant"), deliver.hasAttribute("disabled")]).toEqual([
			"quiet",
			true,
		]);
		await user.click(within(slip).getByRole("button", { name: "Discard order 3" }));
		expect(onAsk).toHaveBeenCalledWith(2);
	});

	it("counts down to a waiting slot's next order", async () => {
		await renderSlip(1);

		const slip = screen.getByRole("group", { name: "Order 2, waiting" });
		expect(slip.textContent).toBe("New order in 2 min");
	});
});
