import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { currentRulesVersion, type Action, type FarmState } from "@sunny-pastures/sim";

import { clientSim as sim } from "@/client/sim";
import { useFarmHarness } from "@/client/store/tests/clock";
import { renderWithStore } from "@/client/store/tests/held";

import Game from "../index";

const hour = 3_600_000;
const away = 8 * hour;
const confirmedAt = 1_000_000;
const harness = useFarmHarness(confirmedAt + away);

/** A farm with a crop planted, a job started and a chicken fed at `at`: all take under 8 h. */
function buildBusyFarm(at: number): FarmState {
	const start: FarmState = {
		...sim.newFarm("farm-cues"),
		silo: { wheat: 10 },
		barn: { chickenFeed: 1 },
		pens: [{ trough: 0, animals: [{ status: "idle" }], products: 0 }, null],
		facilities: [
			{ tier: 1, jobs: [], lastRecipe: null, addOns: { loop: false, collector: false } },
			{ tier: 2, jobs: [], lastRecipe: null, addOns: { loop: false, collector: false } },
			null,
		],
	};
	const actions: Action[] = [
		{ type: "plant", plot: 0, crop: "wheat" },
		{ type: "startJob", facility: 0, recipe: "chickenFeed" },
		{ type: "feed", pen: 0 },
	];
	return actions.reduce((state, action) => {
		const result = sim.apply(state, action, at);
		if (!result.ok) throw new Error(result.reason);
		return result.state;
	}, start);
}

async function loadFarmConfirmedAt(at: number) {
	renderWithStore(<Game />, harness.store);
	const state = buildBusyFarm(at);
	await act(() =>
		harness.fake.loads[0]?.answer({
			ok: true,
			farm: { seq: 0, at, state, rulesVersion: currentRulesVersion },
		}),
	);
}

function loadAwayFarm() {
	return loadFarmConfirmedAt(confirmedAt);
}

function stubMotion(isReduced: boolean) {
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: isReduced && query === "(prefers-reduced-motion: reduce)",
		// The HUD follows the phone query as the screen turns (#1230).
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	}));
}

/** Loads the away farm and taps the chicken pen's token, which holds its one egg. */
async function loadAndCollectEgg() {
	stubMotion(false);
	await loadAwayFarm();
	const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
	await user.click(screen.getByRole("button", { name: "Collect 1 egg from the chicken pen" }));
}

/** Lays out a 256 px lot drawn at zoom 0.5, 200 screen px down, and every picture at `art`. */
function stubBoxes(art: { readonly y: number; readonly height: number }): () => void {
	const boxes = vi
		.spyOn(HTMLElement.prototype, "getBoundingClientRect")
		.mockImplementation(function (this: HTMLElement) {
			return this instanceof HTMLImageElement
				? DOMRect.fromRect({ x: 0, width: 100, ...art })
				: DOMRect.fromRect({ x: 0, y: 200, width: 128, height: 74 });
		});
	const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(256);
	return () => {
		boxes.mockRestore();
		width.mockRestore();
	};
}

/** Waits `ms` of real time: the harness fakes only the clock and the intervals. */
function waitFor(ms: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}

