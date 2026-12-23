import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { StageDialog } from "../index";

function setup() {
	const onClose = vi.fn();
	render(
		<StageDialog
			title="You reached Level 4"
			badge="4"
			subtitle="+40 coins"
			pieces={[
				{ key: "a", piece: "Dairy" },
				{ key: "b", piece: "Cow pen" },
			]}
			isOpen
			onClose={onClose}
		>
			<button type="button">Continue</button>
		</StageDialog>,
	);
	return { onClose, user: userEvent.setup() };
}

describe("StageDialog (#1486)", () => {
	it("is named by its title and holds its pieces and its cloth", () => {
		setup();
		const dialog = screen.getByRole("dialog", { name: "You reached Level 4" });

		const pieces = within(dialog).getAllByRole("listitem");
		expect(pieces.map((piece) => piece.textContent)).toEqual(["Dairy", "Cow pen"]);
		expect(within(dialog).getByRole("button", { name: "Continue" })).toBeTruthy();
	});

	it("closes on Escape, and stays open on a press beside its pieces", async () => {
		const { onClose, user } = setup();

		await user.click(screen.getByRole("dialog"));
		expect(onClose).not.toHaveBeenCalled();

		await user.keyboard("{Escape}");
		expect(onClose).toHaveBeenCalledOnce();
	});
});
