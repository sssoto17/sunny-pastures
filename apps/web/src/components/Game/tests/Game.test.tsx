import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { currentRulesVersion } from "@sunny-pastures/sim";

import {
	createApi,
	type ActionRequest,
	type ActionResult,
	type Api,
	type LoadResult,
} from "@/client/api";
import { artUrl } from "@/client/art/tests/artUrl";
import { clientSim as sim } from "@/client/sim";
import { artPictureNames, listSpriteUrls, pictureWaitCap } from "@/client/sprites";
import { stubDecode, type DecodeStub } from "@/client/sprites/pictures/tests/decode";
import { createFarmStore } from "@/client/store";
import { renderWithStore, setFarmFields } from "@/client/store/tests/held";

import { getLotTile } from "../../map/tests/press";
import Game from "../index";

const farm: Extract<LoadResult, { ok: true }> = {
	ok: true,
	farm: { seq: 0, at: 1_000, state: sim.newFarm("farm-game"), rulesVersion: currentRulesVersion },
	name: "Clover",
};
const failed: LoadResult = {
	ok: false,
	error: "internal",
	message: "The server could not load your farm.",
	retryAfterMs: null,
};

/** Renders the game over an API whose `loadFarm` answers from `results`, one per call. */
function setup(...results: LoadResult[]) {
	const calls: number[] = [];
	const api: Api = {
		loadFarm: () => {
			calls.push(calls.length);
			return Promise.resolve(results[calls.length - 1] ?? failed);
		},
		sendAction: () => Promise.reject(new Error("The game sends nothing yet.")),
		setName: () => Promise.reject(new Error("The game names no one here.")),
	};
	renderWithStore(<Game />, createFarmStore({ api }));
	return calls;
}

