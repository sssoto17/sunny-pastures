import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { currentRulesVersion, type FarmState } from "@sunny-pastures/sim";

import type { Api } from "@/client/api";
import { artUrl } from "@/client/art/tests/artUrl";
import { stubRefusingStorage } from "@/client/mark/tests/storage";
import { clientSim as sim } from "@/client/sim";
import { createFarmStore } from "@/client/store";
import { FarmProvider } from "@/client/store/context";
import { createFakeApi } from "@/client/store/tests/fakeApi";
import { holdFarm, renderWithStore } from "@/client/store/tests/held";
import { LayoutProvider, useHudInset } from "@/components/layout";
import { GoodPicture, ToastRegion } from "@/components/ui";
import { listGoods, phraseRefusal } from "@/components/words";

import { Hud } from "../index";

const newFarm = sim.newFarm("farm-hud");
/** What the next load answers with: a new farm, or the farm `changeFarm` made. */
let nextFarm: FarmState = newFarm;

const api: Api = {
	loadFarm: () =>
		Promise.resolve({
			ok: true,
			farm: { seq: 0, at: 1_000, state: nextFarm, rulesVersion: currentRulesVersion },
			name: "Clover",
		}),
	sendAction: () => Promise.reject(new Error("The HUD sends nothing.")),
	setName: () => Promise.reject(new Error("The HUD names no one.")),
};

/** A store that has loaded a new farm, at 1 s. */
async function loadStore() {
	nextFarm = newFarm;
	const store = createFarmStore({ api });
	await store.getState().load();
	store.getState().stop();
	return store;
}

type FarmStoreApi = Awaited<ReturnType<typeof loadStore>>;

/** Renders the HUD on a farm changed by `change` and opens Storage. */
async function openStorage(change: Partial<FarmState>) {
	const user = userEvent.setup();
	const store = await loadStore();
	renderWithStore(<Hud />, store);
	await changeFarm(store, change);
	await user.click(screen.getByRole("button", { name: "Storage" }));
	return { user, dialog: screen.getByRole("dialog", { name: "Storage" }) };
}

/** Replaces part of the predicted farm, as a confirmed answer would: the store loads it. */
async function changeFarm(store: FarmStoreApi, change: Partial<FarmState>) {
	const { predicted } = store.getState();
	if (predicted === null) throw new Error("The store has no farm.");

	nextFarm = { ...predicted, ...change };
	await act(async () => {
		await store.getState().load();
		store.getState().stop();
	});
}

/** Shows the HUD's inset the layout context holds, as the map reads it. */
function ShowInset() {
	const inset = useHudInset();
	return (
		<p>
			{inset === null
				? "no inset"
				: `inset ${[inset.top, inset.right, inset.bottom, inset.left].join(" ")}`}
		</p>
	);
}

/** Renders the HUD on a new farm under the layout context `Game` provides, beside its reader. */
async function renderHudWithLayout() {
	renderWithStore(
		<LayoutProvider>
			<Hud />
			<ShowInset />
		</LayoutProvider>,
		await loadStore(),
	);
}

/** Gives the HUD's measured box `box`, as a laid-out page has; jsdom lays out nothing. */
function layOutHud(box: { top: number; right: number; bottom: number; left: number }) {
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
		DOMRect.fromRect({
			x: box.left,
			y: box.top,
			width: window.innerWidth - box.left - box.right,
			height: window.innerHeight - box.top - box.bottom,
		}),
	);
}

/** The whole player panel, avatar and XP meter, around the meter's button. */
function findPanel(meter: HTMLElement): HTMLElement {
	const panel = meter.closest<HTMLElement>("[data-player-panel]");
	if (panel === null) throw new Error("The player panel isn't drawn.");

	return panel;
}

