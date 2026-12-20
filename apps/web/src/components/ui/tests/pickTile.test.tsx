import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PickTile, UpgradeMark } from "../index";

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

describe("PickTile's count and forced colours (#1265 review)", () => {
	it("shows a good's count in its own bold, tabular slot", () => {
		render(
			<PickTile label="Eggs: 9" isPicked={false} count={9} onPress={vi.fn()}>
				pic
			</PickTile>,
		);

		const count = screen.getByText("9");
		expect(count.className.split(" ")).toEqual(
			expect.arrayContaining(["tabular-nums", "font-extrabold"]),
		);
	});

	it("marks the picked tile with Highlight in forced colours, where its fill and shadow vanish", () => {
		render(
			<PickTile label="Barn" isPicked onPress={vi.fn()}>
				b
			</PickTile>,
		);

		expect(screen.getByRole("button", { name: "Barn" }).className.split(" ")).toContain(
			"forced-colors:data-selected:border-[Highlight]",
		);
	});
});

describe("UpgradeMark in forced colours (#1265 review)", () => {
	it("fills the hot mark with Highlight, so it differs from the quiet one", () => {
		const { container } = render(<UpgradeMark state="hot" />);

		expect(container.firstElementChild?.className.split(" ")).toEqual(
			expect.arrayContaining([
				"forced-colors:bg-[Highlight]",
				"forced-colors:text-[HighlightText]",
			]),
		);
	});
});