describe("Game", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it("tells the player, in a status message, that their farm is loading", async () => {
		setup(farm);

		expect(screen.getByRole("status").textContent).toBe("Loading your farm…");
		// Let the load finish inside the test, so its update isn't left outside act.
		await screen.findByRole("group", { name: "Farm map" });
	});

	it("shows the error message with a Try again button when the farm fails to load", async () => {
		setup(failed);

		expect((await screen.findByRole("alert")).textContent).toBe(
			"The server could not load your farm.",
		);
		expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
	});

	it("shows Try again, not loading for good, when the session throws during sign-in (#684)", async () => {
		const logged: unknown[][] = [];
		vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
			logged.push(args);
		});
		// Thrown synchronously, as `getBrowserSession` does when the game isn't configured.
		const throwing = (): Promise<string | null> => {
			throw new Error("A fake sign-in error.");
		};
		const store = createFarmStore({
			api: createApi({
				fetch: () => Promise.reject(new Error("The test sends no request.")),
				session: { getAccessToken: throwing, refreshAccessToken: throwing },
			}),
		});
		renderWithStore(<Game />, store);

		expect((await screen.findByRole("alert")).textContent).toBe(
			"Your farm could not be loaded. Please try again.",
		);
		expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
		expect(store.getState().status).toBe("error");
		expect(logged).toHaveLength(1);
		await expect(store.getState().load()).resolves.toBeUndefined();
	});

	it("says the farm can't be reached, not an empty farm, when the session has no token (#882)", async () => {
		let token: string | null = null;
		const requests: string[] = [];
		const store = createFarmStore({
			api: createApi({
				fetch: (path) => {
					requests.push(path);
					// The body as the server sends it, the name in `player` (#872).
					return Promise.resolve(Response.json({ ...farm, player: { name: "Clover" } }));
				},
				session: {
					getAccessToken: () => Promise.resolve(token),
					refreshAccessToken: () => Promise.resolve(token),
				},
			}),
		});
		renderWithStore(<Game />, store);

		expect((await screen.findByRole("alert")).textContent).toBe(
			"Your farm could not be reached. Wait a moment, then try again.",
		);
		expect(screen.queryByRole("group", { name: "Farm map" })).toBeNull();
		expect(requests).toEqual([]);

		token = "old-player";
		await userEvent.click(screen.getByRole("button", { name: "Try again" }));

		expect(await screen.findByRole("group", { name: "Farm map" })).toBeTruthy();
		expect(requests).toEqual(["/api/farm"]);
	});

	it("loads again when the player presses Try again, and shows the farm if it works", async () => {
		const calls = setup(failed, farm);

		await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

		expect(await screen.findByRole("group", { name: "Farm map" })).toBeTruthy();
		expect(calls).toHaveLength(2);
	});

	it("reloads the page, instead of loading the farm again, when the rules version differs", async () => {
		const reload = vi.fn();
		vi.stubGlobal("location", { reload });
		const newer = { ...farm.farm, rulesVersion: currentRulesVersion + 1 };
		const calls = setup({ ...farm, farm: newer });

		expect((await screen.findByRole("alert")).textContent).toBe(
			"The game has been updated. Please reload to update.",
		);
		expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
		await userEvent.click(screen.getByRole("button", { name: "Reload" }));

		expect(reload).toHaveBeenCalledOnce();
		expect(calls).toHaveLength(1);
	});

	it("shows the farm map, and an empty status, once the farm is ready", async () => {
		setup(farm);

		expect(await screen.findByRole("group", { name: "Farm map" })).toBeTruthy();
		// The reconnecting live region stays in the page, empty while connected (MUST-12.5).
		expect(screen.getByRole("status").textContent).toBe("");
	});

	it("shows the HUD over the map once the farm is ready, and its refusals as toasts", async () => {
		const api: Api = {
			loadFarm: () => Promise.resolve(farm),
			sendAction: () => Promise.reject(new Error("The game sends nothing yet.")),
			setName: () => Promise.reject(new Error("The game names no one here.")),
		};
		const store = createFarmStore({ api });
		renderWithStore(<Game />, store);

		expect(await screen.findByRole("region", { name: "Farm status" })).toBeTruthy();

		setFarmFields(store, { lastRefusal: "Nothing is ready to harvest." });

		const alert = screen.getByRole("alert");
		expect(alert.textContent).toBe("Nothing is ready to harvest.");
		// A refusal is a danger toast (#847).
		expect(alert.closest("[data-tone]")?.getAttribute("data-tone")).toBe("danger");
	});

	it("sends a lot's Buy through the store, and shows the lot bought at once", async () => {
		// A first visit: a Level shown by an earlier test would open the level-up dialog over the map.
		localStorage.clear();
		const ready = { ...sim.newFarm("farm-buy"), coins: 500, xp: 10 };
		const sent: ActionRequest[] = [];
		const unanswered: ((result: ActionResult) => void)[] = [];
		const api: Api = {
			loadFarm: () =>
				Promise.resolve({
					ok: true,
					farm: { seq: 0, at: 1_000, state: ready, rulesVersion: currentRulesVersion },
					name: "Clover",
				}),
			setName: () => Promise.reject(new Error("The game names no one here.")),
			sendAction: (request) => {
				sent.push(request);
				// Left unanswered: the predicted farm shows the buy before the server confirms it.
				return new Promise((resolve) => {
					unanswered.push(resolve);
				});
			},
		};
		renderWithStore(<Game />, createFarmStore({ api }));

		await screen.findByRole("group", { name: "Farm map" });
		await userEvent.click(getLotTile(/^Buy Chicken pen, /));
		await userEvent.click(screen.getByRole("button", { name: /^Buy for/ }));

		expect(sent.map((request) => request.action)).toEqual([{ type: "buyPen", pen: 0 }]);
		expect(screen.getByRole("button", { name: "Chicken pen" })).toBeTruthy();
		expect(unanswered).toHaveLength(1);
	});

	it("opens the HUD's storage dialog, both stores in it, from the map's barn (#950, #1265)", async () => {
		localStorage.clear();
		setup(farm);
		await screen.findByRole("group", { name: "Farm map" });

		await userEvent.click(getLotTile("Barn"));
		const dialog = screen.getByRole("dialog", { name: "Storage" });
		const stores = within(dialog).getByRole("list", { name: "Stores" });
		expect(
			within(stores)
				.getAllByRole("button")
				.map((card) => card.textContent),
		).toEqual([expect.stringContaining("Barn"), expect.stringContaining("Silo")]);
		// The one dialog: it is the HUD's own, so closing it leaves no second copy behind.
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
		await userEvent.click(within(dialog).getByRole("button", { name: "Close Storage" }));
		await userEvent.click(screen.getByRole("button", { name: "Storage" }));
		expect(screen.getAllByRole("dialog", { name: "Storage" })).toHaveLength(1);
	});

	it("opens the HUD's order board from the map's order stall (#950)", async () => {
		localStorage.clear();
		setup(farm);
		await screen.findByRole("group", { name: "Farm map" });

		await userEvent.click(getLotTile("Order stall"));

		expect(screen.getAllByRole("dialog")).toEqual([screen.getByRole("dialog", { name: "Orders" })]);
	});

	it("opens the barn and the order stall from the keyboard, as any other lot", async () => {
		localStorage.clear();
		const user = userEvent.setup();
		setup(farm);
		await screen.findByRole("group", { name: "Farm map" });

		act(() => {
			screen.getByRole("button", { name: "Order stall" }).focus();
		});
		await user.keyboard("{Enter}");
		expect(screen.getByRole("dialog", { name: "Orders" })).toBeTruthy();
		await user.keyboard("{Escape}");

		act(() => {
			screen.getByRole("button", { name: "Barn" }).focus();
		});
		await user.keyboard(" ");
		expect(screen.getByRole("dialog", { name: "Storage" })).toBeTruthy();
	});

	it("shows the Orders button over the map once the farm is ready", async () => {
		setup(farm);

		expect(await screen.findByRole("button", { name: /^Orders/ })).toBeTruthy();
	});
});

