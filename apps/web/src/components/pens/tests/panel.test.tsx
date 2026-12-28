import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { FarmState, Job, OwnedFacility, OwnedPen } from "@sunny-pastures/sim";

import { newEnvelope } from "@/client/store/tests/fakeApi";
import { createHeldStore, renderWithStore } from "@/client/store/tests/held";

import { PenDialog } from "../panel";

const start = 1_000_000;
const hungry = { status: "idle" } as const;
const mill = (jobs: readonly Job[] = []): OwnedFacility => ({
	tier: 1,
	jobs,
	lastRecipe: null,
	addOns: { loop: false, collector: false },
});
/** One chicken laying, its egg 80 s away, and two hungry. */
const pen: OwnedPen = {
	trough: 0,
	animals: [{ status: "producing", readyAt: start + 80_000 }, hungry, hungry],
	products: 0,
};

/** Opens pen `index`'s panel over a farm with the chicken pen and the mill, `changes` over it. */
function renderPanel(changes: Partial<FarmState>, index = 0) {
	const farm = newEnvelope(start).state;
	const store = createHeldStore({
		...farm,
		xp: 1700,
		pens: [pen, null],
		facilities: [mill(), null, null],
		silo: { wheat: 8 },
		...changes,
	});
	const onGoTo = vi.fn();
	const onUpgrade = vi.fn();
	const label = index === 0 ? "Chicken pen" : "Cow pen";
	renderWithStore(
		<PenDialog
			index={index}
			label={label}
			isOpen
			onOpenChange={vi.fn()}
			onGoTo={onGoTo}
			onUpgrade={onUpgrade}
		/>,
		store,
	);
	return { dialog: screen.getByRole("dialog", { name: label }), onGoTo, onUpgrade, store };
}

function readStops(dialog: HTMLElement) {
	const chain = within(dialog).getByRole("list", { name: "Where chicken feed comes from" });
	return within(chain)
		.getAllByRole("button")
		.map((stop) => ({ name: stop.getAttribute("aria-label"), isHeld: stop.dataset["held"] }));
}

describe("the pen's panel (#1263)", () => {
	it("shows the egg line, the chain with the feed ringed, the hint and no Feed button", () => {
		const { dialog } = renderPanel({ barn: { chickenFeed: 3 } });

		expect(within(dialog).getByText("Laying · next in 1 min 20 s")).toBeTruthy();
		expect(readStops(dialog)).toEqual([
			{ name: "Wheat: 8.", isHeld: "false" },
			{ name: "Feed mill. Go to the feed mill.", isHeld: "false" },
			{ name: "Chicken feed: 3. Feed!", isHeld: "true" },
		]);
		const hint = "2 chickens are hungry: drag the feed across them on the map.";
		expect(within(dialog).getByText(hint)).toBeTruthy();
		expect(within(dialog).queryByRole("button", { name: /^Feed$/ })).toBeNull();
	});

	it("short of feed, says so and its one red makes the feed at the mill", async () => {
		const user = userEvent.setup();
		const { dialog, onGoTo } = renderPanel({});

		expect(within(dialog).getByText("No chicken feed left.")).toBeTruthy();
		expect(readStops(dialog)[1]).toEqual({
			name: "Feed mill: Make feed. Go to the feed mill.",
			isHeld: "true",
		});
		const red = within(dialog).getByRole("button", { name: "Make chicken feed" });
		expect(red.getAttribute("data-variant")).toBe("primary");
		await user.click(red);
		await user.click(within(dialog).getByRole("button", { name: /^Feed mill/ }));
		expect(onGoTo.mock.calls).toEqual([[0], [0]]);
	});

	it("names the feed on its way, and the mill to buy", () => {
		const running: Job = { recipe: "chickenFeed", status: "running", readyAt: start + 46_000 };
		const { dialog } = renderPanel({ facilities: [mill([running]), null, null] });
		expect(within(dialog).getByRole("button", { name: /ready in 46 s/ })).toBeTruthy();
	});

	it("names the mill to buy when it isn't bought", () => {
		const { dialog } = renderPanel({ facilities: [null, null, null] });
		expect(within(dialog).getByRole("button", { name: "Buy the feed mill" })).toBeTruthy();
	});

	it("buys an upgrade, and prints the sim's reason beside one that's off", async () => {
		const user = userEvent.setup();
		const { dialog, store, onUpgrade } = renderPanel({ coins: 45 });

		await user.click(within(dialog).getByRole("button", { name: "Larger trough, 40 coins" }));
		expect(store.getState().predicted?.pens[0]?.troughCapacity).toBe(5);
		expect(onUpgrade.mock.calls).toEqual([["trough"]]);
		const add = within(dialog).getByRole("button", { name: "Add a chicken. Needs 45 more coins." });
		expect(add.getAttribute("aria-disabled")).toBe("true");
		expect(within(dialog).getByText("Needs 45 more coins.")).toBeTruthy();
		await user.click(add);
		expect(store.getState().predicted?.pens[0]?.animals).toHaveLength(3);
		expect(onUpgrade).toHaveBeenCalledOnce();
	});

	it("prints what each upgrade brings, with no tooltip to open (#1527)", () => {
		const { dialog } = renderPanel({ coins: 500 });

		expect(within(dialog).getByText("Holds 1 → 5 portions")).toBeTruthy();
		expect(within(dialog).getByText("Feeds them while you're away.")).toBeTruthy();
		expect(within(dialog).getByText("3 → 4 in the pen")).toBeTruthy();
		expect(within(dialog).queryByRole("button", { name: /^About/ })).toBeNull();
	});

	it.each([
		[{}, null],
		[{ trough: 2, troughCapacity: 5 }, "2 / 5"],
	])("meters what a larger trough stores, and not the first one (#1527): %o", (size, words) => {
		const { dialog } = renderPanel({ pens: [{ ...pen, ...size }, null] });

		const meter = within(dialog).queryByRole("meter", { name: "Trough" });
		expect(meter?.getAttribute("aria-valuetext") ?? null).toBe(words);
	});

	it.each([
		[{}, "The trough holds 1 portion of feed."],
		[{ troughCapacity: 5 }, "The trough holds 5 portions of feed."],
		[{ troughCapacity: 10 }, "The trough holds 10 portions of feed."],
	])("says how much the trough holds, as the map shows it (#1241): %o", (size, words) => {
		const { dialog } = renderPanel({ pens: [{ ...pen, ...size }, null] });

		expect(within(dialog).getByText(words)).toBeTruthy();
	});

	it("does the same for the cow pen, with its own feed", () => {
		const cows: OwnedPen = { trough: 0, animals: [hungry, hungry], products: 0 };
		const { dialog } = renderPanel({ pens: [null, cows], silo: { corn: 0 } }, 1);
		expect(within(dialog).getByText("No cow feed left.")).toBeTruthy();
		expect(within(dialog).getByRole("list", { name: "Where cow feed comes from" })).toBeTruthy();
		expect(within(dialog).getByRole("button", { name: /^Add a cow/ })).toBeTruthy();
	});
});
