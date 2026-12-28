import { act, fireEvent, screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { FarmState, OwnedFacility, OwnedPen } from "@sunny-pastures/sim";

import { selectStorage } from "@/client/store";
import { useFarmHarness } from "@/client/store/tests/clock";

import { renderLoadedFarm } from "../../Game/tests/loaded";
import { getLotTile } from "../../map/tests/press";
import { getScrim, stubSheetWidth } from "../../ui/tests/sheet";

const start = 1_000_000;

const harness = useFarmHarness(start);

const emptyPen: OwnedPen = {
	trough: 0,
	animals: [{ status: "idle" }, { status: "idle" }, { status: "idle" }],
	products: 0,
};

const mill: OwnedFacility = {
	tier: 1,
	jobs: [],
	lastRecipe: null,
	addOns: { loop: false, collector: false },
};

// jsdom has no pointer capture; the map asks for it once a press becomes a drag.
beforeAll(() => {
	HTMLElement.prototype.setPointerCapture = vi.fn();
});

afterEach(() => {
	vi.unstubAllGlobals();
	// The Level last seen stays in localStorage; a later test at a higher one would open the level-up.
	localStorage.clear();
});

/** A farm with the chicken pen bought and no feed in the barn, `changes` over a new farm. */
function renderFarm(changes: Partial<FarmState>) {
	return renderLoadedFarm(harness, start, { pens: [emptyPen], ...changes });
}

/** Closes the open popover by its close button and runs its exit frames, so the map is back. */
async function closePopover(user: ReturnType<typeof userEvent.setup>, name: string) {
	await user.click(screen.getByRole("button", { name: `Close ${name}` }));
	act(() => {
		vi.advanceTimersByTime(500);
	});
}

function isOff(popover: HTMLElement, name: RegExp | string): boolean {
	return within(popover).getByRole("button", { name }).getAttribute("aria-disabled") === "true";
}

/** The words of an upgrade's row, and whether it has a button to buy it with. */
function readRow(popover: HTMLElement, name: string) {
	const row = within(popover).getByRole("group", { name });
	return { words: row.textContent, hasButton: within(row).queryByRole("button") !== null };
}

async function openPopover(user: ReturnType<typeof userEvent.setup>) {
	await user.click(getLotTile(/^Chicken pen/));
	return screen.getByRole("dialog", { name: "Chicken pen" });
}

/** The map's moving content, whose transform is the camera. */
function readCamera(): HTMLElement | null {
	return document.querySelector<HTMLElement>("[style*='--map-zoom']");
}

/** A finger's or a mouse's press at `x`. */
const pressAt = (x: number) => ({ pointerId: 1, isPrimary: true, clientX: x, clientY: 100 });

/** Presses `target` and lets go in place. */
function press(target: Element) {
	fireEvent.pointerDown(target, pressAt(100));
	fireEvent.pointerUp(target, pressAt(100));
	fireEvent.click(target);
}

/** Drags 40 px over `target`; a mouse's click follows the release, as a browser sends it. */
function drag(target: Element) {
	fireEvent.pointerDown(target, pressAt(100));
	fireEvent.pointerMove(target, pressAt(140));
	fireEvent.pointerUp(target, pressAt(140));
	fireEvent.click(target);
}

/** The map itself, where no lot stands: its grass takes no pointer. */
const getGrass = () => screen.getByRole("group", { name: "Farm map", hidden: true });

/** Taps the feed bubble named `bubble` on the map, lands its feed, and returns the action sent. */
async function feedOnMap(user: ReturnType<typeof userEvent.setup>, bubble: RegExp) {
	await user.click(screen.getByRole("button", { name: bubble }));
	act(() => {
		vi.advanceTimersByTime(2000);
	});
	return harness.fake.sends[0]?.request.action;
}

describe("PenPopover", () => {
	it("opens on a press on the pen: the egg line, the chain and the hint, with no Feed", async () => {
		const pen: OwnedPen = {
			trough: 0,
			animals: [
				{ status: "producing", readyAt: start + 90_000 },
				{ status: "producing", readyAt: start + 150_000 },
				{ status: "idle" },
			],
			products: 2,
		};
		const user = await renderFarm({ pens: [pen], barn: { chickenFeed: 2 } });

		const popover = await openPopover(user);

		expect(within(popover).getByText("Laying · next in 1 min 30 s")).toBeTruthy();
		expect(
			within(popover).getByRole("list", { name: "Where chicken feed comes from" }),
		).toBeTruthy();
		const hint = "1 chicken is hungry: drag the feed across them on the map.";
		expect(within(popover).getByText(hint)).toBeTruthy();
		const feed = within(popover).getByRole("button", { name: "Chicken feed: 2. Feed!" });
		expect(feed.getAttribute("data-held")).toBe("true");
		expect(within(popover).getByRole("button", { name: "Wheat: 0." })).toBeTruthy();
		// Feeding stays on the map, and collecting is the map token's (#1054).
		expect(within(popover).queryByRole("button", { name: /^Feed$/ })).toBeNull();
		expect(within(popover).queryByRole("button", { name: /^Collect/ })).toBeNull();
		const token = { hidden: true, name: "Collect 2 eggs from the chicken pen" } as const;
		expect(screen.getByRole("button", token)).toBeTruthy();
	});

	it("opens on a press on a fed animal, while a hungry one is fed instead", async () => {
		const pen: OwnedPen = {
			trough: 0,
			animals: [{ status: "producing", readyAt: start + 90_000 }, { status: "idle" }],
			products: 0,
		};
		const user = await renderFarm({ pens: [pen], barn: { chickenFeed: 2 } });

		await user.click(screen.getByRole("button", { name: /^Chicken 2: hungry/ }));
		act(() => {
			vi.advanceTimersByTime(2000);
		});
		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "feed", pen: 0 });
		expect(screen.queryByRole("dialog", { name: "Chicken pen" })).toBeNull();

		await user.click(screen.getByRole("button", { name: /^Chicken 1: laying/ }));
		expect(screen.getByRole("dialog", { name: "Chicken pen" })).toBeTruthy();
		expect(harness.fake.sends).toHaveLength(1);
	});

	it("opens nothing as a drag from a hungry animal ends on it, now fed", async () => {
		const pen: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
		await renderFarm({ pens: [pen], barn: { chickenFeed: 2 } });
		document.elementFromPoint = () => null;
		const chicken = screen.getByRole("button", { name: /^Chicken 1: hungry/ });
		const at = (x: number) => ({ pointerId: 1, pointerType: "mouse", clientX: x, clientY: 0 });
		fireEvent.pointerDown(chicken, at(0));
		fireEvent.pointerMove(chicken, { ...at(20), buttons: 1 });
		fireEvent.pointerUp(chicken, at(20));
		fireEvent.click(chicken, at(20));

		expect(screen.getByRole("button", { name: /^Chicken 1: laying/ })).toBeTruthy();
		expect(screen.queryByRole("dialog", { name: "Chicken pen" })).toBeNull();
	});

	it("opens on a press on its badge", async () => {
		const pen: OwnedPen = {
			trough: 0,
			animals: [{ status: "producing", readyAt: start + 90_000 }],
			products: 0,
		};
		await renderFarm({ pens: [pen] });
		const badge = document.querySelector("[data-pen-badge]");
		if (badge === null) throw new Error("The pen has no badge.");

		fireEvent.click(badge);

		expect(screen.getByRole("dialog", { name: "Chicken pen" })).toBeTruthy();
		expect(harness.fake.sends).toHaveLength(0);
	});

	it("glides the pen into view on a phone, and back as the popover closes", async () => {
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: true,
			media: query,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		}));
		const user = await renderFarm({});
		const camera = readCamera();
		const from = camera?.style.transform;

		await openPopover(user);
		expect(camera?.style.transform).not.toBe(from);
		await closePopover(user, "Chicken pen");
		expect(camera?.style.transform).toBe(from);
	});

	it("stands its panel by the pen on a desktop (#1359)", async () => {
		const user = await renderFarm({});

		const panel = (await openPopover(user)).parentElement;

		expect(panel?.style.getPropertyValue("--beside-left")).toBe("16px");
	});

	it("lets a drag beside its panel pan the map on a desktop, and a tap on the grass close it (#1359)", async () => {
		await openPopover(await renderFarm({}));
		const from = readCamera()?.style.transform;

		drag(getGrass());
		expect(readCamera()?.style.transform).not.toBe(from);
		expect(screen.getByRole("dialog", { name: "Chicken pen" })).toBeTruthy();

		press(getGrass());
		act(() => {
			vi.advanceTimersByTime(500);
		});
		expect(screen.queryByRole("dialog", { name: "Chicken pen" })).toBeNull();
	});

	it("keeps the map still under a drag beside a phone's sheet, which closes it (#1359)", async () => {
		stubSheetWidth();
		await openPopover(await renderFarm({}));
		const from = readCamera()?.style.transform;

		drag(getScrim());
		act(() => {
			vi.advanceTimersByTime(500);
		});

		expect(readCamera()?.style.transform).toBe(from);
		expect(screen.queryByRole("dialog", { name: "Chicken pen" })).toBeNull();
	});

	it("leaves the map where it is on a desktop", async () => {
		const user = await renderFarm({});
		const from = readCamera()?.style.transform;

		await openPopover(user);

		expect(readCamera()?.style.transform).toBe(from);
	});

	it("short of feed, its one red opens the feed mill's panel and the map glides there", async () => {
		const user = await renderFarm({ facilities: [mill] });
		const camera = readCamera();
		const from = camera?.style.transform;
		const popover = await openPopover(user);

		expect(within(popover).getByText("No chicken feed left.")).toBeTruthy();
		const red = within(popover).getByRole("button", { name: "Make chicken feed" });
		expect(red.getAttribute("data-variant")).toBe("primary");
		await user.click(red);

		expect(screen.getByRole("dialog", { name: "Feed mill" })).toBeTruthy();
		expect(screen.queryByRole("dialog", { name: "Chicken pen" })).toBeNull();
		expect(camera?.className).toContain("transition-transform");
		expect(camera?.style.transform).not.toBe(from);
		await closePopover(user, "Feed mill");
		expect(camera?.style.transform).toBe(from);
	});

	it("glides nowhere as the mill's panel closes, once the player has moved the map", async () => {
		const user = await renderFarm({ facilities: [mill] });
		await openPopover(user);
		await user.click(screen.getByRole("button", { name: "Make chicken feed" }));
		drag(getGrass());
		const moved = readCamera()?.style.transform;

		press(getGrass());

		expect(screen.queryByRole("dialog", { name: "Feed mill" })).toBeNull();
		expect(readCamera()?.style.transform).toBe(moved);
	});

	it("glides back to where the player started, past a second pen on a phone on its side", async () => {
		// Wide enough for a card beside its pen, and still a phone, so each pen glides into view.
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: query.includes("coarse"),
			media: query,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		}));
		const user = await renderFarm({ pens: [emptyPen, emptyPen] });
		const from = readCamera()?.style.transform;
		await openPopover(user);
		const cows = document.querySelector('[data-pen="1"] [data-lot-tile]');
		if (cows === null) throw new Error("The cow pen isn't drawn.");
		press(cows);
		expect(screen.getByRole("dialog", { name: "Cow pen" })).toBeTruthy();
		expect(readCamera()?.style.transform).not.toBe(from);

		await closePopover(user, "Cow pen");

		expect(readCamera()?.style.transform).toBe(from);
	});

	it("stays put as a press opens another building's panel from the mill's", async () => {
		const user = await renderFarm({ facilities: [mill, mill] });
		await openPopover(user);
		await user.click(screen.getByRole("button", { name: "Make chicken feed" }));
		const glided = readCamera()?.style.transform;
		const bakery = screen
			.getByRole("button", { name: /^Bakery/, hidden: true })
			.querySelector("[data-lot-tile]");
		if (bakery === null) throw new Error("The bakery isn't drawn.");

		press(bakery);

		expect(readCamera()?.style.transform).toBe(glided);
	});

	it("opens the feed mill's panel from the chain's mill stop too", async () => {
		const user = await renderFarm({ facilities: [mill], barn: { chickenFeed: 1 } });
		const popover = await openPopover(user);

		await user.click(within(popover).getByRole("button", { name: /^Feed mill/ }));

		expect(screen.getByRole("dialog", { name: "Feed mill" })).toBeTruthy();
		expect(screen.queryByRole("dialog", { name: "Chicken pen" })).toBeNull();
		expect(harness.fake.sends).toHaveLength(0);
	});

	it("feeds on the map, lays an egg after the production time, and collect puts it in the barn", async () => {
		const user = await renderFarm({ barn: { chickenFeed: 1 } });

		expect(await feedOnMap(user, /^Feed the chickens: 1 chicken feed/)).toEqual({
			type: "feed",
			pen: 0,
		});
		const popover = await openPopover(user);
		expect(within(popover).getByText("Laying · next in 2 min 58 s")).toBeTruthy();

		act(() => {
			vi.advanceTimersByTime(180_000);
		});
		await closePopover(user, "Chicken pen");

		// One tap on the map's token collects, with no popover (#1054).
		const waiting = screen.getByRole("button", { name: "Collect 1 egg from the chicken pen" });
		expect(readPictures(waiting)).toEqual(["egg-basket"]);
		await user.click(waiting);
		expect(selectStorage(harness.store.getState())?.barn.goods["egg"]).toBe(1);
		// The token pops as the eggs leave it, and the egg's picture and "+1" rise at the pen (#1133).
		const token = screen.getByRole("button", { name: /^Collect 1 egg/ });
		expect(token.getAttribute("data-motion")).toBe("pop");
		expect(readRisingGoods()).toEqual({ words: "+1", pictures: ["egg"] });
		expect(harness.store.getState().predicted?.pens[0]?.products).toBe(0);
	});

	it("says one chicken is hungry, not one chickens, for a pen of one", async () => {
		const one: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
		const user = await renderFarm({ pens: [one], barn: { chickenFeed: 1 } });

		const popover = await openPopover(user);

		const hint = "1 chicken is hungry: drag the feed across them on the map.";
		expect(within(popover).getByText(hint)).toBeTruthy();
		expect(within(popover).getByText("No eggs on the way")).toBeTruthy();
		// The feed is on the map: the bubble over the trough.
		const bubble = { hidden: true, name: /^Feed the chickens: 1 chicken feed/ } as const;
		expect(screen.getByRole("button", bubble)).toBeTruthy();
	});

	it("buys a larger trough, and the next step's price follows (MUST-06.3)", async () => {
		const user = await renderFarm({ coins: 120 });
		const popover = await openPopover(user);

		await user.click(within(popover).getByRole("button", { name: "Larger trough, 40 coins" }));

		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "upgradeTrough", pen: 0 });
		expect(harness.store.getState().predicted?.pens[0]?.troughCapacity).toBe(5);
		expect(isOff(popover, "Larger trough, 80 coins")).toBe(false);
	});

	it("adds a chicken (MUST-06.3)", async () => {
		const user = await renderFarm({ coins: 100, barn: { chickenFeed: 1 } });
		const popover = await openPopover(user);

		await user.click(within(popover).getByRole("button", { name: "Add a chicken, 50 coins" }));

		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "addAnimal", pen: 0 });
		const hint = "4 chickens are hungry: drag the feed across them on the map.";
		expect(within(popover).getByText(hint)).toBeTruthy();
	});

	it("has no button at the pen's maximum, and says it is full", async () => {
		const idle = { status: "idle" } as const;
		const maxed: OwnedPen = {
			trough: 0,
			troughCapacity: 10,
			animals: [idle, idle, idle, idle, idle],
			products: 0,
		};
		const user = await renderFarm({ pens: [maxed], coins: 500 });
		const popover = await openPopover(user);

		const trough = readRow(popover, "Trough");
		expect(trough.words).toContain("Holds 10 portions");
		expect(trough.words).toContain("Largest");
		expect(trough.hasButton).toBe(false);
		const chickens = readRow(popover, "Chickens");
		expect(chickens.words).toContain("5 in the pen");
		expect(chickens.words).toContain("Full pen");
		expect(chickens.hasButton).toBe(false);
		expect(within(popover).queryByText(/chickenPen/)).toBeNull();
	});
});

