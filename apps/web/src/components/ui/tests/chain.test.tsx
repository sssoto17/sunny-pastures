import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Chain } from "../index";

afterEach(() => {
	vi.useRealTimers();
});

describe("Chain", () => {
	it("lists its stops as buttons, the held one ringed, and a press acts", async () => {
		const user = userEvent.setup();
		const onPress = vi.fn();
		render(
			<Chain
				label="Where chicken feed comes from"
				stops={[
					{ label: "Wheat", name: "Wheat: 8", picture: "🌾", count: 8, isHeld: false },
					{
						label: "Make feed",
						name: "Feed mill",
						picture: "🏭",
						count: null,
						isHeld: true,
						onPress,
					},
				]}
			/>,
		);

		const list = screen.getByRole("list", { name: "Where chicken feed comes from" });
		expect(list.querySelectorAll("li")).toHaveLength(3);
		expect(screen.getByRole("button", { name: "Wheat: 8" }).textContent).toBe("🌾8");
		const mill = screen.getByRole("button", { name: "Feed mill" });
		expect(mill.getAttribute("data-held")).toBe("true");
		await user.click(mill);
		expect(onPress).toHaveBeenCalledTimes(1);
	});

	it("shows a stop's label for 2.2 s on a tap when it has nothing to do", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
		render(
			<Chain
				label="Where chicken feed comes from"
				stops={[{ label: "Wheat", name: "Wheat: 8", picture: "🌾", count: 8, isHeld: false }]}
			/>,
		);

		await user.click(screen.getByRole("button", { name: "Wheat: 8" }));
		const tip = await screen.findByRole("tooltip");
		expect(tip.textContent).toBe("Wheat");
		expect(tip.getAttribute("data-tone")).toBe("label");
		act(() => {
			vi.advanceTimersByTime(2300);
		});
		expect(screen.queryByRole("tooltip")).toBeNull();
	});
});
