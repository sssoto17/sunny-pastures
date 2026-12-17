import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { Button, GoodCount, OrderSlip } from "../index";

const pay = { coins: 28, xp: 5, words: "Pays 28 coins and 5 XP" };

/** Each tone of the slip, as the board draws it. */
const slips = [
	<OrderSlip key="ready" tone="ready" label="Order 1" goods={null} pay={pay} foot={null} />,
	<OrderSlip key="short" tone="short" label="Order 2" goods={null} pay={pay} foot={null} />,
	<OrderSlip key="waiting" tone="waiting" label="Order 3" words="New order in 48 s" />,
	<OrderSlip
		key="asking"
		tone="asking"
		label="Order 4"
		title="Discard order?"
		words="New one in 4 min."
		actions={<Button>Keep it</Button>}
	/>,
];

describe("OrderSlip", () => {
	it("is one height whatever it holds: an order, the wait or the question (#1147)", () => {
		render(<>{slips}</>);

		const heights = screen
			.getAllByRole("group")
			.map((slip) => slip.className.split(" ").filter((name) => name.startsWith("h-")));
		expect(heights).toEqual([["h-[178px]"], ["h-[178px]"], ["h-[178px]"], ["h-[178px]"]]);
	});

	it("names its group and says what an order pays in words", () => {
		render(slips[0]);

		const slip = screen.getByRole("group", { name: "Order 1" });
		expect(slip.getAttribute("data-tone")).toBe("ready");
		expect(slip.textContent).toContain("Pays 28 coins and 5 XP");
	});
});

describe("GoodCount", () => {
	it("is a button named for its good and counts, the have and need shown under its picture", () => {
		render(
			<GoodCount
				id="egg"
				have={1}
				need={3}
				isMet={false}
				tip="Missing 2 eggs"
				label="Missing 2 eggs. Have 1, need 3."
			/>,
		);

		const good = screen.getByRole("button", { name: "Missing 2 eggs. Have 1, need 3." });
		expect(good.textContent).toBe("1/3");
	});

	it("ticks a good in store, and leaves a missing one unticked", () => {
		const { container } = render(
			<>
				<GoodCount id="wheat" have={4} need={3} isMet tip="Wheat" label="Wheat" />
				<GoodCount id="egg" have={1} need={3} isMet={false} tip="Missing 2 eggs" label="Eggs" />
			</>,
		);

		const ticks = [...container.querySelectorAll("button")].map(
			(button) => button.querySelector("svg.lucide-check") !== null,
		);
		expect(ticks).toEqual([true, false]);
	});

	it("shows its tip on keyboard focus, without reading it twice after its label", async () => {
		const user = userEvent.setup();
		render(
			<GoodCount
				id="egg"
				have={1}
				need={3}
				isMet={false}
				tip="Missing 2 eggs"
				label="Missing 2 eggs. Have 1, need 3."
			/>,
		);

		await user.tab();
		const tip = await screen.findByRole("tooltip", {}, { timeout: 2_000 });
		expect(tip.textContent).toBe("Missing 2 eggs");
		expect(screen.getByRole("button").getAttribute("aria-describedby") ?? "").toBe("");
	});
});
