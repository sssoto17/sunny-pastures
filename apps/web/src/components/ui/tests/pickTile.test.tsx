import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Details, Note, PickTile, Price, StepLine, UpgradeMark } from "../index";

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

describe("Note's plain tone (#1265 review)", () => {
	it("is body colour, for a question that needs no verdict", () => {
		render(<Note tone="plain">Upgrade the barn?</Note>);

		expect(screen.getByText("Upgrade the barn?").className.split(" ")).toContain("text-ink");
	});
});

describe("Details (#1265 review)", () => {
	it("is a region named by its label, with a heading, a subtitle and its facts as a list of terms", () => {
		render(
			<Details
				label="Eggs"
				picture={<i>egg</i>}
				title="Eggs"
				value="×9"
				subtitle="From the chicken pen, kept in the barn"
				facts={[
					{
						term: "Makes",
						detail: "Cookies",
						pictures: [{ key: "cookies", picture: <i>c</i>, name: "Cookies" }],
					},
					{ term: "Orders", detail: "None ask for it now" },
				]}
			>
				<button type="button">Act</button>
			</Details>,
		);

		const region = screen.getByRole("region", { name: "Eggs" });
		expect(screen.getByRole("heading", { name: "Eggs ×9" })).toBeTruthy();
		expect(region.textContent).toContain("From the chicken pen, kept in the barn");
		expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual([
			"Makes",
			"Orders",
		]);
		expect(region.textContent).toContain("Cookies");
		expect(screen.getByRole("button", { name: "Act" })).toBeTruthy();
	});
});

describe("Price (#1265 review)", () => {
	it("shows the coin and the price after a divider, hidden from assistive tech", () => {
		const { container } = render(<Price value={150} isDivided />);

		const price = container.firstElementChild;
		expect(price?.getAttribute("aria-hidden")).toBe("true");
		expect(price?.textContent).toBe("150");
		expect(price?.querySelector("[data-divider]")).not.toBeNull();
	});
});
