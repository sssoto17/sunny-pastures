import { act, screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { FarmState, OwnedPen } from "@sunny-pastures/sim";

import { selectStorage } from "@/client/store";
import { useFarmHarness } from "@/client/store/tests/clock";

import { renderLoadedFarm } from "../../Game/tests/loaded";
import { getLotTile } from "../../map/tests/press";

const start = 1_000_000;

const harness = useFarmHarness(start);

const emptyPen: OwnedPen = {
	trough: 0,
	animals: [{ status: "idle" }, { status: "idle" }, { status: "idle" }],
	products: 0,
};

/** A farm with the chicken pen bought and no feed in the barn, `changes` over a new farm. */
function renderFarm(changes: Partial<FarmState>) {
	return renderLoadedFarm(harness, start, { pens: [emptyPen], ...changes });
}

/** Closes the open popover by its close button and runs its exit frames, so the map is back. */
async function closePopover(user: ReturnType<typeof userEvent.setup>, name: string) {
	await user.click(screen.getByRole("button", { name: `Close ${name}` }));
	act(() => {
		vi.advanceTimersByTime(100);
	});
}

function isOff(popover: HTMLElement, name: string): boolean {
	return within(popover).getByRole("button", { name }).hasAttribute("disabled");
}

function readVariant(popover: HTMLElement, name: string): string | null {
	return within(popover).getByRole("button", { name }).getAttribute("data-variant");
}

async function openPopover(user: ReturnType<typeof userEvent.setup>) {
	await user.click(getLotTile(/^Chicken pen/));
	return screen.getByRole("dialog", { name: "Chicken pen" });
}

describe("PenPopover", () => {
	it("shows the chickens, the trough, the next egg's time left and the eggs waiting", async () => {
		const pen: OwnedPen = {
			trough: 0,
			animals: [
				{ status: "producing", readyAt: start + 90_000 },
				{ status: "producing", readyAt: start + 150_000 },
				{ status: "idle" },
			],
			products: 2,
		};
		const user = await renderFarm({ pens: [pen] });

		const popover = await openPopover(user);

		expect(within(popover).getByText("3 chickens, 1 waiting for feed")).toBeTruthy();
		expect(within(popover).getByRole("meter", { name: "Trough" })).toBeTruthy();
		expect(within(popover).getByText("0 of 1 portions")).toBeTruthy();
		expect(within(popover).getByText("Next egg in 1 min 30 s.")).toBeTruthy();
		expect(within(popover).getByText("Eggs waiting: 2")).toBeTruthy();
	});

	it("disables Feed with the sim's reason when the barn holds no feed", async () => {
		const user = await renderFarm({});
		const popover = await openPopover(user);
		expect(isOff(popover, "Feed")).toBe(true);
		expect(within(popover).getByText("Needs 1 chicken feed from the feed mill.")).toBeTruthy();
		// Collecting is the map token's (#1054), so the popover holds no Collect to disable.
		expect(within(popover).queryByRole("button", { name: /^Collect/ })).toBeNull();
		expect(harness.fake.sends).toHaveLength(0);
	});

	it("says one chicken, not one chickens, for a pen of one", async () => {
		const one: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
		const user = await renderFarm({ pens: [one] });

		const popover = await openPopover(user);

		expect(within(popover).getByText("1 chicken, 1 waiting for feed")).toBeTruthy();
	});

	it("says the trough is full when it is", async () => {
		const full: OwnedPen = {
			trough: 1,
			animals: [{ status: "idle" }],
			products: 0,
		};
		const user = await renderFarm({ pens: [full], barn: { chickenFeed: 2 } });

		const popover = await openPopover(user);

		expect(isOff(popover, "Feed")).toBe(true);
		expect(within(popover).getByText("The trough is full.")).toBeTruthy();
	});

	it("feeds, lays an egg after the production time, and collect puts it in the barn", async () => {
		const user = await renderFarm({ barn: { chickenFeed: 1 } });
		const popover = await openPopover(user);

		await user.click(within(popover).getByRole("button", { name: "Feed" }));
		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "feed", pen: 0 });
		expect(within(popover).getByText("Next egg in 3 min.")).toBeTruthy();

		act(() => {
			vi.advanceTimersByTime(180_000);
		});
		expect(within(popover).getByText("Eggs waiting: 1")).toBeTruthy();
		await closePopover(user, "Chicken pen");

		// One tap on the map's token collects, with no popover (#1054).
		await user.click(screen.getByRole("button", { name: "Collect 1 egg from the chicken pen" }));
		expect(selectStorage(harness.store.getState())?.barn.goods["egg"]).toBe(1);
		// The token pops as the eggs leave it, and the egg's picture and "+1" rise at the pen (#1133).
		const token = screen.getByRole("button", { name: /^Collect 1 egg/ });
		expect(token.getAttribute("data-motion")).toBe("pop");
		expect(readRisingGoods()).toEqual({ words: "+1", pictures: ["egg"] });
		expect(harness.store.getState().predicted?.pens[0]?.products).toBe(0);
	});

	it("has no Collect while eggs wait: the map's token collects them (#1054)", async () => {
		const laid: OwnedPen = { ...emptyPen, products: 2 };
		const user = await renderFarm({ pens: [laid], barn: { chickenFeed: 1 } });
		const popover = await openPopover(user);

		expect(within(popover).queryByRole("button", { name: /^Collect/ })).toBeNull();
		expect(within(popover).getByText("Eggs waiting: 2")).toBeTruthy();
		const token = { hidden: true, name: "Collect 2 eggs from the chicken pen" } as const;
		expect(screen.getByRole("button", token)).toBeTruthy();
		expect(readVariant(popover, "Feed")).toBe("primary");
	});

	it("makes Feed primary when no eggs wait and the barn holds feed", async () => {
		const user = await renderFarm({ barn: { chickenFeed: 1 } });
		const popover = await openPopover(user);

		expect(readVariant(popover, "Feed")).toBe("primary");
	});

	it("keeps Feed primary, disabled and faded, when there are no eggs and no feed (#1051)", async () => {
		const user = await renderFarm({});
		const popover = await openPopover(user);

		const feed = within(popover).getByRole("button", { name: "Feed" });
		expect(feed.hasAttribute("disabled")).toBe(true);
		expect(readVariant(popover, "Feed")).toBe("primary");
	});

	it("buys a larger trough, and the meter and the next step's price follow (MUST-06.3)", async () => {
		const user = await renderFarm({ coins: 120 });
		const popover = await openPopover(user);

		await user.click(within(popover).getByRole("button", { name: "Larger trough, 40 coins" }));

		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "upgradeTrough", pen: 0 });
		expect(within(popover).getByText("0 of 2 portions")).toBeTruthy();
		expect(isOff(popover, "Larger trough, 80 coins")).toBe(false);
	});

	it("adds a chicken (MUST-06.3)", async () => {
		const user = await renderFarm({ coins: 100 });
		const popover = await openPopover(user);

		await user.click(within(popover).getByRole("button", { name: "Add a chicken, 50 coins" }));

		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "addAnimal", pen: 0 });
		expect(within(popover).getByText("4 chickens, 4 waiting for feed")).toBeTruthy();
	});

	it("names no price at the pen's maximum, and says why", async () => {
		const idle = { status: "idle" } as const;
		const maxed: OwnedPen = {
			trough: 0,
			troughCapacity: 3,
			animals: [idle, idle, idle, idle, idle],
			products: 0,
		};
		const user = await renderFarm({ pens: [maxed], coins: 500 });
		const popover = await openPopover(user);

		expect(isOff(popover, "Larger trough")).toBe(true);
		expect(isOff(popover, "Add a chicken")).toBe(true);
		expect(within(popover).getAllByText("No more to buy.")).toHaveLength(2);
		expect(within(popover).queryByText(/chickenPen/)).toBeNull();
	});
});

