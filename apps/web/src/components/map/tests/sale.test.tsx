import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { currentContent, type Action, type FarmState } from "@sunny-pastures/sim";

import { clientSim as sim } from "@/client/sim";
import { FarmProvider } from "@/client/store/context";
import { createHeldStore, holdFarm, renderWithStore } from "@/client/store/tests/held";

import { FarmMap } from "../index";
import { createBuyCheck } from "../sale";
import { getLotTile } from "./press";

/** A farm map over the real sim: "Buy" applies the action it sends, as the store would. */
function SaleMap({
	start,
	onOpen,
	onBuy,
}: {
	start: FarmState;
	onOpen: () => void;
	onBuy?: (action: Action) => void;
}) {
	const [store] = useState(() => createHeldStore(start));
	const handleBuy = (action: Action) => {
		onBuy?.(action);
		const { predicted } = store.getState();
		const result = predicted === null ? null : sim.apply(predicted, action, 0);
		if (result?.ok === true) holdFarm(store, result.state);
	};
	return (
		<FarmProvider value={store}>
			<FarmMap onBuy={handleBuy} onOpen={onOpen} />
		</FarmProvider>
	);
}

function newFarm(coins: number): FarmState {
	return { ...sim.newFarm("farm-sale"), coins };
}

/** Renders a Level 2 farm with 500 coins and opens the offer on the lot called `name`. */
async function openOffer(
	name: string,
	onBuy: (action: Action) => void = vi.fn(),
): Promise<HTMLElement> {
	render(<SaleMap start={{ ...newFarm(500), xp: 10 }} onOpen={vi.fn()} onBuy={onBuy} />);
	await userEvent.click(getLotTile(new RegExp(`^Buy ${name}, `)));
	return screen.getByRole("dialog", { name });
}

/** Renders the same farm with the feed mill's lot focused, its focus visible as after a key. */
async function renderMillFocusedByKey(): Promise<HTMLElement> {
	render(<SaleMap start={{ ...newFarm(500), xp: 10 }} onOpen={vi.fn()} />);
	const lot = screen.getByRole("button", { name: /^Buy Feed mill, / });
	await userEvent.keyboard("{Tab}");
	act(() => {
		lot.focus();
	});
	expect(lot.hasAttribute("data-focus-visible")).toBe(true);
	return lot;
}

describe("createBuyCheck", () => {
	const { price } = currentContent.pens[0];
	const findRefusal = createBuyCheck({ type: "buyPen", pen: 0 });

	it("gives the sim's reason: too low a Level before too few coins, and null once buyable (#1346)", () => {
		expect(findRefusal(newFarm(0))).toEqual({ kind: "locked", level: 2 });
		expect(findRefusal({ ...newFarm(price - 1), xp: 10 })).toEqual({ kind: "coins", short: 1 });
		expect(findRefusal({ ...newFarm(price), xp: 10 })).toBeNull();
	});

	it("asks the sim again when a slice of the farm changes, never for its time alone (#1346)", () => {
		const attempt = vi.spyOn(sim, "attempt");
		const findOnce = createBuyCheck({ type: "buyPen", pen: 0 });
		const farm = newFarm(0);

		findOnce(farm);
		expect(findOnce({ ...farm, time: farm.time + 1000 })).toEqual({ kind: "locked", level: 2 });
		expect(attempt).toHaveBeenCalledTimes(1);

		expect(findOnce({ ...farm, xp: 10 })).toEqual({ kind: "coins", short: price });
		expect(attempt).toHaveBeenCalledTimes(2);
		attempt.mockRestore();
	});
});

