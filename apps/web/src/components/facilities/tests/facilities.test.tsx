import { act, screen, waitFor, waitForElementToBeRemoved, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { currentContent, type FarmState, type OwnedFacility } from "@sunny-pastures/sim";

import { selectStorage } from "@/client/store";
import { useFarmHarness } from "@/client/store/tests/clock";

import { renderLoadedFarm } from "../../Game/tests/loaded";
import { getLotBadge, getLotTile } from "../../map/tests/press";
import { getScrim, stubSheetWidth } from "../../ui/tests/sheet";

const start = 1_000_000;

const harness = useFarmHarness(start);

function owned(tier: number, jobs: OwnedFacility["jobs"] = []): OwnedFacility {
	return { tier, jobs, lastRecipe: null, addOns: { loop: false, collector: false } };
}

/** A farm with both facilities bought and wheat in the silo, `changes` over a new farm. */
function renderFarm(changes: Partial<FarmState>) {
	return renderLoadedFarm(harness, start, {
		silo: { wheat: 10 },
		facilities: [owned(1), owned(2)],
		...changes,
	});
}

/** The feed mill with one done job (2 chicken feed) and room for `room` more goods in the barn. */
function renderDoneMill(room: number) {
	const done = { status: "done", recipe: "chickenFeed" } as const;
	return renderFarm({
		barn: { bread: currentContent.barn.capacity - room },
		facilities: [owned(1, [done]), owned(2)],
	});
}

/** Closes the open dialog by its close button and runs its exit frames, so the map is back. */
async function closeDialog(user: ReturnType<typeof userEvent.setup>, name: string) {
	await user.click(screen.getByRole("button", { name: `Close ${name}` }));
	act(() => {
		vi.advanceTimersByTime(100);
	});
}

async function openDialog(user: ReturnType<typeof userEvent.setup>, name: string) {
	await user.click(getLotTile(new RegExp(`^${name}`)));
	return screen.getByRole("dialog", { name });
}

/** Hovers the working bakery's badge and leaves it: its card waits 300 ms, then shrinks. */
async function hoverBakeryAndLeave() {
	const running = { status: "running", recipe: "bread", readyAt: start + 60_000 } as const;
	const user = await renderFarm({ facilities: [owned(1), owned(2, [running])] });
	const badge = getLotBadge(/^Bakery/);
	await user.hover(badge);
	const card = screen.getByRole("group", { name: "Bakery" });
	await user.unhover(badge);
	expect(card.className).not.toContain("card-shrink");
	await waitFor(() => {
		expect(card.className).toContain("card-shrink");
	});
	return { user, badge, card };
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("FacilityPopover", () => {
	it("grows the hover card with the head and the queue, whose + opens the dialog (#1144)", async () => {
		const running = { status: "running", recipe: "chickenFeed", readyAt: start + 60_000 } as const;
		const user = await renderFarm({ facilities: [owned(1, [running]), owned(2)] });

		await user.hover(getLotBadge(/^Feed mill/));
		const card = screen.getByRole("group", { name: "Feed mill" });
		expect(within(card).getByText("Making chicken feed · 1 min")).toBeTruthy();
		// On the body, not in the lot, so the lots in front never cover it.
		expect(
			getLotTile(/^Feed mill/)
				.closest("span.relative")
				?.contains(card),
		).toBe(false);
		const queue = within(card).getByRole("list", { name: "Queue" });
		expect(
			within(queue).getByRole("img", { name: "Chicken feed, running, 1 min left" }),
		).toBeTruthy();
		// Each slot's word under its disc, as the prototype's hover has them (#1203).
		expect(
			within(queue)
				.getAllByRole("listitem")
				.map((slot) => slot.textContent),
		).toEqual(["1 min", "Add"]);
		await user.click(within(queue).getByRole("button", { name: "Free slot: add a recipe" }));

		expect(screen.getByRole("dialog", { name: "Feed mill" })).toBeTruthy();
		expect(screen.queryByRole("group", { name: "Feed mill" })).toBeNull();
	});

	it("shrinks the hover card back into the badge 300 ms after the pointer leaves, then closes it (#1173)", async () => {
		const { card } = await hoverBakeryAndLeave();

		await waitForElementToBeRemoved(card);
		expect(screen.queryByRole("group", { name: "Bakery" })).toBeNull();
	});

	it("opens the hover card again when the pointer comes back while it shrinks (#1173)", async () => {
		const { user, badge, card } = await hoverBakeryAndLeave();

		await user.hover(badge);
		expect(card.className).toContain("card-grow");
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(screen.getByRole("group", { name: "Bakery" })).toBe(card);
	});

	it("shows the Loop's card with its counts in the hover while the Loop is on (#1144)", async () => {
		const looping = { loop: true, collector: false } as const;
		const running = { status: "running", recipe: "chickenFeed", readyAt: start + 60_000 } as const;
		const mill = {
			...owned(1, [running]),
			addOns: looping,
			enabled: looping,
			loopRecipe: "chickenFeed",
		};
		const user = await renderFarm({ silo: { wheat: 1 }, facilities: [mill, owned(2)] });

		await user.hover(getLotBadge(/^Feed mill/));
		const card = screen.getByRole("group", { name: "Feed mill" });
		expect(within(card).getByRole("group", { name: "Chicken feed, looped" })).toBeTruthy();
		expect(within(card).getByRole("listitem", { name: "Wheat: 1 of 2" })).toBeTruthy();
		expect(within(card).queryByRole("list", { name: "Queue" })).toBeNull();
	});
	it("shows the head alone below the building on a long touch, and a press opens the dialog", async () => {
		const user = await renderFarm({});
		const tile = getLotTile(/^Bakery/);

		await user.pointer({ keys: "[TouchA>]", target: tile });
		// The hold's timer is a real one: the harness fakes only the clock's (clock.ts).
		const head = await screen.findByRole("group", { name: "Bakery" }, { timeout: 1000 });
		await user.pointer({ keys: "[/TouchA]", target: tile });
		expect(within(head).getByText("Idle")).toBeTruthy();
		expect(within(head).queryByRole("list")).toBeNull();
		expect(screen.queryByRole("dialog", { name: "Bakery" })).toBeNull();

		await user.pointer({ keys: "[TouchA]", target: tile });
		expect(screen.queryByRole("group", { name: "Bakery" })).toBeNull();
		expect(screen.getByRole("dialog", { name: "Bakery" })).toBeTruthy();
	});
	it("shows the head on a long touch on the badge too, which draws outside the building's box", async () => {
		const running = { status: "running", recipe: "bread", readyAt: start + 45_000 } as const;
		const user = await renderFarm({ facilities: [owned(1), owned(1, [running])] });
		const badge = getLotBadge(/^Bakery/);

		await user.pointer({ keys: "[TouchA>]", target: badge });
		const head = await screen.findByRole("group", { name: "Bakery" }, { timeout: 1000 });
		await user.pointer({ keys: "[/TouchA]", target: badge });

		expect(head).toBeTruthy();
		expect(screen.queryByRole("dialog", { name: "Bakery" })).toBeNull();
	});
	it("closes the long touch's head on a touch elsewhere, with no dialog", async () => {
		const user = await renderFarm({});
		const tile = getLotTile(/^Bakery/);

		await user.pointer({ keys: "[TouchA>]", target: tile });
		await screen.findByRole("group", { name: "Bakery" }, { timeout: 1000 });
		await user.pointer({ keys: "[/TouchA]", target: tile });
		await user.pointer({ keys: "[TouchA]", target: document.body });

		expect(screen.queryByRole("group", { name: "Bakery" })).toBeNull();
		expect(screen.queryByRole("dialog", { name: "Bakery" })).toBeNull();
	});

	it("shows no head for a touch that becomes a drag, 4 px from where it began, which pans the map (#1206)", async () => {
		// jsdom has no pointer capture; the map asks for it once the press becomes a drag.
		HTMLElement.prototype.setPointerCapture = vi.fn();
		const user = await renderFarm({});
		const tile = getLotTile(/^Bakery/);

		await user.pointer([
			{ keys: "[TouchA>]", target: tile, coords: { clientX: 10, clientY: 10 } },
			{ pointerName: "TouchA", target: tile, coords: { clientX: 15, clientY: 10 } },
		]);
		// Past the 500 ms hold, on the real timer the hold uses (clock.ts fakes only the clock's).
		await new Promise((resolve) => {
			setTimeout(resolve, 700);
		});

		expect(screen.queryByRole("group", { name: "Bakery" })).toBeNull();
		await user.pointer({ keys: "[/TouchA]", target: tile });
	});

	it("shows no head for a touch held on its sheet's scrim, as the press closes the sheet (#1359)", async () => {
		stubSheetWidth();
		const user = await renderFarm({});
		await openDialog(user, "Bakery");
		const scrim = getScrim();

		await user.pointer({ keys: "[TouchA>]", target: scrim });
		// Past the 500 ms hold, on the real timer the hold uses.
		await new Promise((resolve) => {
			setTimeout(resolve, 700);
		});
		await user.pointer({ keys: "[/TouchA]", target: scrim });
		act(() => {
			vi.advanceTimersByTime(500);
		});

		expect(screen.queryByRole("dialog", { name: "Bakery" })).toBeNull();
		expect(screen.queryByRole("group", { name: "Bakery" })).toBeNull();
	});

	it("shows a working building's badge with its ring, and the building breathes (#1144)", async () => {
		const running = { status: "running", recipe: "chickenFeed", readyAt: start + 45_000 } as const;
		await renderFarm({ facilities: [owned(1, [running]), owned(2)] });

		const mill = getLotTile(/^Feed mill/).closest("button");
		expect(mill?.getAttribute("data-motion")).toBe("breathe");
		const badge = getLotBadge(/^Feed mill/);
		expect(badge.querySelector("[data-progress]")?.getAttribute("data-progress")).toBe("0.25");
		const bakery = getLotTile(/^Bakery/).closest("button");
		expect(bakery?.getAttribute("data-motion")).toBe("rest");
		expect(document.querySelectorAll("[data-facility-badge]")).toHaveLength(1);
	});

	it("makes chicken feed from wheat at the feed mill, and collect moves it to the barn", async () => {
		const user = await renderFarm({});
		const dialog = await openDialog(user, "Feed mill");
		expect(within(dialog).getByText("Wheat: have 10, need 2")).toBeTruthy();
		// The job's time stands in the tile's top left (#1144): the mill's first is quick (#1439).
		expect(
			within(dialog).getByRole("button", { name: "Start chicken feed" }).textContent,
		).toContain("15 s");

		await user.click(within(dialog).getByRole("button", { name: "Start chicken feed" }));
		expect(harness.fake.sends[0]?.request.action).toEqual({
			type: "startJob",
			facility: 0,
			recipe: "chickenFeed",
		});
		// "+1 queued" rises by the building (#1144), and the live region says it.
		expect(document.querySelector('[data-tone="plain"]')?.textContent).toMatch(/^\+1\s+queued$/);
		expect(screen.getByText("Chicken feed queued.")).toBeTruthy();
		expect(within(dialog).getByText("Wheat: have 8, need 2")).toBeTruthy();
		expect(
			within(dialog).getByRole("img", { name: "Chicken feed, running, 15 s left" }),
		).toBeTruthy();

		act(() => {
			vi.advanceTimersByTime(15_000);
		});
		expect(within(dialog).getByRole("img", { name: "Chicken feed, done" })).toBeTruthy();
		// The dialog only reads: one tap on the map's token collects (#1054).
		expect(within(dialog).queryByRole("button", { name: /^Collect/ })).toBeNull();
		await closeDialog(user, "Feed mill");
		await user.click(
			screen.getByRole("button", { name: "Collect 2 chicken feed from the feed mill" }),
		);

		expect(selectStorage(harness.store.getState())?.barn.goods["chickenFeed"]).toBe(2);

		// The next one takes its usual time.
		const next = await openDialog(user, "Feed mill");
		expect(within(next).getByRole("button", { name: "Start chicken feed" }).textContent).toContain(
			"1 min",
		);
	});

	it("shows the shortened job time and the extra slots of a tier-3 and a tier-2 facility", async () => {
		const user = await renderFarm({
			facilities: [{ ...owned(3), lastRecipe: "chickenFeed" }, owned(2)],
		});

		const mill = await openDialog(user, "Feed mill");
		// The panel's head names the building, its tier and its slots (#1144).
		expect(within(mill).getByRole("heading", { name: "Feed mill" })).toBeTruthy();
		expect(within(mill).getByText("Tier 3 of 3 · 3 slots")).toBeTruthy();
		expect(within(mill).getByRole("button", { name: "Start chicken feed" }).textContent).toContain(
			"36 s",
		);
		expect(
			within(within(mill).getByRole("list", { name: "Queue" })).getAllByRole("listitem"),
		).toHaveLength(3);
		await user.keyboard("{Escape}");

		const bakery = await openDialog(user, "Bakery");
		expect(within(bakery).getByRole("button", { name: "Start bread" }).textContent).toContain(
			"4 min",
		);
		expect(
			within(within(bakery).getByRole("list", { name: "Queue" })).getAllByRole("listitem"),
		).toHaveLength(3);
	});

	it("lines the panel's queue up as discs, whose + takes the player to the recipes (#1144)", async () => {
		const user = await renderFarm({});
		const dialog = await openDialog(user, "Feed mill");
		const queue = within(dialog).getByRole("list", { name: "Queue" });

		const [free] = within(queue).getAllByRole("button", { name: "Free slot: add a recipe" });
		if (free !== undefined) await user.click(free);
		const first = within(dialog).getByRole("button", { name: "Start chicken feed" });
		expect(document.activeElement).toBe(first);

		// A second + still moves the focus, though the sheet is already open.
		if (free !== undefined) await user.click(free);
		expect(document.activeElement).toBe(first);
	});

	it("slides the recipes' sheet up from a + to just under the queue, closed by × or a swipe down (#1144)", async () => {
		const user = await renderFarm({});
		const dialog = await openDialog(user, "Feed mill");
		const sheet = within(dialog).getByRole("region", { name: "Recipes" });
		const showRecipes = async () => {
			const [free] = within(dialog).getAllByRole("button", { name: "Free slot: add a recipe" });
			if (free !== undefined) await user.click(free);
		};
		expect(sheet.getAttribute("data-open")).toBe("false");

		await showRecipes();
		expect(sheet.getAttribute("data-open")).toBe("true");
		expect(sheet.style.getPropertyValue("--sheet-top")).toMatch(/^\d+px$/);
		await user.click(within(sheet).getByRole("button", { name: "Close recipes" }));
		expect(sheet.getAttribute("data-open")).toBe("false");

		const grab = sheet.querySelector("[data-grab]") ?? sheet;
		for (const keys of ["MouseLeft", "TouchA"]) {
			await showRecipes();
			await user.pointer([
				{ keys: `[${keys}>]`, target: grab, coords: { clientY: 100 } },
				{
					pointerName: keys === "TouchA" ? "TouchA" : "mouse",
					target: grab,
					coords: { clientY: 180 },
				},
				{ keys: `[/${keys}]`, target: grab, coords: { clientY: 180 } },
			]);
			expect(sheet.getAttribute("data-open")).toBe("false");
		}
	});

	it("opens the sheet from the Loop's Change, and a pick loops that recipe and closes it (#1144)", async () => {
		const looping = { loop: true, collector: false } as const;
		const bake = { ...owned(2), addOns: looping, enabled: looping, loopRecipe: "bread" };
		const user = await renderFarm({ xp: 1700, barn: { egg: 4 }, facilities: [owned(1), bake] });
		const dialog = await openDialog(user, "Bakery");
		const sheet = within(dialog).getByRole("region", { name: "Recipes" });

		await user.click(within(dialog).getByRole("button", { name: "Change the looped recipe" }));
		expect(sheet.getAttribute("data-open")).toBe("true");
		await user.click(within(sheet).getByRole("button", { name: "Start cookies" }));

		expect(harness.fake.sends[0]?.request.action).toEqual({
			type: "startJob",
			facility: 1,
			recipe: "cookies",
		});
		expect(within(dialog).getByRole("group", { name: /^Cookies, looped/ })).toBeTruthy();
		expect(sheet.getAttribute("data-open")).toBe("false");
	});

	it("makes cookies from wheat and eggs at the bakery", async () => {
		const user = await renderFarm({ barn: { egg: 2 } });
		const dialog = await openDialog(user, "Bakery");
		// Strawberry cake takes 2 eggs too (#861), so read the cookies row's own needs.
		const needs = within(dialog).getByRole("list", { name: "Cookies needs" });
		expect(within(needs).getByText("Eggs: have 2, need 2")).toBeTruthy();

		await user.click(within(dialog).getByRole("button", { name: "Start cookies" }));

		const stored = selectStorage(harness.store.getState());
		expect(stored?.silo.goods["wheat"]).toBe(8);
		expect(stored?.barn.goods["egg"]).toBeUndefined();
		expect(within(dialog).getByRole("img", { name: /^Cookies, running/ })).toBeTruthy();
	});

	it("answers a refused press beside the building, not in the panel, shakes the tile, and a locked one in its tooltip (#1144)", async () => {
		const running = { status: "running", recipe: "chickenFeed", readyAt: start + 60_000 } as const;
		const user = await renderFarm({
			silo: { wheat: 1 },
			facilities: [owned(1, [running, running]), owned(1)],
		});

		const mill = await openDialog(user, "Feed mill");
		const feed = within(mill).getByRole("button", { name: "Start chicken feed" });
		expect(feed.getAttribute("aria-disabled")).toBe("true");
		await user.click(feed);
		const full = screen.getByText("Full!");
		// The tile shakes as it refuses (#1144).
		expect(feed.className).toContain("token-shake");
		// On the map by the building: the panel doesn't move under the pointer.
		expect(full.closest('[role="dialog"]')).toBeNull();
		expect(mill.contains(full)).toBe(false);
		// On the body, so the lots in front never cover it.
		const lot = screen.getByRole("button", { name: /^Feed mill/, hidden: true });
		expect(lot.closest("span.relative")?.contains(full)).toBe(false);
		expect(screen.getByText("The queue is full.").getAttribute("aria-live")).toBe("polite");
		await user.keyboard("{Escape}");

		const bakery = await openDialog(user, "Bakery");
		const cookies = within(bakery).getByRole("button", { name: "Start cookies" });
		expect(cookies.getAttribute("aria-disabled")).toBe("true");
		expect(within(cookies).getByText(/^(Tier 2|Level \d)$/)).toBeTruthy();
		await user.click(cookies);
		expect(screen.getByRole("tooltip", { hidden: true }).textContent).toMatch(
			/^(Needs tier 2\.|Reach Level \d to unlock)$/,
		);
		await user.click(within(bakery).getByRole("button", { name: "Start bread" }));
		expect(screen.getByText("No wheat!")).toBeTruthy();
		expect(screen.getByText(/^Needs \d+ wheat from a plot\.$/)).toBeTruthy();
		expect(harness.fake.sends).toHaveLength(0);
	});

	it("says Barn full! on a tap when the done goods don't fit, and leaves them on the map", async () => {
		const user = await renderDoneMill(1);
		const name = "Collect 2 chicken feed from the feed mill";

		await user.click(screen.getByRole("button", { name }));

		// To the right of the building, where there is room (jsdom lays the token out at 0, 0).
		expect(screen.getByText("Barn full!").parentElement?.className).toContain("left-full");
		const status = screen
			.getAllByRole("status")
			.find((region) => region.textContent.startsWith("Barn full!"));
		expect(status?.textContent).toBe("Barn full! The goods stay at the feed mill.");
		expect(screen.getByRole("button", { name }).getAttribute("data-motion")).toBe("shake");
		expect(harness.fake.sends).toHaveLength(0);
	});

	it("says Barn full! to the left of a building at the screen's right edge", async () => {
		const user = await renderDoneMill(0);
		// The token ends 20 px from the right edge: too little room for the words beside it.
		const box = new DOMRect(window.innerWidth - 60, 100, 40, 40);
		const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(box);
		try {
			await user.click(screen.getByRole("button", { name: /^Collect 2 chicken feed/ }));

			const side = screen.getByText("Barn full!").parentElement?.className;
			expect(side).toContain("right-full");
			expect(side).not.toContain("left-full");
		} finally {
			spy.mockRestore();
		}
	});

	it("keeps keyboard focus on the token through refused presses (WCAG 2.4.3)", async () => {
		const user = await renderDoneMill(0);
		const token = screen.getByRole("button", { name: /^Collect 2 chicken feed/ });
		token.focus();

		await user.keyboard("{Enter}");
		await user.keyboard("{Enter}");

		expect(document.activeElement).toBe(token);
		expect(screen.getByRole("button", { name: /^Collect 2 chicken feed/ })).toBe(token);
	});

	it("lays the recipes out as tiles with no red Start, since a list of recipes has no one next action (the One Red Rule)", async () => {
		const user = await renderFarm({ barn: { egg: 2 } });

		for (const name of ["Feed mill", "Bakery"]) {
			const dialog = await openDialog(user, name);
			const starts = within(dialog).getAllByRole("button", { name: /^Start / });
			expect(starts.some((start) => start.getAttribute("data-variant") === "primary")).toBe(false);
			expect(within(dialog).queryByRole("tab")).toBeNull();
			await user.keyboard("{Escape}");
		}
	});
});

describe("FacilityPopover, its panel's place (#1359)", () => {
	it("stands the panel by its building on a desktop, with nothing over the map", async () => {
		const user = await renderFarm({});
		const panel = (await openDialog(user, "Bakery")).parentElement;

		// jsdom lays nothing out, so the place is the screen's least: what matters is that it has one.
		expect(panel?.style.getPropertyValue("--beside-left")).toBe("16px");
		expect(panel?.style.getPropertyValue("--beside-top")).toBe("76px");
		expect(panel?.parentElement).toBe(document.body);
		expect(panel?.className).toContain(" left-(--beside-left)");
		expect(panel?.className).toContain("top-[var(--beside-top,4.75rem)]");
	});

	it("keeps the sheet on a phone, on its scrim", async () => {
		stubSheetWidth();
		const panel = (await openDialog(await renderFarm({}), "Bakery")).parentElement;

		expect(panel?.className).toContain("rounded-t-xl");
		expect(panel?.className).not.toContain("beside");
		expect(getScrim().className).toContain("bg-ink/15");
	});

	it("rises a press's words over the building on a desktop, clear of the panel beside it", async () => {
		const user = await renderFarm({});
		const bakery = await openDialog(user, "Bakery");

		await user.click(within(bakery).getByRole("button", { name: "Start bread" }));

		const cue = screen.getByText(/^\+1\s+queued$/).parentElement;
		expect(cue?.className).toContain("sm:left-(--cue-middle)");
		expect(cue?.className).toContain(" left-(--cue-right)");
	});
});

describe("FacilityPopover, the dairy (#859)", () => {
	it("makes cream from milk at tier 1, and collect moves it to the barn", async () => {
		const user = await renderFarm({ barn: { milk: 2 }, facilities: [null, null, owned(1)] });
		const dialog = await openDialog(user, "Dairy");
		expect(within(dialog).getByText("Milk: have 2, need 2")).toBeTruthy();

		await user.click(within(dialog).getByRole("button", { name: "Start cream" }));
		expect(harness.fake.sends[0]?.request.action).toEqual({
			type: "startJob",
			facility: 2,
			recipe: "cream",
		});

		act(() => {
			vi.advanceTimersByTime(180_000);
		});
		await closeDialog(user, "Dairy");
		await user.click(screen.getByRole("button", { name: "Collect 1 cream from the dairy" }));

		expect(selectStorage(harness.store.getState())?.barn.goods["cream"]).toBe(1);
	});
});

describe("FacilityPopover, buying the next tier (#941)", () => {
	// A farm below the top Level records the Level it showed, so the next farm's would open the
	// level-up dialog over the map (#607).
	afterEach(() => {
		localStorage.clear();
	});

	it("shows the wide Upgrade with its price and what the tier brings, asks in place, then sends buyTier and unlocks cookies", async () => {
		const user = await renderFarm({
			coins: 150,
			barn: { egg: 2 },
			facilities: [owned(1), owned(1)],
		});
		const dialog = await openDialog(user, "Bakery");
		const tier = within(dialog).getByRole("region", { name: "Upgrade" });
		// The button and one line: no Tier heading or block of changes (admin, 14 Dec 2026).
		expect(within(dialog).queryByRole("heading", { name: "Tier" })).toBeNull();
		expect(within(tier).getByText("Tier 2: 3 slots · 20% faster · unlocks cookies")).toBeTruthy();
		expect(
			within(dialog).getByRole("button", { name: "Start cookies" }).getAttribute("aria-disabled"),
		).toBe("true");

		await user.click(within(tier).getByRole("button", { name: "Upgrade to tier 2 for 100 coins" }));
		const ask = within(tier).getByRole("group", { name: "Upgrade the bakery?" });
		// What the tier brings stays; neither the price nor the coins left (admin, 28 Dec 2026).
		expect(within(tier).getByText("Tier 2: 3 slots · 20% faster · unlocks cookies")).toBeTruthy();
		expect(tier.textContent).not.toMatch(/100|150|50 coins/);
		await user.click(within(ask).getByRole("button", { name: "Cancel" }));
		expect(harness.fake.sends).toHaveLength(0);
		await user.click(within(tier).getByRole("button", { name: "Upgrade to tier 2 for 100 coins" }));
		// The second tap of a double tap on the first Upgrade lands here, and buys nothing (#1567).
		await user.click(within(tier).getByRole("button", { name: "Upgrade" }));
		expect(harness.fake.sends).toHaveLength(0);

		await new Promise((resolve) => setTimeout(resolve, 500));
		await user.click(within(tier).getByRole("button", { name: "Upgrade" }));

		expect(harness.fake.sends[0]?.request.action).toEqual({
			type: "buyTier",
			facility: 1,
			tier: 2,
		});
		expect(within(dialog).getByText("Tier 2 of 3 · 3 slots")).toBeTruthy();
		expect(
			within(tier).getByRole("button", { name: "Upgrade to tier 3 for 200 coins" }),
		).toBeTruthy();
		expect(
			within(within(dialog).getByRole("list", { name: "Queue" })).getAllByRole("listitem"),
		).toHaveLength(3);
		await user.click(within(dialog).getByRole("button", { name: "Start cookies" }));
		expect(within(dialog).getByRole("img", { name: /^Cookies, running/ })).toBeTruthy();
	});

	it.each([
		{ why: "coins fall short", xp: 200, coins: 40, reason: "Needs 60 more coins." },
		{
			why: "the Level is too low",
			xp: 145,
			coins: 500,
			reason: "Unlocks at Level 8.",
		},
	])(
		"turns Upgrade off, with the sim's reason in its tooltip, when $why",
		async ({ xp, coins, reason }) => {
			const user = await renderFarm({ xp, coins, facilities: [owned(1), owned(1)] });
			const tier = within(await openDialog(user, "Bakery")).getByRole("region", {
				name: "Upgrade",
			});

			const upgrade = within(tier).getByRole("button", { name: "Upgrade to tier 2 for 100 coins" });
			expect(upgrade.getAttribute("aria-disabled")).toBe("true");
			await user.click(upgrade);
			expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe(reason);
			expect(within(tier).queryByRole("group")).toBeNull();
			expect(harness.fake.sends).toHaveLength(0);
		},
	);

	it("says Fully upgraded at the top tier, on a button that is off", async () => {
		const user = await renderFarm({ coins: 500, facilities: [owned(3), owned(1)] });
		const tier = within(await openDialog(user, "Feed mill")).getByRole("region", {
			name: "Upgrade",
		});

		expect(within(tier).getByRole("button", { name: "Fully upgraded" })).toHaveProperty(
			"disabled",
			true,
		);
	});
});

describe("FacilityPopover, the add-ons (#942, #1144)", () => {
	afterEach(() => {
		localStorage.clear();
	});

	it("shows a locked add-on with a lock and the Level to reach on a press", async () => {
		const user = await renderFarm({ xp: 145, coins: 500 });
		const dialog = await openDialog(user, "Feed mill");
		const addOns = within(dialog).getByRole("region", { name: "Add-ons" });

		const loop = within(addOns).getByRole("button", { name: "Loop, locked" });
		expect(loop.getAttribute("aria-disabled")).toBe("true");
		expect(within(addOns).getByRole("button", { name: "Buy Auto Collect" })).toBeTruthy();
		await user.click(loop);
		expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe(
			"Reach Level 10 to unlock",
		);
		expect(harness.fake.sends).toHaveLength(0);
	});

	it("says why it can't be bought on a press when coins fall short, with no confirm", async () => {
		const user = await renderFarm({ xp: 380, coins: 30 });
		const dialog = await openDialog(user, "Feed mill");

		await user.click(within(dialog).getByRole("button", { name: "Buy Loop" }));

		expect(screen.getByRole("tooltip", { hidden: true }).textContent).toMatch(
			/^Loop · 80 coins\. .+ Needs 50 more coins\.$/,
		);
		expect(within(dialog).queryByRole("group", { name: "Buy Loop?" })).toBeNull();
		expect(harness.fake.sends).toHaveLength(0);
	});

	it("buys Auto Collect after a confirm under its icon, which moves finished goods with no Collect", async () => {
		const user = await renderFarm({ xp: 380, coins: 500 });
		const dialog = await openDialog(user, "Feed mill");

		await user.click(within(dialog).getByRole("button", { name: "Buy Auto Collect" }));
		const ask = within(dialog).getByRole("group", { name: "Buy Auto Collect?" });
		expect(ask.textContent).toContain("60");
		await user.click(within(ask).getByRole("button", { name: "Cancel" }));
		expect(harness.fake.sends).toHaveLength(0);
		await user.click(within(dialog).getByRole("button", { name: "Buy Auto Collect" }));
		await user.click(within(dialog).getByRole("button", { name: "Buy Auto Collect for 60 coins" }));
		expect(harness.fake.sends[0]?.request.action).toEqual({
			type: "buyAddOn",
			facility: 0,
			addOn: "collector",
		});
		expect(within(dialog).getByRole("switch", { name: "Auto Collect" })).toHaveProperty(
			"checked",
			true,
		);
		expect(harness.store.getState().predicted?.coins).toBe(440);

		await user.click(within(dialog).getByRole("button", { name: "Start chicken feed" }));
		act(() => {
			vi.advanceTimersByTime(60_000);
		});

		expect(selectStorage(harness.store.getState())?.barn.goods["chickenFeed"]).toBe(2);
		expect(within(dialog).getAllByRole("button", { name: "Free slot: add a recipe" })).toHaveLength(
			2,
		);
		expect(screen.queryByRole("button", { hidden: true, name: /^Collect / })).toBeNull();
	});

	it("switches a bought add-on off and on with setAddOn", async () => {
		const looping = { loop: true, collector: false } as const;
		const mill = { ...owned(1), addOns: looping, enabled: looping, loopRecipe: "chickenFeed" };
		const user = await renderFarm({ xp: 380, facilities: [mill, owned(2)] });
		const dialog = await openDialog(user, "Feed mill");
		const loop = within(dialog).getByRole("switch", { name: "Loop" });
		expect(loop).toHaveProperty("checked", true);

		await user.click(loop);

		expect(harness.fake.sends[0]?.request.action).toEqual({
			type: "setAddOn",
			facility: 0,
			addOn: "loop",
			on: false,
		});
		expect(within(dialog).getByRole("switch", { name: "Loop" })).toHaveProperty("checked", false);
	});

	it("buys the Loop, which loops the recipe started, in a free slot and after a Collect", async () => {
		const user = await renderFarm({ xp: 380, coins: 500 });
		const dialog = await openDialog(user, "Feed mill");

		await user.click(within(dialog).getByRole("button", { name: "Buy Loop" }));
		await user.click(within(dialog).getByRole("button", { name: "Buy Loop for 80 coins" }));
		expect(harness.fake.sends[0]?.request.action).toEqual({
			type: "buyAddOn",
			facility: 0,
			addOn: "loop",
		});
		await user.click(within(dialog).getByRole("button", { name: "Start chicken feed" }));
		act(() => {
			vi.advanceTimersByTime(1_000);
		});

		// The Loop's card stands in the queue's place, its running job's wheat already taken.
		expect(within(dialog).getByRole("group", { name: "Chicken feed, looped" })).toBeTruthy();
		expect(selectStorage(harness.store.getState())?.silo.goods["wheat"]).toBe(6);

		// The queue is full, so the Loop waits; a Collect frees a slot and it restarts the recipe.
		act(() => {
			vi.advanceTimersByTime(60_000);
		});
		await closeDialog(user, "Feed mill");
		await user.click(
			screen.getByRole("button", { name: "Collect 2 chicken feed from the feed mill" }),
		);
		const reopened = await openDialog(user, "Feed mill");
		expect(within(reopened).getByRole("group", { name: "Chicken feed, looped" })).toBeTruthy();
		expect(selectStorage(harness.store.getState())?.silo.goods["wheat"]).toBe(4);
	});
});