describe("PenPopover, the cow pen (#859)", () => {
	it("names the cows and their milk, feeds, and collects the milk into the barn", async () => {
		const cows: OwnedPen = {
			trough: 0,
			animals: [{ status: "idle" }, { status: "idle" }],
			products: 0,
		};
		const user = await renderFarm({ pens: [null, cows], barn: { cowFeed: 1 } });
		await user.click(getLotTile(/^Cow pen/));
		const popover = screen.getByRole("dialog", { name: "Cow pen" });
		expect(within(popover).getByText("2 cows, 2 waiting for feed")).toBeTruthy();
		expect(within(popover).getByText("No milk is coming.")).toBeTruthy();

		await user.click(within(popover).getByRole("button", { name: "Feed" }));
		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "feed", pen: 1 });
		expect(within(popover).getByText("Next milk in 5 min.")).toBeTruthy();

		act(() => {
			vi.advanceTimersByTime(300_000);
		});
		expect(within(popover).getByText("Milk waiting: 1")).toBeTruthy();
		await closePopover(user, "Cow pen");

		await user.click(screen.getByRole("button", { name: "Collect 1 milk from the cow pen" }));
		expect(selectStorage(harness.store.getState())?.barn.goods["milk"]).toBe(1);
		expect(readRisingGoods()).toEqual({ words: "+1", pictures: ["milk"] });
	});
});

/** The words and pictures rising off the board, with each picture's sprite name. */
function readRisingGoods(): { words: string; pictures: readonly string[] } {
	const rising = document.querySelector('[data-tone="plain"]');
	const pictures = [...(rising?.querySelectorAll("img") ?? [])];
	return {
		words: rising?.textContent ?? "",
		pictures: pictures.map((picture) => /([\w-]+)\.svg$/.exec(picture.src)?.[1] ?? ""),
	};
}

// Last in the file: a farm below the others' Level 5 would show them the level-up dialog, since the
// Level last shown is kept in localStorage (#607).
describe("PenPopover, below the upgrades' Levels (#862)", () => {
	it("shows both upgrades with their prices, off with the sim's reasons while locked (#862)", async () => {
		const user = await renderFarm({ xp: 10 });
		const popover = await openPopover(user);

		expect(isOff(popover, "Larger trough, 40 coins")).toBe(true);
		expect(isOff(popover, "Add a chicken, 50 coins")).toBe(true);
		expect(within(popover).getByText("Unlocks at Level 3.")).toBeTruthy();
		expect(within(popover).getByText("Unlocks at Level 4.")).toBeTruthy();
	});
});