describe("PenPopover, the cow pen (#859)", () => {
	it("names the cows, their milk and their feed; feeds on the map and collects the milk", async () => {
		const cows: OwnedPen = {
			trough: 0,
			animals: [{ status: "idle" }, { status: "idle" }],
			products: 0,
		};
		const user = await renderFarm({ pens: [null, cows], barn: { cowFeed: 1 } });
		await user.click(getLotTile(/^Cow pen/));
		const popover = screen.getByRole("dialog", { name: "Cow pen" });
		expect(within(popover).getByText("No milk on the way")).toBeTruthy();
		expect(within(popover).getByRole("list", { name: "Where cow feed comes from" })).toBeTruthy();
		const hint = "2 cows are hungry: drag the feed across them on the map.";
		expect(within(popover).getByText(hint)).toBeTruthy();
		await closePopover(user, "Cow pen");

		expect(await feedOnMap(user, /^Feed the cows: 1 cow feed/)).toEqual({ type: "feed", pen: 1 });
		act(() => {
			vi.advanceTimersByTime(300_000);
		});

		const waiting = screen.getByRole("button", { name: "Collect 1 milk from the cow pen" });
		expect(readPictures(waiting)).toEqual(["milk-pail"]);
		await user.click(waiting);
		expect(selectStorage(harness.store.getState())?.barn.goods["milk"]).toBe(1);
		expect(readRisingGoods()).toEqual({ words: "+1", pictures: ["milk"] });
	});

	const idle = { status: "idle" } as const;
	const cows: OwnedPen = { trough: 0, animals: [idle, idle], products: 0 };

	it("offers a larger trough and a third cow, each with its price or Level (#1502)", async () => {
		const user = await renderFarm({ pens: [null, cows], xp: 270, coins: 500 });
		await user.click(getLotTile(/^Cow pen/));
		const popover = screen.getByRole("dialog", { name: "Cow pen" });
		expect(isOff(popover, "Larger trough, 100 coins")).toBe(false);
		expect(readRow(popover, "Cows").hasButton).toBe(false);
		expect(within(popover).getByText("Level 14")).toBeTruthy();

		await user.click(within(popover).getByRole("button", { name: "Larger trough, 100 coins" }));

		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "upgradeTrough", pen: 1 });
		expect(harness.store.getState().predicted?.pens[1]?.troughCapacity).toBe(3);
	});

	it("adds a third cow at Level 14, the pen's last (#1502)", async () => {
		const user = await renderFarm({ pens: [null, cows], xp: 1300, coins: 200 });
		await user.click(getLotTile(/^Cow pen/));
		const popover = screen.getByRole("dialog", { name: "Cow pen" });

		await user.click(within(popover).getByRole("button", { name: "Add a cow, 130 coins" }));

		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "addAnimal", pen: 1 });
		expect(harness.store.getState().predicted?.pens[1]?.animals).toHaveLength(3);
		expect(readRow(popover, "Cows").words).toContain("Full pen");
		// The button went with the last step; a keyboard keeps its place in the panel.
		expect(document.activeElement).toBe(within(popover).getByRole("group", { name: "Cows" }));
	});
});

