import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { currentContent, currentRulesVersion, type FarmState } from "@sunny-pastures/sim";

import { clientSim as sim } from "@/client/sim";
import { setUpServedArt } from "@/client/sprites/tests/servedArt";
import { createFarmStore, selectLevel, type FarmStore } from "@/client/store";
import { accept, createFakeApi, failure, type FakeApi } from "@/client/store/tests/fakeApi";
import { renderWithStore } from "@/client/store/tests/held";
import { readLevelUnlocks } from "@/client/unlocks";
import type { FarmEnvelope } from "@/contract";

import { LevelUp, type LevelUpProps } from "../index";

const start = 1_000_000;
const shownKey = "sunny-pastures:level-shown";
const harvest = { type: "harvest", plot: 0 } as const;

/** A farm at `xp`, its first plot holding ripe wheat: a harvest gives 1 XP (`currentContent`). */
function farmAt(xp: number): FarmEnvelope {
	const farm = sim.advance(sim.newFarm("farm-test"), start);
	const plots = farm.plots.map((plot, i) => (i === 0 ? { status: "ready", crop: "wheat" } : plot));
	const state: FarmState = { ...farm, xp, plots: plots as FarmState["plots"] };
	return { seq: 0, at: start, state, rulesVersion: currentRulesVersion };
}

let fake: FakeApi;
let store: ReturnType<typeof createFarmStore>;
const state = (): FarmStore => store.getState();

beforeEach(() => {
	localStorage.clear();
	// Only the farm's clock is fake: React Aria and user-event keep their real timers.
	vi.useFakeTimers({ now: start, toFake: ["Date", "setInterval", "clearInterval"] });
});

