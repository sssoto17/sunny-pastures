import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithStore } from "@/client/store/tests/held";

import { OrderTile } from "../tile";
import { emptySlot, getSlot, loadStore } from "./pieces";

describe("OrderTile", () => {
	it("names an open order by its goods, says whether it is picked, and picks it", async () => {
		const user = userEvent.setup();
		const onPick = vi.fn();
		const onDiscard = vi.fn();
		const store = await loadStore();
		renderWithStore(
			<OrderTile
				slot={getSlot(0)}
				index={0}
				isSelected={false}
				onPick={onPick}
				onDiscard={onDiscard}
			/>,
			store,
		);

		const tile = screen.getByRole("button", { name: "Order 1: wheat" });
		expect(tile.getAttribute("aria-pressed")).toBe("false");
		await user.click(tile);
		await user.click(screen.getByRole("button", { name: "Discard order 1" }));

		expect(onPick).toHaveBeenCalledWith(0);
		expect(onDiscard).toHaveBeenCalledWith(0);
	});

	it("shows an empty slot's time to its next order, with no discard", async () => {
		const store = await loadStore();
		renderWithStore(
			<OrderTile slot={emptySlot} index={1} isSelected onPick={vi.fn()} onDiscard={vi.fn()} />,
			store,
		);

		const tile = screen.getByRole("button", { name: "Order 2: new order in 2 min" });
		expect(tile.getAttribute("aria-pressed")).toBe("true");
		expect(screen.queryByRole("button", { name: /^Discard/ })).toBeNull();
	});
});