describe("Hud", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it("shows nothing until the farm loads", () => {
		renderWithStore(<Hud />, createFarmStore({ api }));

		expect(screen.queryByRole("region", { name: "Farm status" })).toBeNull();
	});

	it("publishes how far in the map's box starts from each edge, to the layout context only (#1177)", async () => {
		layOutHud({ top: 84, right: 0, bottom: 88, left: 0 });
		await renderHudWithLayout();

		expect(screen.getByText("inset 84 0 88 0")).toBeTruthy();
		expect(document.documentElement.getAttribute("style")).toBeNull();
	});

	it("publishes the box again when the window resizes, as a phone turns on its side", async () => {
		layOutHud({ top: 84, right: 0, bottom: 88, left: 0 });
		await renderHudWithLayout();

		layOutHud({ top: 75.6, right: 76, bottom: 0, left: 0 });
		act(() => {
			window.dispatchEvent(new Event("resize"));
		});

		expect(screen.getByText("inset 76 76 0 0")).toBeTruthy();
	});

	it("tells the player the farm is saved in this browser only, once by itself, then behind ⓘ (MUST-09.3)", async () => {
		const user = userEvent.setup();
		localStorage.clear();
		const store = await loadStore();
		const { unmount } = renderWithStore(<Hud />, store);

		const note = screen.getByRole("group", { name: "Where your farm is saved" });
		expect(note.textContent).toContain(
			"Your farm is saved in this browser only, so clearing its data or using another browser starts a new farm.",
		);
		// The note that opened itself holds no focus, and Escape still closes it.
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("group", { name: "Where your farm is saved" })).toBeNull();

		// The next visit: the note waits behind ⓘ, which shows it next in the tab order.
		unmount();
		renderWithStore(<Hud />, store);
		expect(screen.queryByRole("group", { name: "Where your farm is saved" })).toBeNull();

		const info = screen.getByRole("button", { name: "Where your farm is saved" });
		await user.click(info);
		expect(info.getAttribute("aria-expanded")).toBe("true");
		await user.tab();
		expect(document.activeElement?.getAttribute("aria-label")).toBe(
			"Close Where your farm is saved",
		);

		await user.keyboard("{Escape}");
		expect(screen.queryByRole("group", { name: "Where your farm is saved" })).toBeNull();
		expect(document.activeElement).toBe(info);

		await user.click(info);
		await user.click(screen.getByRole("button", { name: "Close Where your farm is saved" }));
		expect(screen.queryByRole("group", { name: "Where your farm is saved" })).toBeNull();
	});

	it("opens the save note by itself on each visit when the browser blocks storage (#1318)", async () => {
		stubRefusingStorage();
		const store = await loadStore();
		const { unmount } = renderWithStore(<Hud />, store);
		expect(screen.getByRole("group", { name: "Where your farm is saved" })).toBeTruthy();

		unmount();
		renderWithStore(<Hud />, store);
		expect(screen.getByRole("group", { name: "Where your farm is saved" })).toBeTruthy();
	});

	it("shows the farm's coins and updates them when the store changes", async () => {
		const store = await loadStore();
		renderWithStore(<Hud />, store);

		const hud = screen.getByRole("region", { name: "Farm status" });
		expect(within(hud).getByText("50 coins")).toBeTruthy();

		await changeFarm(store, { coins: 1234 });

		expect(within(hud).getByText("1,234 coins")).toBeTruthy();
	});

	it("counts the coins up through every number, bumping, with +n under them (#1054)", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		try {
			const store = await loadStore();
			renderWithStore(<Hud />, store);
			const hud = screen.getByRole("region", { name: "Farm status" });
			const shownCoins = () => within(hud).getByText("68 coins").nextElementSibling?.textContent;

			await changeFarm(store, { coins: 68 });

			// The words say the new total at once; the number counts up 50 ms a number.
			expect(shownCoins()).toBe("50");
			expect(within(hud).getByText("+18")).toBeTruthy();
			act(() => {
				vi.advanceTimersByTime(50);
			});
			expect(shownCoins()).toBe("51");
			expect(within(hud).getByText("68 coins").parentElement?.className).toContain("piece-bump");
			act(() => {
				vi.advanceTimersByTime(17 * 50);
			});
			expect(shownCoins()).toBe("68");
		} finally {
			vi.useRealTimers();
		}
	});

	it("shows a fall in coins at once", async () => {
		const store = await loadStore();
		renderWithStore(<Hud />, store);

		await changeFarm(store, { coins: 20 });

		const hud = screen.getByRole("region", { name: "Farm status" });
		expect(within(hud).getByText("20 coins").nextElementSibling?.textContent).toBe("20");
		expect(within(hud).queryByText(/^\+/)).toBeNull();
	});

	it("shows the player panel: the name's letter, the Level, the name and the XP to the next Level (#1177)", async () => {
		const store = await loadStore();
		renderWithStore(<Hud />, store);

		const panel = screen.getByRole("button", { name: "Clover, Level 1, 8 XP to Level 2" });
		expect(findPanel(panel).textContent).toBe("C1Clover0 / 8 XP");

		// The Level table: Level 2 at 8 XP, Level 3 at 30.
		await changeFarm(store, { xp: 19 });

		const next = screen.getByRole("button", { name: "Clover, Level 2, 11 XP to Level 3" });
		expect(findPanel(next).textContent).toBe("C2Clover11 / 22 XP");
		expect(next.querySelector<HTMLElement>("[style]")?.style.width).toBe("50%");
		expect(screen.queryByRole("meter")).toBeNull();
	});

	it("shows the farm's whole XP and a full bar at the top Level, and says so on the XP card", async () => {
		const user = userEvent.setup();
		const store = await loadStore();
		renderWithStore(<Hud />, store);

		// The top Level, 15, is reached at 1,700 XP.
		await changeFarm(store, { xp: 2140 });

		const panel = screen.getByRole("button", { name: "Clover, Level 15, the top Level" });
		expect(findPanel(panel).textContent).toBe("C15Clover2,140 XP");
		expect(panel.querySelector<HTMLElement>("[style]")?.style.width).toBe("100%");
		expect(within(panel).getByText("2,140 XP")).toBeTruthy();

		await user.click(panel);
		const card = screen.getByRole("dialog", { name: "Level and XP" });
		expect(within(card).getByText("You've reached the top Level!")).toBeTruthy();
		expect(within(card).queryByText("Next level unlocks")).toBeNull();
	});

	it("pins the XP card with a press: the XP to go, the next Level's unlocks, how to earn XP (#1177)", async () => {
		const user = userEvent.setup();
		const store = await loadStore();
		renderWithStore(<Hud />, store);
		await changeFarm(store, { xp: 19 });

		await user.click(screen.getByRole("button", { name: /^Clover, Level 2/ }));

		const card = screen.getByRole("dialog", { name: "Level and XP" });
		expect(within(card).getByRole("meter", { name: "Level 2" }).textContent).toContain(
			"11 / 22 XP",
		);
		expect(within(card).getByText("Earn 11 XP more to reach Level 3!")).toBeTruthy();
		expect(within(card).getByText("Next level unlocks")).toBeTruthy();
		expect(within(card).getByText("Harvest crops")).toBeTruthy();

		await user.click(within(card).getByRole("button", { name: "Close" }));
		expect(screen.queryByRole("dialog", { name: "Level and XP" })).toBeNull();

		await user.click(screen.getByRole("button", { name: /^Clover, Level 2/ }));
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog", { name: "Level and XP" })).toBeNull();

		await user.click(screen.getByRole("button", { name: /^Clover, Level 2/ }));
		await user.click(document.body);
		expect(screen.queryByRole("dialog", { name: "Level and XP" })).toBeNull();
	});

	it("opens the XP card after a 250 ms rest on the panel, keeps it while the pointer is on the card, and closes it when the pointer leaves or on Escape", async () => {
		const user = userEvent.setup();
		const store = await loadStore();
		renderWithStore(<Hud />, store);
		const panel = screen.getByRole("button", { name: /^Clover, Level 1/ });
		await user.hover(panel);
		expect(screen.queryByRole("group", { name: "Level and XP" })).toBeNull();
		const card = await screen.findByRole("group", { name: "Level and XP" });
		// From the panel onto the card: still open past the 200 ms grace.
		await user.hover(card);
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(screen.queryByRole("group", { name: "Level and XP" })).not.toBeNull();
		await user.unhover(card);
		await waitFor(() => {
			expect(screen.queryByRole("group", { name: "Level and XP" })).toBeNull();
		});
		await user.hover(panel); // a card the pointer opened holds no focus; Escape closes it
		await screen.findByRole("group", { name: "Level and XP" });
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("group", { name: "Level and XP" })).toBeNull();
	});

	it.each([
		["below the top Level", 15, /^Clover, Level 2/],
		["at the top Level", 2140, /^Clover, Level 15/],
	])("lines the XP card up with the panel's XP bar %s (#1245)", async (_level, xp, name) => {
		const user = userEvent.setup();
		const store = await loadStore();
		renderWithStore(<Hud />, store);
		await changeFarm(store, { xp });
		const panel = screen.getByRole("button", { name });
		const track = panel.querySelector("[style]")?.parentElement;
		const boxes = new Map<Element | null | undefined, { x: number; width: number }>([
			[findPanel(panel), { x: 16, width: 380 }],
			[track, { x: 88, width: 298 }],
		]);
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
			this: HTMLElement,
		) {
			const box = boxes.get(this) ?? { x: 0, width: 0 };
			return DOMRect.fromRect({ ...box, y: 0, height: 10 });
		});

		await user.click(panel);

		const card = screen.getByRole("dialog", { name: "Level and XP" }).parentElement;
		expect(card?.style.getPropertyValue("--flyout-start")).toBe("72px");
		expect(card?.style.getPropertyValue("--flyout-width")).toBe("298px");
	});

	it("opens the account from the avatar and the XP card from the XP meter only, each by keyboard too (#1249)", async () => {
		const user = userEvent.setup();
		const onOpen = vi.fn();
		const account = { kind: "anonymous" as const, onOpen, keepFarm: null };
		renderWithStore(<Hud account={account} />, await loadStore());
		localStorage.setItem("sunny-pastures:save-note-shown", "1");

		const avatar = screen.getByRole("button", { name: "Your account" });
		const meter = screen.getByRole("button", { name: "Clover, Level 1, 8 XP to Level 2" });
		await user.click(avatar);
		expect(onOpen).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("dialog", { name: "Level and XP" })).toBeNull();

		// The avatar, then the meter, are next in the tab order, and Enter presses each.
		avatar.focus();
		await user.keyboard("{Enter}");
		expect(onOpen).toHaveBeenCalledTimes(2);
		await user.tab();
		expect(document.activeElement).toBe(meter);
		await user.keyboard("{Enter}");
		expect(screen.getByRole("dialog", { name: "Level and XP" })).toBeTruthy();
		expect(onOpen).toHaveBeenCalledTimes(2);
	});

	it("draws the avatar only, with no button, in a game with no account", async () => {
		renderWithStore(<Hud />, await loadStore());
		expect(screen.queryByRole("button", { name: "Your account" })).toBeNull();
		expect(screen.getAllByRole("button", { name: /^Clover, Level 1/ })).toHaveLength(1);
	});

	it("adds the way to keep the farm to the save note while anonymous, and hides ⓘ once linked or while the account is read (#1249)", async () => {
		localStorage.clear();
		const store = await loadStore();
		const keepFarm = <p>Keep your farm on any device.</p>;
		const anonymous = { kind: "anonymous" as const, onOpen: vi.fn(), keepFarm };
		const { rerender } = renderWithStore(<Hud account={anonymous} />, store);

		const note = screen.getByRole("group", { name: "Where your farm is saved" });
		expect(note.textContent).toContain("Your farm is saved in this browser only");
		expect(within(note).getByText("Keep your farm on any device.")).toBeTruthy();

		rerender(
			<FarmProvider value={store}>
				<Hud account={{ kind: "linked", onOpen: anonymous.onOpen }} />
			</FarmProvider>,
		);
		expect(screen.queryByRole("button", { name: "Where your farm is saved" })).toBeNull();
		expect(screen.queryByRole("group", { name: "Where your farm is saved" })).toBeNull();

		rerender(
			<FarmProvider value={store}>
				<Hud account={{ kind: "reading" }} />
			</FarmProvider>,
		);
		expect(screen.queryByRole("button", { name: "Where your farm is saved" })).toBeNull();
	});

	it("keeps the silo and the barn behind the Storage button, not on the HUD (#911)", async () => {
		const store = await loadStore();
		renderWithStore(<Hud />, store);

		expect(screen.queryByRole("meter", { name: "Silo" })).toBeNull();
		expect(screen.queryByRole("meter", { name: "Barn" })).toBeNull();
	});

	it("shows a refusal as a toast and clears it, so the same refusal shows again", async () => {
		const store = await loadStore();
		renderWithStore(
			<>
				<Hud />
				<ToastRegion />
			</>,
			store,
		);
		const harvest = { type: "harvest", plot: 0 } as const;
		const { predicted, now } = store.getState();
		const refused = predicted === null ? null : sim.attempt(predicted, harvest, now);
		if (refused === null || refused.ok) throw new Error("Harvesting an empty plot was allowed.");
		const line = phraseRefusal(refused.refusal);

		act(() => {
			store.getState().act(harvest);
		});

		expect(screen.getByRole("alert").textContent).toBe(line);
		expect(store.getState().lastRefusal).toBeNull();

		act(() => {
			store.getState().act(harvest);
		});

		expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([line, line]);
	});
});

