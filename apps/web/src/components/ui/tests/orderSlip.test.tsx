import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { artUrl } from "@/client/art/tests/artUrl";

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

/** An egg the farm has 1 of 3 for, as the board draws a missing good. */
const egg = { id: "egg", have: 1, need: 3, isMet: false, tip: "Missing 2 eggs" };
const eggLabel = "Missing 2 eggs. Have 1, need 3.";

describe("GoodCount", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllEnvs();
	});

	it("is a button named for its good and counts, ticked only when the good is in store", () => {
		const { container } = render(
			<>
				<GoodCount id="wheat" have={4} need={3} isMet tip="Wheat" label="Wheat" />
				<GoodCount {...egg} label={eggLabel} />
			</>,
		);

		const good = screen.getByRole("button", { name: eggLabel });
		expect(good.textContent).toBe("1/3");
		const ticks = [...container.querySelectorAll("button")].map(
			(button) => button.querySelector("svg.lucide-check") !== null,
		);
		expect(ticks).toEqual([true, false]);
	});

	it("draws the good's sprite from the art (#1239)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/v3");
		render(<GoodCount {...egg} label={eggLabel} />);

		const picture = screen.getByRole("button").querySelector("img");
		expect(picture?.getAttribute("src")).toBe(
			artUrl("icons/egg.webp", "https://art.example.test/v4"),
		);
	});

	it("steps a three-digit count down to 12 px on a phone", () => {
		render(<GoodCount id="egg" have={120} need={150} isMet={false} tip="Eggs" label="Eggs" />);

		expect(screen.getByText("150", { exact: false }).className).toContain("max-sm:text-[12px]");
	});

	it("shows its tip on keyboard focus, without reading it twice after its label", async () => {
		const user = userEvent.setup();
		render(<GoodCount {...egg} label={eggLabel} />);

		await user.tab();
		const tip = await screen.findByRole("tooltip", {}, { timeout: 2_000 });
		expect(tip.textContent).toBe("Missing 2 eggs");
		expect(screen.getByRole("button").getAttribute("aria-describedby") ?? "").toBe("");
		// A key press holds nothing: React Aria closes the tip, and focus alone shows it.
		await user.keyboard("{Enter}");
		expect(screen.queryByRole("tooltip")).toBeNull();
	});

	it("holds a tap's tip 3 s, a second tap starting the hold again, until blur (#1147)", async () => {
		// The clock still runs, so Testing Library's own waits end; the test moves it on past the hold.
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
		const user = userEvent.setup({ delay: null });
		render(<GoodCount {...egg} label={eggLabel} />);
		const tap = () => user.pointer({ keys: "[TouchA]", target: screen.getByRole("button") });
		const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

		await tap();
		await wait(2_900);
		expect(screen.getByRole("tooltip").textContent).toBe("Missing 2 eggs");
		await tap();
		await wait(2_900);
		expect(screen.queryByRole("tooltip")).not.toBeNull();
		await wait(100);
		expect(screen.queryByRole("tooltip")).toBeNull();
		// Blur ends a hold at once.
		await tap();
		await user.tab();
		expect(screen.queryByRole("tooltip")).toBeNull();
	});
});
