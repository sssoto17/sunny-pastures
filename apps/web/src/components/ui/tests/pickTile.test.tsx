import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Note, PickTile, StepLine, UpgradeMark } from "../index";

describe("PickTile (#1265)", () => {
	it("is a toggle button named by its label, pressed while picked", () => {
		render(
			<PickTile label="Eggs: 9" isPicked onPress={vi.fn()}>
				Eggs
			</PickTile>,
		);

		const tile = screen.getByRole("button", { name: "Eggs: 9" });
		expect(tile.getAttribute("aria-pressed")).toBe("true");
		expect(tile.getAttribute("data-picked")).toBe("");
	});

	it("calls onPress on every press, even when already picked, so picking it again keeps it", async () => {
		const user = userEvent.setup();
		const onPress = vi.fn();
		render(
			<PickTile label="Barn" isPicked onPress={onPress}>
				Barn
			</PickTile>,
		);

		await user.click(screen.getByRole("button", { name: "Barn" }));

		expect(onPress).toHaveBeenCalledTimes(1);
	});

	it("is linen with a barn red edge and the raised shadow when picked, and swaps at once", () => {
		render(
			<>
				<PickTile label="Picked" isPicked onPress={vi.fn()}>
					a
				</PickTile>
				<PickTile label="Not picked" isPicked={false} onPress={vi.fn()}>
					b
				</PickTile>
			</>,
		);

		const picked = screen.getByRole("button", { name: "Picked" }).className.split(" ");
		expect(picked).toEqual(expect.arrayContaining(["bg-card", "border-accent", "shadow-raised"]));
		expect(picked.some((name) => name.startsWith("transition"))).toBe(false);
		const rest = screen.getByRole("button", { name: "Not picked" });
		expect(rest.getAttribute("aria-pressed")).toBe("false");
		// One border colour, so the tile's `edge` line can't lose to a transparent one.
		const borders = rest.className
			.split(" ")
			.filter((name) => /^border-(edge|transparent|accent)$/.test(name));
		expect(borders).toEqual(["border-edge"]);
	});

	it("fades its picture and count for a good the farm has none of, and shows its corner", () => {
		render(
			<PickTile label="Milk: 0" isPicked={false} isFaded corner={<i>silo</i>} onPress={vi.fn()}>
				0
			</PickTile>,
		);

		const tile = screen.getByRole("button", { name: "Milk: 0" });
		expect(tile.getAttribute("data-faded")).toBe("");
		expect(tile.textContent).toContain("silo");
	});

	it("is at least 44 by 44 CSS px", () => {
		render(
			<PickTile label="Wheat" isPicked={false} onPress={vi.fn()}>
				w
			</PickTile>,
		);

		const classes = screen.getByRole("button", { name: "Wheat" }).className.split(" ");
		expect(classes).toEqual(expect.arrayContaining(["min-h-11", "min-w-11"]));
	});
});

describe("UpgradeMark (#1265)", () => {
	it.each([
		["hot", "bg-accent"],
		["quiet", "bg-card"],
		["faded", "opacity-50"],
		["done", "text-success"],
	] as const)("in the %s state carries %s, hidden from assistive tech", (state, look) => {
		const { container } = render(<UpgradeMark state={state} />);

		const mark = container.firstElementChild;
		expect(mark?.getAttribute("aria-hidden")).toBe("true");
		expect(mark?.getAttribute("data-state")).toBe(state);
		expect(mark?.className.split(" ")).toContain(look);
	});
});

describe("Note (#1265)", () => {
	it.each([
		["ok", "text-success"],
		["short", "text-danger"],
		["done", "text-muted"],
	] as const)("in the %s tone is %s, and says it in words", (tone, colour) => {
		render(<Note tone={tone}>Ask for 3, you have enough</Note>);

		const note = screen.getByText("Ask for 3, you have enough");
		expect(note.className.split(" ")).toContain(colour);
	});
});

describe("StepLine (#1265)", () => {
	it("shows a heading over a step that never breaks, and is heard as its label", () => {
		render(
			<StepLine
				picture={<i>barn</i>}
				heading="Increase capacity"
				value="75 → 100"
				label="Holds 75 now, 100 after"
			/>,
		);

		expect(screen.getByText("Holds 75 now, 100 after").className).toContain("sr-only");
		const value = screen.getByText("75 → 100");
		expect(value.className.split(" ")).toEqual(
			expect.arrayContaining(["whitespace-nowrap", "tabular-nums"]),
		);
		expect(value.parentElement?.getAttribute("aria-hidden")).toBe("true");
	});
});