describe("Game with the art set (#1295)", () => {
	const art = "https://art.example.test/sprites";
	let decode: DecodeStub;
	beforeEach(() => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", art);
		decode = stubDecode();
	});
	afterEach(() => {
		decode.restore();
		vi.unstubAllEnvs();
		vi.useRealTimers();
	});

	/** Whether "Loading your farm…" still covers the screen. */
	function isLoading(): boolean {
		return screen.queryByText("Loading your farm…") !== null;
	}

	it("keeps the loading screen over the map until its pictures have decoded, then preloads the rest", async () => {
		setup(farm);
		const map = await screen.findByRole("group", { name: "Farm map", hidden: true });
		await waitFor(() => {
			expect(decode.requested.length).toBeGreaterThan(0);
		});
		expect(isLoading()).toBe(true);
		// Laid out under the cover, but out of reach of the keyboard and screen readers.
		expect(map.closest("[inert]")).not.toBeNull();

		const drawn = new Set(decode.requested.map((image) => image.src));
		await act(async () => {
			for (const url of drawn) decode.settle(url, true);
			await Promise.resolve();
		});
		await waitFor(() => {
			expect(isLoading()).toBe(false);
		});

		// Every other sprite and art picture (#1580) once, at low priority, none of those already drawn.
		await waitFor(() => {
			expect(decode.requested.some((image) => image.fetchPriority === "low")).toBe(true);
		});
		const preloaded = decode.requested.filter((image) => image.fetchPriority === "low");
		expect(new Set(preloaded.map((image) => image.src))).toEqual(
			new Set(
				[...listSpriteUrls(), ...artPictureNames.map((name) => artUrl(name))].filter(
					(url) => !drawn.has(url),
				),
			),
		);
		expect(new Set(preloaded.map((image) => image.src)).size).toBe(preloaded.length);
		expect(map.closest("[inert]")).toBeNull();
	});

	it("shows the map anyway at the cap when a picture never loads", async () => {
		vi.useFakeTimers();
		setup(farm);
		await act(() => vi.advanceTimersByTimeAsync(100));
		expect(isLoading()).toBe(true);

		await act(() => vi.advanceTimersByTimeAsync(pictureWaitCap));
		expect(isLoading()).toBe(false);
		expect(screen.getByRole("group", { name: "Farm map" })).toBeTruthy();
	});

	it("opens the level-up dialog only once the cover lifts, so it never takes focus behind it", async () => {
		vi.useFakeTimers();
		localStorage.setItem("sunny-pastures:level-shown", "1");
		const levelled: LoadResult = {
			ok: true,
			farm: {
				seq: 0,
				at: 1_000,
				state: { ...sim.newFarm("farm-level"), xp: 100_000 },
				rulesVersion: currentRulesVersion,
			},
			name: "Clover",
		};
		setup(levelled);
		await act(() => vi.advanceTimersByTimeAsync(100));
		expect(isLoading()).toBe(true);
		expect(screen.queryByRole("dialog", { hidden: true })).toBeNull();

		await act(() => vi.advanceTimersByTimeAsync(pictureWaitCap));
		expect(isLoading()).toBe(false);
		expect(screen.getByRole("dialog", { name: /^You reached Level/ })).toBeTruthy();
		localStorage.clear();
	});
});