afterEach(() => {
	store.getState().stop();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** Renders the dialog over a store that loads `farm`, with the Level last shown already stored. */
async function setup(farm: FarmEnvelope, shown: string | null, props: LevelUpProps = {}) {
	if (shown !== null) localStorage.setItem(shownKey, shown);
	fake = createFakeApi();
	store = createFarmStore({ api: fake.api });
	renderWithStore(<LevelUp {...props} />, store);
	const loading = state().load();
	await act(() => fake.loads[0]?.answer({ ok: true, farm }));
	await act(() => loading);
}

/** Harvests the first plot, and answers it as the server would on `farm`. */
async function harvestConfirmed(farm: FarmEnvelope) {
	act(() => {
		state().act(harvest);
	});
	await act(() => fake.sends[0]?.answer(accept(farm, harvest, start)));
}

/** Harvests to a predicted Level 2, which the server hasn't answered yet. */
function harvestToLevel2() {
	act(() => {
		state().act(harvest);
	});
	expect(selectLevel(state())).toBe(2);
}

/** Delivers the first order from a farm 1 XP short of Level 2. */
async function setupDelivery() {
	const farm = farmAt(7);
	await setup({ ...farm, state: { ...farm.state, silo: { wheat: 40 } } }, "1");
	deliver();
}

function deliver() {
	act(() => {
		state().act({ type: "deliver", slot: 0 });
	});
}

/** The server refuses the first action sent: the Level rolls back and isn't marked as shown. */
async function refuseFirst() {
	await act(() => fake.sends[0]?.answer(failure("refused")));
	expect(selectLevel(state())).toBe(1);
	expect(localStorage.getItem(shownKey)).toBe("1");
}

describe("LevelUp", () => {
	it("opens once a harvest that crosses Level 2 is confirmed, naming the feed mill", async () => {
		const farm = farmAt(7);
		await setup(farm, "1");

		harvestToLevel2();
		expect(screen.queryByRole("dialog")).toBeNull();

		await act(() => fake.sends[0]?.answer(accept(farm, harvest, start)));

		const dialog = screen.getByRole("dialog", { name: "You reached Level 2" });
		expect(within(dialog).getByRole("button", { name: /^Feed mill\. Turns wheat/ })).toBeTruthy();
		expect(within(dialog).getByText("+20 coins")).toBeTruthy();
		expect(localStorage.getItem(shownKey)).toBe("1");
	});

	it("never opens for a refused harvest, whose predicted Level rolls back", async () => {
		await setup(farmAt(7), "1");

		act(() => {
			state().act(harvest);
		});
		await refuseFirst();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("opens at once for a delivery, and closes again if the server refuses it", async () => {
		await setupDelivery();
		expect(screen.getByRole("dialog", { name: "You reached Level 2" })).toBeTruthy();

		await refuseFirst();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("waits for the server on a harvest that crosses the Level after a refused delivery", async () => {
		await setupDelivery();
		await refuseFirst();

		harvestToLevel2();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("shows the Level again if the delivery is refused after Continue and a later one goes", async () => {
		await setupDelivery();
		await userEvent.click(screen.getByRole("button", { name: "Continue" }));
		await refuseFirst();

		deliver();
		expect(screen.getByRole("dialog", { name: "You reached Level 2" })).toBeTruthy();
	});

	it("closes on Continue and stores the Level shown, so a reload doesn't open it again", async () => {
		const farm = farmAt(7);
		await setup(farm, "1");
		await harvestConfirmed(farm);

		await userEvent.click(screen.getByRole("button", { name: "Continue" }));

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(localStorage.getItem(shownKey)).toBe("2");
	});

	it("closes on Escape and stores the Level shown, as Continue does", async () => {
		const farm = farmAt(7);
		await setup(farm, "1");
		await harvestConfirmed(farm);

		await userEvent.keyboard("{Escape}");

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(localStorage.getItem(shownKey)).toBe("2");
	});

	it("opens on load when the Level is higher than the one last shown, as one level-up of each Level", async () => {
		await setup(farmAt(35), "1");

		const dialog = screen.getByRole("dialog", { name: "You reached Level 3" });
		expect(within(dialog).getByText("+50 coins")).toBeTruthy();
		const [big, small] = within(dialog).getAllByRole("list");
		if (big === undefined || small === undefined) throw new Error("A list of pictures is missing.");
		expect(within(big).getByRole("button", { name: /^Bakery\./ })).toBeTruthy();
		expect(within(small).getByRole("button", { name: /^Feed mill\./ })).toBeTruthy();
	});

	it("says what a picture is on a tap, and does nothing else (#1293)", async () => {
		const farm = farmAt(7);
		await setup(farm, "1");
		await harvestConfirmed(farm);
		const user = userEvent.setup();

		await user.click(screen.getByRole("button", { name: /^Feed mill\./ }));
		// The modal hides what React Aria adds outside it, which the picture still describes itself by.
		const tip = screen.getByRole("tooltip", { hidden: true });
		expect(tip.textContent).toBe("Feed millTurns wheat into feed for your chickens.");
		expect(tip.querySelectorAll("img")).toHaveLength(2); // wheat → chicken feed
		expect(screen.getByRole("dialog")).toBeTruthy();
	});

	it.each([
		{ level: 2, names: ["Feed mill", "Chicken pen", "One more order"] },
		{ level: 5, names: ["Cow feed", "Bigger barn", "New in orders"] },
		{ level: 6, names: ["Auto Collect", "One more chicken"] },
		{ level: 14, names: ["One more cow", "Feed mill upgrade", "One more order"] },
	])("shows a picture for each unlock of Level $level (#1425)", async ({ level, names }) => {
		const xp = currentContent.levels[level - 1]?.xp ?? 0;
		await setup(farmAt(xp), String(level - 1));

		const pictures = within(screen.getByRole("dialog")).getAllByRole("listitem");
		expect(pictures).toHaveLength(readLevelUnlocks(level)?.unlocks.length ?? 0);
		for (const name of names) {
			expect(screen.getByRole("button", { name: new RegExp(`^${name}\\.`) })).toBeTruthy();
		}
	});

	it("tells its owner the top Level it closed at, for the account's nudge (#1249)", async () => {
		const onClose = vi.fn();
		await setup(farmAt(35), "1", { onClose });
		expect(onClose).not.toHaveBeenCalled();

		await userEvent.click(screen.getByRole("button", { name: "Continue" }));
		expect(onClose).toHaveBeenCalledWith(3);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("says it is closed once it has checked the Level, and as it opens and closes (#1439)", async () => {
		const onLevelChange = vi.fn();
		const farm = farmAt(7);
		await setup(farm, "1", { onLevelChange });
		expect(onLevelChange.mock.calls).toEqual([[null, 1]]);

		await harvestConfirmed(farm);
		await userEvent.click(screen.getByRole("button", { name: "Continue" }));
		expect(onLevelChange.mock.calls).toEqual([
			[null, 1],
			[2, 1],
			[null, 2],
		]);
	});

	it("stays closed on a first visit, and remembers the Level it found", async () => {
		await setup(farmAt(35), null);

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(localStorage.getItem(shownKey)).toBe("3");
	});

	it("stays closed when the stored Level is above the farm's, which is another farm's", async () => {
		await setup(farmAt(0), "5");

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(localStorage.getItem(shownKey)).toBe("1");
	});

	it("still opens, and closes for good, when the browser blocks storage", async () => {
		const blocked = () => {
			throw new DOMException("The storage is blocked.", "SecurityError");
		};
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
		const farm = farmAt(7);
		await setup(farm, null);
		await harvestConfirmed(farm);

		await userEvent.click(screen.getByRole("button", { name: "Continue" }));

		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("the level-up's crate (#1580)", () => {
	const { serveFrom, settle } = setUpServedArt();
	const readCrate = () => document.querySelector("[data-crate] img")?.getAttribute("src");

	it("shows its shut picture, then its open one as it opens", async () => {
		const open = serveFrom("level-crate", "level-crate-open.webp");
		const shut = open.replace("-open", "");
		await setup(farmAt(20), "1");
		await settle(shut, true);
		expect(readCrate()).toBe(shut);

		fireEvent.pointerDown(screen.getByRole("dialog"));
		await settle(open, true);
		expect(readCrate()).toBe(open);
	});

	it("keeps the shut picture without an open one, and the farm's crate without either", async () => {
		const open = serveFrom("level-crate-missing", "level-crate-open.webp");
		const shut = open.replace("-open", "");
		await setup(farmAt(20), "1");
		expect(readCrate()).toMatch(/order-board\.webp$/);

		await settle(shut, true);
		fireEvent.pointerDown(screen.getByRole("dialog"));
		await settle(open, false);
		expect(readCrate()).toBe(shut);
	});
});