describe("GoodPicture", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it.each([
		["xs", "size-8"],
		["sm", "size-10"],
		["md", "size-12"],
	] as const)("shows a good's sprite at size %s as %s, hidden from assistive tech", (size, box) => {
		const { container } = render(<GoodPicture id="egg" size={size} />);

		const picture = container.querySelector("img");
		expect(picture?.getAttribute("alt")).toBe("");
		expect(picture?.getAttribute("src")).toMatch(/egg\.svg$/);
		expect(picture?.getAttribute("class")?.split(" ")).toContain(box);
	});

	it("keeps a non-square sprite's aspect ratio in its square box (#1133)", () => {
		// The wheat bundle is taller than it is wide: `object-contain` fits it, never stretches it.
		const { container } = render(<GoodPicture id="wheat" size="xs" />);

		expect(container.querySelector("img")?.getAttribute("class")?.split(" ")).toEqual([
			"object-contain",
			"size-8",
		]);
	});

	it("shows a parcel for a good with no sprite yet, inset in muted ink at the same box", () => {
		const { container } = render(<GoodPicture id="jam" size="sm" />);

		expect(container.querySelector("img")).toBeNull();
		const parcel = container.querySelector("svg");
		expect(parcel?.getAttribute("aria-hidden")).toBe("true");
		expect(parcel?.getAttribute("class")?.split(" ")).toEqual(
			expect.arrayContaining(["size-10", "p-1.5", "text-muted"]),
		);
	});

	it("still swaps to its placeholder when its art file is missing (#1057)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const { container } = render(<GoodPicture id="egg" />);
		const picture = container.querySelector("img");
		expect(picture?.getAttribute("src")).toBe(artUrl("icons/egg.webp"));

		if (picture) fireEvent.error(picture);

		expect(picture?.getAttribute("src")).toBe("/sprites/placeholder/icons/egg.svg");
		expect(picture?.getAttribute("class")).toBe("object-contain size-12");
	});
});