describe("FarmMap lots for sale", () => {
	it("shows the name and price, no Level line, and buys the feed mill at Level 2 (#1052)", async () => {
		const popover = await openOffer("Feed mill");
		const { price } = currentContent.facilities[0];
		expect(popover.textContent).toContain(`Buy for ${String(price)} coins`);
		expect(popover.textContent).toContain("Makes chicken feed from wheat");
		expect(popover.textContent).not.toContain("Level");

		await userEvent.click(screen.getByRole("button", { name: /^Buy/ }));

		expect(screen.getByRole("button", { name: "Feed mill" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: /^Buy Feed mill, / })).toBeNull();
	});

	it("opens no offer on a lot whose Level isn't reached, and says which Level opens it (#1288)", async () => {
		render(<SaleMap start={newFarm(500)} onOpen={vi.fn()} />);

		await userEvent.click(getLotTile(/^Feed mill, for sale/));

		expect(screen.queryByRole("button", { name: /^Buy/ })).toBeNull();
		expect(screen.queryByRole("dialog", { name: "Feed mill" })).toBeNull();
		expect(screen.getByRole("status").textContent).toBe("Feed mill opens at Level 2");
	});

	it("disables Buy when the coins fall short and says how many are missing", async () => {
		const { price } = currentContent.pens[0];
		render(<SaleMap start={{ ...newFarm(price - 1), xp: 10 }} onOpen={vi.fn()} />);

		await userEvent.click(getLotTile(/^Buy Chicken pen, /));

		expect(screen.getByRole("button", { name: /^Buy/ }).hasAttribute("disabled")).toBe(true);
		expect(screen.getByText("You need 1 more coin. Deliver orders to earn them.")).toBeTruthy();
	});

	it("turns Buy on, and takes the reason away, once the farm has the coins (#1346)", async () => {
		const { price } = currentContent.pens[0];
		const store = createHeldStore({ ...newFarm(price - 12), xp: 10 });
		renderWithStore(<FarmMap onBuy={vi.fn()} onOpen={vi.fn()} />, store);
		await userEvent.click(getLotTile(/^Buy Chicken pen, /));
		const buy = screen.getByRole("button", { name: /^Buy/ });
		expect(buy.hasAttribute("disabled")).toBe(true);
		expect(screen.getByText("You need 12 more coins. Deliver orders to earn them.")).toBeTruthy();

		holdFarm(store, { ...newFarm(price), xp: 10 });

		expect(buy.hasAttribute("disabled")).toBe(false);
		expect(screen.queryByText(/^You need/)).toBeNull();
	});

	it("buys the chicken pen, and a bought lot calls onOpen with the lot", async () => {
		const onOpen = vi.fn();
		render(<SaleMap start={{ ...newFarm(500), xp: 10 }} onOpen={onOpen} />);

		await userEvent.click(getLotTile(/^Buy Chicken pen, /));
		await userEvent.click(screen.getByRole("button", { name: /^Buy/ }));
		await userEvent.click(getLotTile("Chicken pen"));

		expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ kind: "pen", index: 0 }));
	});

	it("shows what a pen makes, its feed and its product, as pictures and in words (#1288)", async () => {
		const popover = await openOffer("Chicken pen");

		expect(popover.textContent).toContain("Makes eggs from chicken feed");
		const pictures = [...popover.querySelectorAll("img")].map((img) => img.getAttribute("src"));
		expect(pictures).toEqual([
			"/sprites/placeholder/chicken-feed.svg",
			"/sprites/placeholder/icons/egg.svg",
		]);
	});

	it("sends the buy once on a double tap, and closes the offer (#1288)", async () => {
		const onBuy = vi.fn();
		await openOffer("Chicken pen", onBuy);

		await userEvent.dblClick(screen.getByRole("button", { name: /^Buy/ }));

		expect(onBuy).toHaveBeenCalledExactlyOnceWith({ type: "buyPen", pen: 0 });
		expect(screen.queryByRole("dialog", { name: "Chicken pen" })).toBeNull();
	});

	it("takes the lot's tag away while its offer shows, and back once it closes (#1288)", async () => {
		await openOffer("Chicken pen");
		const tag = () => document.querySelector('[data-price-tag="pen-0"]');

		expect(tag()).toBeNull();
		await userEvent.keyboard("{Escape}");
		expect(tag()).not.toBeNull();
	});

	it("gives Buy the focus when a key opens the offer, and closes it on Escape (#1288)", async () => {
		render(<SaleMap start={{ ...newFarm(500), xp: 10 }} onOpen={vi.fn()} />);
		const lot = screen.getByRole("button", { name: /^Buy Feed mill, / });

		act(() => {
			lot.focus();
		});
		await userEvent.keyboard("{Enter}");

		expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Buy/ }));
		await userEvent.keyboard("{Escape}");
		expect(screen.queryByRole("dialog", { name: "Feed mill" })).toBeNull();
	});

	it("leaves Buy unfocused when a pointer opens the offer, on a lot a key had focused (#1345)", async () => {
		await renderMillFocusedByKey();

		await userEvent.click(getLotTile(/^Buy Feed mill, /));

		const offer = screen.getByRole("dialog", { name: "Feed mill" });
		expect(offer.contains(document.activeElement)).toBe(true);
		expect(document.activeElement).not.toBe(screen.getByRole("button", { name: /^Buy/ }));
	});

	it("leaves Buy unfocused when a screen reader's press opens the offer, on a lot a key had focused (#1345)", async () => {
		const lot = await renderMillFocusedByKey();

		// A click with no pointer or key before it, as assistive tech sends one.
		act(() => {
			lot.click();
		});

		const offer = screen.getByRole("dialog", { name: "Feed mill" });
		// React Aria moves the focus once the page has settled after such a press.
		await waitFor(() => {
			expect(document.activeElement).toBe(offer);
		});
	});

	it("keeps the offer closed on a lot that was bought while it showed and is for sale again (#1345)", async () => {
		const start = { ...newFarm(500), xp: 10 };
		const bought = sim.apply(start, { type: "buyFacility", facility: 0 }, 0);
		if (!bought.ok) throw new Error(bought.reason);
		const store = createHeldStore(start);
		render(
			<FarmProvider value={store}>
				<FarmMap onBuy={vi.fn()} onOpen={vi.fn()} />
			</FarmProvider>,
		);
		await userEvent.click(getLotTile(/^Buy Feed mill, /));

		act(() => {
			holdFarm(store, bought.state);
		});
		act(() => {
			holdFarm(store, start);
		});

		expect(screen.queryByRole("dialog", { name: "Feed mill" })).toBeNull();
		expect(document.querySelector('[data-price-tag="facility-0"]')).not.toBeNull();
	});

	it("hands the focus to the bought lot after a Buy by keyboard (#1288)", async () => {
		render(<SaleMap start={{ ...newFarm(500), xp: 10 }} onOpen={vi.fn()} />);
		act(() => {
			screen.getByRole("button", { name: /^Buy Feed mill, / }).focus();
		});
		await userEvent.keyboard("{Enter}");

		await userEvent.keyboard("{Enter}");

		expect(document.activeElement).toBe(screen.getByRole("button", { name: "Feed mill" }));
	});

	it("pops the bought building in, 86% to full size over 240 ms (#1288)", async () => {
		const animate = vi.fn();
		Element.prototype.animate = animate;

		await openOffer("Chicken pen");
		expect(animate).not.toHaveBeenCalled();
		await userEvent.click(screen.getByRole("button", { name: /^Buy/ }));

		expect(animate).toHaveBeenCalledExactlyOnceWith(
			[
				{ scale: "0.86", opacity: 0.4 },
				{ scale: "1", opacity: 1 },
			],
			expect.objectContaining({ duration: 240 }),
		);
		Reflect.deleteProperty(Element.prototype, "animate");
	});

	it.each([
		["Cow pen", "pen", 1, 7],
		["Dairy", "facility", 2, 9],
	] as const)("buys the %s once a Level unlocks it (#859)", async (name, kind, index, level) => {
		const onOpen = vi.fn();
		render(
			<SaleMap
				start={{ ...newFarm(500), xp: currentContent.levels[level - 1]?.xp ?? 0 }}
				onOpen={onOpen}
			/>,
		);

		await userEvent.click(getLotTile(new RegExp(`^Buy ${name}, `)));
		expect(screen.getByRole("dialog", { name }).textContent).not.toContain("Level");
		await userEvent.click(screen.getByRole("button", { name: /^Buy/ }));
		await userEvent.click(getLotTile(name));

		expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ kind, index }));
	});
});