/** The text of each plain line rising off the board, in page order. */
function listRisingWords(): readonly string[] {
	return [...document.querySelectorAll('[data-tone="plain"]')].map((words) => words.textContent);
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("attention cues", () => {
	it("shows every cue on load for a farm confirmed 8 hours ago, with no pop-up or banner (#1053)", async () => {
		stubMotion(false);
		await loadAwayFarm();

		// A ripe plot says it with its picture and its hop, and no label over it (#1178).
		const plot = screen.getByRole("button", { name: /^Harvest the wheat on plot 1$/ });
		expect(plot.getAttribute("data-motion")).toBe("hop");
		expect(plot.closest("div")?.querySelector("[data-tone]")).toBeNull();
		expect(screen.queryByText("ready")).toBeNull();
		// A building's and a pen's finished goods wait in a token, with no "N ready" badge (#1054).
		expect(screen.getByRole("button", { name: "Collect 2 chicken feed from the feed mill" }));
		expect(screen.getByRole("button", { name: "Collect 1 egg from the chicken pen" }));
		expect(screen.queryByText(/\d+ ready$/)).toBeNull();

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(screen.queryByRole("region", { name: "While you were away" })).toBeNull();
	});

	it("removes a token once one tap collects its goods", async () => {
		await loadAndCollectEgg();
		// The token pops for 220 ms (a real timer), then is gone.
		await act(() => waitFor(220));

		expect(screen.queryByRole("button", { name: /^Collect 1 egg/ })).toBeNull();
		// Said in words, since "+1 egg" is decoration (BASE-03).
		const said = screen.getAllByRole("status").map((region) => region.textContent);
		expect(said).toContain("Collected 1 egg.");
		expect(screen.queryByRole("dialog")).toBeNull();
		// The ripe plot still waits, hopping.
		const plot = screen.getByRole("button", { name: /^Harvest the wheat on plot 1$/ });
		expect(plot.getAttribute("data-motion")).toBe("hop");
		expect(screen.getByRole("button", { name: /^Collect 2 chicken feed/ })).toBeTruthy();
	});

	it("moves keyboard focus to the lot when the token goes (WCAG 2.4.3)", async () => {
		stubMotion(false);
		await loadAwayFarm();
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
		screen.getByRole("button", { name: "Collect 1 egg from the chicken pen" }).focus();

		await user.keyboard("{Enter}");
		await act(() => waitFor(240));

		expect(document.activeElement).toBe(screen.getByRole("button", { name: "Chicken pen" }));
	});

	it("stands the token above its pen's art with a gap, at any zoom (#1133)", async () => {
		// jsdom lays nothing out, so the boxes are stubbed: a 256 px lot drawn at zoom 0.5, its art's
		// top 90 screen px above the lot's, so 180 of the lot's px.
		const restoreBoxes = stubBoxes({ y: 110, height: 160 });
		try {
			stubMotion(false);
			await loadAwayFarm();

			const token = screen.getByRole("button", { name: "Collect 1 egg from the chicken pen" });
			const place = token.closest<HTMLElement>("[data-goods-place]");
			// Its bottom edge (translated up by its own height) 4 px above the art's top.
			expect(place?.style.top).toBe("-184px");
			expect(place?.className).toContain("-translate-y-full");
		} finally {
			restoreBoxes();
		}
	});

	it("stands the token over a composed pen at one height, not on its animals' or bubble's pictures", async () => {
		// With the art set, the pen has no picture of its own: every image in it is something else's.
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const restoreBoxes = stubBoxes({ y: 260, height: 74 });
		try {
			stubMotion(false);
			await loadAwayFarm();

			const token = screen.getByRole("button", { name: "Collect 1 egg from the chicken pen" });
			expect(token.closest<HTMLElement>("[data-goods-place]")?.style.top).toBe("-42px");
		} finally {
			restoreBoxes();
			vi.unstubAllEnvs();
		}
	});

	it("flies the collected goods to Storage, which bumps and shows what landed", async () => {
		await loadAndCollectEgg();
		// The egg's picture and "+1" rise at the pen, with no goods name (#1133).
		expect(listRisingWords()).toEqual(["+1"]);
		expect(screen.queryByText(/\+1 egg/)).toBeNull();
		// After the 220 ms pop, one piece flies for the Fly floor, 650 ms, since jsdom lays nothing out
		// and the flight has no length (#1164; real timers).
		await act(() => waitFor(240));
		expect(document.querySelectorAll("[data-flight] > span")).toHaveLength(1);
		await act(() => waitFor(880));

		expect(document.querySelector("[data-flight]")).toBeNull();
		expect(listRisingWords()).toEqual(["+1", "+1"]);
		const landed = screen.getByRole("button", { name: "Storage" }).nextElementSibling;
		expect(landed?.querySelector("img")?.getAttribute("src")).toMatch(/egg\.svg$/);
		const tile = screen.getByRole("button", { name: "Storage" }).firstElementChild;
		expect(tile?.className).toContain("tile-bump");
	});

	it("puts no attention badge on the map under reduced motion, and still waves the tokens", async () => {
		stubMotion(true);
		await loadAwayFarm();

		// The Orders tile keeps its count, outside the map; a ripe plot carries none (#1178).
		const map = screen.getByRole("group", { name: "Farm map" });
		expect(map.querySelectorAll("[data-tone='attention']")).toHaveLength(0);
		// The tile, not the stall's bell, whose name goes on "Orders:" (#1275).
		expect(
			screen.getByRole("button", { name: /^Orders(?!:)/ }).querySelector("[data-tone='attention']"),
		).not.toBeNull();
		// The stall's bell rings for every player, as the pen's feed does (#1275, admin in #1231).
		const bell = screen.getByRole("button", { name: /^Orders: / });
		expect(bell.querySelector("img[class*='feed-ring']")).not.toBeNull();
		// The map's motion is on for every player (BASE-03, changed 14 Dec 2026).
		const pieces = map.querySelectorAll("[data-piece]");
		expect(pieces.length).toBeGreaterThan(0);
		for (const piece of pieces) expect(piece.className).toContain("goods-wave");
	});

	it("shows no cue or token on a growing plot, a running job or a pen with no eggs waiting", async () => {
		stubMotion(false);
		// Confirmed at the clock's own time: nothing has had time to finish.
		await loadFarmConfirmedAt(confirmedAt + away);

		const map = screen.getByRole("group", { name: "Farm map" });
		expect(map.querySelectorAll("[data-tone='attention']")).toHaveLength(0);
		expect(screen.queryByRole("button", { name: /^Collect / })).toBeNull();

		for (const name of [/^Plot 1: wheat, growing$/, /^Feed mill$/, /^Chicken pen$/]) {
			expect(screen.getByRole("button", { name })).toBeTruthy();
		}
		expect(screen.queryByText("ready")).toBeNull();
	});
});