describe("listGoods", () => {
	it("names strawberries after corn and strawberry cake after cookies (#861)", () => {
		const goods = listGoods({ strawberryCake: 1, cookies: 2, strawberries: 3, corn: 4 });

		expect(goods.map(({ name, count }) => `${name}: ${String(count)}`)).toEqual([
			"Corn: 4",
			"Strawberries: 3",
			"Cookies: 2",
			"Strawberry cake: 1",
		]);
	});
});

describe("Storage (#1265, decided in #1146)", () => {
	/** Opens Storage on a farm changed by `change`, its actions held unanswered, as a slow network. */
	async function openHeld(change: Partial<FarmState>) {
		const user = userEvent.setup();
		const fake = createFakeApi();
		const store = createFarmStore({ api: fake.api });
		holdFarm(store, { ...newFarm, ...change });
		renderWithStore(<Hud />, store);
		await user.click(screen.getByRole("button", { name: "Storage" }));
		return {
			user,
			store,
			sends: fake.sends,
			dialog: screen.getByRole("dialog", { name: "Storage" }),
		};
	}

	function readCard(dialog: HTMLElement, store: "Barn" | "Silo") {
		const stores = within(dialog).getByRole("list", { name: "Stores" });
		return within(stores).getByRole("button", { name: new RegExp(`^${store}, `) });
	}

	function readMark(card: HTMLElement) {
		return card.querySelector("[data-state]")?.getAttribute("data-state");
	}

	function readGrid(dialog: HTMLElement) {
		return within(within(dialog).getByRole("list", { name: "Goods" }))
			.getAllByRole("button")
			.map((tile) => tile.getAttribute("aria-label"));
	}

	const offerBarn = "Upgrade the barn to hold 75 for 60 coins";

	it("shows both stores and every good at once, the first good held picked (no tabs)", async () => {
		const { dialog } = await openStorage({
			xp: 75,
			coins: 60,
			silo: { wheat: 12 },
			barn: { egg: 3, chickenFeed: 4 },
		});

		expect(within(dialog).queryByRole("tab")).toBeNull();
		expect(readCard(dialog, "Barn").getAttribute("aria-label")).toBe(`Barn, 7 of 50. ${offerBarn}`);
		expect(readCard(dialog, "Silo").textContent).toContain("12 / 50");
		expect(readGrid(dialog)).toEqual([
			"Wheat: 12",
			"Corn: 0",
			"Chicken feed: 4",
			"Cow feed: 0",
			"Eggs: 3",
			"Bread: 0",
		]);
		const wheat = within(dialog).getByRole("button", { name: "Wheat: 12" });
		expect(wheat.getAttribute("aria-pressed")).toBe("true");
		const details = within(dialog).getByRole("region", { name: "Wheat" });
		expect(within(details).getByText("From a plot, kept in the silo")).toBeTruthy();
	});

	it("fades a good the farm has none of, with 0 (state empty)", async () => {
		const { dialog } = await openStorage({ xp: 0, silo: {}, barn: {} });

		expect(readGrid(dialog)).toEqual(["Wheat: 0"]);
		const wheat = within(dialog).getByRole("button", { name: "Wheat: 0" });
		expect(wheat.getAttribute("data-faded")).toBe("");
		expect(wheat.textContent).toBe("0");
	});

	it("names a good content has no name for by its id", async () => {
		const { dialog } = await openStorage({ barn: { jam: 2 } });

		expect(readGrid(dialog)).toContain("jam: 2");
	});

	it("picks a store card like a good, and a good after it unpicks the card (state good)", async () => {
		const { user, dialog } = await openStorage({
			xp: 10,
			coins: 60,
			barn: { egg: 9 },
			board: [{ status: "open", order: { goods: [{ good: "egg", amount: 3 }], coins: 24, xp: 6 } }],
		});

		await user.click(readCard(dialog, "Barn"));
		expect(readCard(dialog, "Barn").getAttribute("aria-pressed")).toBe("true");
		const barn = within(dialog).getByRole("region", { name: "Barn" });
		expect(within(barn).getByText("9 / 50")).toBeTruthy();
		expect(within(barn).getByText("What your buildings and animals make lands here.")).toBeTruthy();

		await user.click(within(dialog).getByRole("button", { name: "Eggs: 9" }));
		expect(readCard(dialog, "Barn").getAttribute("aria-pressed")).toBe("false");
		const eggs = within(dialog).getByRole("region", { name: "Eggs" });
		expect(eggs.textContent).toContain("Eggs ×9");
		expect(within(eggs).getByText("From the chicken pen, kept in the barn")).toBeTruthy();
		expect(within(eggs).getByText("Ask for 3, you have enough").className).toContain(
			"text-success",
		);
	});

	it("keeps the opening pick while goods land in the open sheet (#1265 review)", async () => {
		const user = userEvent.setup();
		const store = await loadStore();
		renderWithStore(<Hud />, store);
		await changeFarm(store, { xp: 10, silo: {}, barn: { egg: 2 } });
		await user.click(screen.getByRole("button", { name: "Storage" }));
		const dialog = screen.getByRole("dialog", { name: "Storage" });
		expect(
			within(dialog).getByRole("button", { name: "Eggs: 2" }).getAttribute("aria-pressed"),
		).toBe("true");

		await changeFarm(store, { silo: { wheat: 4 }, barn: { egg: 2 } });

		expect(
			within(dialog).getByRole("button", { name: "Eggs: 2" }).getAttribute("aria-pressed"),
		).toBe("true");
		expect(
			within(dialog).getByRole("button", { name: "Wheat: 4" }).getAttribute("aria-pressed"),
		).toBe("false");
	});

	it("says a feed's animals, and what the orders still need in brick", async () => {
		const { user, dialog } = await openStorage({
			xp: 10,
			barn: { chickenFeed: 1 },
			board: [
				{ status: "open", order: { goods: [{ good: "chickenFeed", amount: 3 }], coins: 9, xp: 2 } },
			],
		});

		await user.click(within(dialog).getByRole("button", { name: "Chicken feed: 1" }));

		const feed = within(dialog).getByRole("region", { name: "Chicken feed" });
		expect(within(feed).getByText("The chickens")).toBeTruthy();
		expect(within(feed).getByText("Ask for 3, you need 2 more").className).toContain("text-danger");
	});

	it("turns the ↑ barn red only when the store is full and its upgrade can be bought now (store-full)", async () => {
		const { dialog } = await openStorage({
			xp: 75,
			coins: 60,
			silo: { wheat: 10 },
			barn: { egg: 50 },
		});

		expect(readMark(readCard(dialog, "Barn"))).toBe("hot");
		// The silo's first step unlocks at Level 8.
		expect(readMark(readCard(dialog, "Silo"))).toBe("faded");
	});

	it("offers the store's upgrade with its price and the capacity it reaches (state store)", async () => {
		const { user, dialog } = await openStorage({ xp: 75, coins: 60 });

		await user.click(readCard(dialog, "Barn"));

		const upgrade = within(dialog).getByRole("button", { name: offerBarn });
		expect(upgrade.hasAttribute("disabled")).toBe(false);
		expect(within(dialog).getByText("Holds 50 now, 75 after")).toBeTruthy();
		expect(within(dialog).getByText("50 → 75").className).toContain("whitespace-nowrap");
	});

	it("can't buy a locked or short upgrade, and says why in words (states locked and short)", async () => {
		const locked = await openStorage({ xp: 0, coins: 500 });
		await locked.user.click(readCard(locked.dialog, "Barn"));

		const name = `${offerBarn}: Reach Level 5 to unlock`;
		expect(within(locked.dialog).getByRole("button", { name }).hasAttribute("disabled")).toBe(true);
		expect(within(locked.dialog).getByText("Reach Level 5 to unlock")).toBeTruthy();
		expect(readMark(readCard(locked.dialog, "Barn"))).toBe("faded");
		cleanup();

		const short = await openStorage({ xp: 75, coins: 0 });
		await short.user.click(readCard(short.dialog, "Barn"));
		expect(within(short.dialog).getByText("Needs 60 more coins.")).toBeTruthy();
	});

	it("shows a tick and no button once the store is fully upgraded (state max)", async () => {
		const { user, dialog } = await openStorage({ xp: 520, coins: 500, barnCapacity: 100 });

		expect(readMark(readCard(dialog, "Barn"))).toBe("done");
		await user.click(readCard(dialog, "Barn"));
		expect(within(dialog).getByText("Fully upgraded: it holds as much as it can.")).toBeTruthy();
		expect(within(dialog).queryByRole("button", { name: /^Upgrade/ })).toBeNull();
	});

	it("asks in place; Cancel and then Escape keep the store, and Escape only then closes (state confirm)", async () => {
		const { user, store, dialog } = await openHeld({ xp: 75, coins: 240 });
		await user.click(readCard(dialog, "Barn"));

		await user.click(within(dialog).getByRole("button", { name: offerBarn }));
		const question = within(dialog).getByRole("group", { name: "Upgrade the barn?" });
		// The capacity stands once, and neither the price nor the coins left (admin, 28 Dec 2026).
		const barn = within(dialog).getByRole("region", { name: "Barn" });
		expect(within(barn).getAllByText("50 → 75")).toHaveLength(1);
		expect(within(barn).getByText("Holds 50 now, 75 after")).toBeTruthy();
		expect(barn.textContent).not.toMatch(/60|180|240/);
		expect(document.activeElement?.textContent).toBe("Upgrade");

		await user.click(within(question).getByRole("button", { name: "Cancel" }));
		expect(within(dialog).queryByRole("group")).toBeNull();
		expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: offerBarn }));

		await user.click(within(dialog).getByRole("button", { name: offerBarn }));
		await user.keyboard("{Escape}");
		expect(within(dialog).queryByRole("group")).toBeNull();
		expect(screen.getByRole("dialog", { name: "Storage" })).toBeTruthy();
		expect(store.getState().predicted?.barnCapacity).toBeUndefined();

		await user.keyboard("{Escape}");
		await waitFor(() => {
			expect(screen.queryByRole("dialog", { name: "Storage" })).toBeNull();
		});
	});

	it("upgrades once through the sim's command on a double tap, and the meter shows the new capacity", async () => {
		const { user, store, sends, dialog } = await openHeld({
			xp: 520,
			coins: 500,
			barn: { egg: 50 },
		});
		await user.click(readCard(dialog, "Barn"));
		await user.click(within(dialog).getByRole("button", { name: offerBarn }));

		// The second tap of a double tap on the first Upgrade lands here, and buys nothing (#1567).
		await user.click(within(dialog).getByRole("button", { name: "Upgrade" }));
		expect(sends).toHaveLength(0);
		expect(within(dialog).getByRole("group", { name: "Upgrade the barn?" })).toBeTruthy();

		await new Promise((resolve) => setTimeout(resolve, 500));
		await user.dblClick(within(dialog).getByRole("button", { name: "Upgrade" }));

		expect(sends).toHaveLength(1);
		expect(store.getState().predicted).toMatchObject({ coins: 440, barnCapacity: 75 });
		expect(readCard(dialog, "Barn").getAttribute("aria-label")).toBe(
			"Barn, 50 of 75. Upgrade the barn to hold 100 for 150 coins",
		);
		expect(within(readCard(dialog, "Barn")).getByRole("meter").getAttribute("aria-valuemax")).toBe(
			"75",
		);
		expect(document.activeElement).toBe(readCard(dialog, "Barn"));
	});
});
