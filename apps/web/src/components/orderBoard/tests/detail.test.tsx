import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithStore } from "@/client/store/tests/held";

import { OrderDetail } from "../detail";
import { emptySlot, getSlot, loadStore } from "./pieces";

describe("OrderDetail", () => {
	const actions = () => ({ onFocused: vi.fn(), onDeliver: vi.fn(), onDiscard: vi.fn() });

	it("shows an order's have and need and pay, and delivers or discards it", async () => {
		const user = userEvent.setup();
		const handlers = actions();
		const store = await loadStore();
		renderWithStore(
			<OrderDetail slot={getSlot(0)} index={0} isFocusDue={false} {...handlers} />,
			store,
		);

		expect(screen.getByRole("region", { name: "Order 1" })).toBeTruthy();
		expect(screen.getByText("Wheat: have 4, need 3")).toBeTruthy();
		expect(screen.getByText("Pays 9 coins and 3 XP")).toBeTruthy();
		const deliver = screen.getByRole("button", { name: "Deliver" });
		expect(deliver.getAttribute("data-variant")).toBe("primary");
		const discard = screen.getByRole("button", { name: "Discard" });
		expect(discard.getAttribute("data-variant")).toBe("dangerQuiet");
		await user.click(deliver);
		await user.click(discard);

		// With the middle of the button, where the coin fountain springs from (#1054).
		// jsdom lays nothing out, so the button's middle is the origin.
		expect(handlers.onDeliver).toHaveBeenCalledWith(0, { x: 0, y: 0 });
		expect(handlers.onDiscard).toHaveBeenCalledWith(0);
	});

	it("disables a short order's Deliver in its own barn red, faded, and says what is missing (#1051)", async () => {
		const store = await loadStore();
		renderWithStore(
			<OrderDetail slot={getSlot(2)} index={2} isFocusDue={false} {...actions()} />,
			store,
		);

		const deliver = screen.getByRole("button", { name: "Deliver" });
		expect(deliver.hasAttribute("disabled")).toBe(true);
		expect(deliver.getAttribute("data-variant")).toBe("primary");
		expect(screen.getByText("You need 2 more wheat to deliver this order.")).toBeTruthy();
	});

	it("shows an empty slot's refill time and takes focus on its heading when asked", async () => {
		const handlers = actions();
		const store = await loadStore();
		renderWithStore(<OrderDetail slot={emptySlot} index={1} isFocusDue {...handlers} />, store);

		expect(screen.getByText("New order in 2 min")).toBeTruthy();
		expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Order 2" }));
		expect(handlers.onFocused).toHaveBeenCalledOnce();
	});
});
