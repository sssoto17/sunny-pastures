import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { BubbleButton } from "../index";

describe("BubbleButton", () => {
	it("is a button named by its label, and a press calls onPress", async () => {
		const user = userEvent.setup();
		const onPress = vi.fn();
		render(
			<BubbleButton
				label="Plant wheat, 2 coins, 2 min"
				picture="🌾"
				lines={["2", "2 min"]}
				onPress={onPress}
			/>,
		);

		const bubble = screen.getByRole("button", { name: "Plant wheat, 2 coins, 2 min" });
		expect(bubble.getAttribute("data-state")).toBe("open");
		await user.click(bubble);
		expect(onPress).toHaveBeenCalledTimes(1);
	});

	it("pins a lock only on a locked bubble, and fades only its picture", () => {
		render(
			<>
				<BubbleButton label="Corn" picture="🌽" lines={["4"]} state="locked" />
				<BubbleButton label="Wheat" picture="🌾" lines={["2"]} state="short" isDisabled />
			</>,
		);

		const corn = screen.getByRole("button", { name: "Corn" });
		const wheat = screen.getByRole("button", { name: "Wheat" });
		expect(corn.querySelectorAll("svg")).toHaveLength(1);
		expect(wheat.querySelectorAll("svg")).toHaveLength(0);
		expect(wheat.hasAttribute("disabled")).toBe(true);
		// The fade sits on the picture alone: the lock and the lines keep their contrast.
		expect(wheat.querySelector(".opacity-45")?.textContent).toBe("🌾");
		expect(corn.querySelector(".opacity-45 svg")).toBeNull();
		expect(corn.querySelector(".opacity-45")?.textContent).toBe("🌽");
	});
});
