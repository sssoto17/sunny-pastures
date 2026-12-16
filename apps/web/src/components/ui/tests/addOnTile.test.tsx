import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AddOnTile } from "../index";

function renderTile(state: "locked" | "buy" | "on" | "off", reason: string | null = null) {
	const onBuy = vi.fn();
	const onSwitch = vi.fn();
	render(
		<AddOnTile
			name="Loop"
			icon="↻"
			state={state}
			price={80}
			does="Starts it again."
			reason={reason}
			onBuy={onBuy}
			onSwitch={onSwitch}
		/>,
	);
	return { user: userEvent.setup(), onBuy, onSwitch };
}

describe("AddOnTile", () => {
	it("asks under the icon before buying, and × takes the question back", async () => {
		const { user, onBuy } = renderTile("buy");

		await user.click(screen.getByRole("button", { name: "Buy Loop" }));
		const ask = screen.getByRole("group", { name: "Buy Loop?" });
		expect(ask.textContent).toBe("Buy Loop? 80");
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("group", { name: "Buy Loop?" })).toBeNull();
		await user.click(screen.getByRole("button", { name: "Buy Loop" }));
		await user.click(screen.getByRole("button", { name: "Buy Loop for 80 coins" }));

		expect(onBuy).toHaveBeenCalledTimes(1);
	});

	it("names itself, its price and what it does in its tooltip, with no label", async () => {
		const { user } = renderTile("buy");

		await user.tab();

		expect(screen.getByRole("tooltip").textContent).toBe("Loop · 80 coins. Starts it again.");
		expect(screen.queryByText("Loop")).toBeNull();
	});

	it("says why instead of asking when it is locked or the sim refuses the buy", async () => {
		const { user, onBuy } = renderTile("buy", "Needs 20 more coins.");

		await user.click(screen.getByRole("button", { name: "Buy Loop" }));

		expect(screen.getByRole("tooltip").textContent).toBe(
			"Loop · 80 coins. Starts it again. Needs 20 more coins.",
		);
		expect(screen.queryByRole("group", { name: "Buy Loop?" })).toBeNull();
		expect(onBuy).not.toHaveBeenCalled();
	});

	it("is a switch once bought, which says in its tooltip whether it is on", async () => {
		const { user, onSwitch } = renderTile("off");

		await user.tab();
		expect(screen.getByRole("tooltip").textContent).toBe(
			"Loop is off. Starts it again. Click to turn it on.",
		);
		await user.click(screen.getByRole("switch", { name: "Loop" }));

		expect(onSwitch).toHaveBeenCalledWith(true);
	});
});