/** The words and pictures rising off the board, with each picture's sprite name. */
function readRisingGoods(): { words: string; pictures: readonly string[] } {
	const rising = document.querySelector('[data-tone="plain"]');
	return { words: rising?.textContent ?? "", pictures: readPictures(rising) };
}

/** The sprite name of each picture in `element`: a goods token on the map, or the rising goods. */
function readPictures(element: Element | null): readonly string[] {
	const pictures = [...(element?.querySelectorAll("img") ?? [])];
	return pictures.map((picture) => /([\w-]+)\.svg$/.exec(picture.src)?.[1] ?? "");
}

// Last in the file: a farm below the others' top Level would show them the level-up dialog, since the
// Level last shown is kept in localStorage (#607).
describe("PenPopover, below the upgrades' Levels (#862)", () => {
	it("shows both upgrades locked, with the Level that unlocks each and the sim's reason (#862)", async () => {
		const user = await renderFarm({ xp: 30 });
		const popover = await openPopover(user);

		expect(readRow(popover, "Trough").words).toContain("Unlocks at Level 4.");
		expect(readRow(popover, "Trough").hasButton).toBe(false);
		expect(readRow(popover, "Chickens").words).toContain("Unlocks at Level 6.");
		expect(within(popover).getByText("Level 4")).toBeTruthy();
		expect(within(popover).getByText("Level 6")).toBeTruthy();
	});
});
