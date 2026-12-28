import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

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
			crate="A crate"
			openCrate="An open crate"
			isOpen
			onClose={onClose}
		>
			<button type="button">Continue</button>
		</StageDialog>,
	);
	return { onClose, user: userEvent.setup() };
}

const readCrate = () => document.querySelector("[data-crate]")?.getAttribute("data-crate");

afterEach(() => {
	vi.useRealTimers();
});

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

	it("opens its crate by itself after 900 ms, and only then throws the leaves", () => {
		vi.useFakeTimers();
		setup();
		act(() => {
			vi.advanceTimersByTime(899);
		});
		expect(readCrate()).toBe("shut");
		expect(document.querySelector("[data-leaves]")).toBeNull();

		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(readCrate()).toBe("open");
		expect(document.querySelector("[data-leaves]")?.children).toHaveLength(30);
	});

	it("opens its crate at once on a press anywhere", () => {
		vi.useFakeTimers();
		setup();

		fireEvent.pointerDown(screen.getByRole("dialog"));
		expect(readCrate()).toBe("open");
	});

	it("turns the crate into its open picture as it opens (#1580)", () => {
		vi.useFakeTimers();
		setup();
		const crate = document.querySelector("[data-crate]");
		expect(crate?.textContent).toBe("A crate");

		fireEvent.pointerDown(screen.getByRole("dialog"));
		expect(crate?.textContent).toBe("An open crate");
	});

	it("flings its pieces from the crate one after another, each from its own side", () => {
		setup();
		fireEvent.pointerDown(screen.getByRole("dialog"));

		const flung = screen.getAllByRole("listitem").map((item) => item.firstElementChild);
		const styles = flung.map((piece) => piece instanceof HTMLElement && piece.style);
		expect(styles).toMatchObject([{ animationDelay: "80ms" }, { animationDelay: "210ms" }]);
		expect(styles.map((style) => style && style.getPropertyValue("--fling"))).toEqual([
			"0.5",
			"-0.5",
		]);
	});
});
