import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { Button, Tooltip } from "../index";

describe("Tooltip", () => {
	it("shows its words on keyboard focus and describes its trigger", async () => {
		const user = userEvent.setup();
		render(<Tooltip trigger={<Button>Corn</Button>}>Reach Level 3 to unlock</Tooltip>);
		expect(screen.queryByRole("tooltip")).toBeNull();

		await user.tab();

		const tooltip = await screen.findByRole("tooltip", {}, { timeout: 2000 });
		expect(tooltip.textContent).toBe("Reach Level 3 to unlock");
		expect(screen.getByRole("button", { name: "Corn" }).getAttribute("aria-describedby")).toBe(
			tooltip.id,
		);
	});

	it("opens when its owner says so, as a tap does on touch", () => {
		render(
			<Tooltip trigger={<Button>Corn</Button>} isOpen>
				Reach Level 3 to unlock
			</Tooltip>,
		);

		expect(screen.getByRole("tooltip").textContent).toBe("Reach Level 3 to unlock");
	});
});
