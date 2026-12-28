import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { currentRulesVersion, type Action, type OrderSlot, type Sim } from "@sunny-pastures/sim";

import type { FarmEnvelope } from "@/contract";

import { clientSim } from "../../sim";
import {
	createFarmStore,
	isOrderReady,
	listNeeds,
	selectCoins,
	selectFacility,
	selectLevel,
	selectLevelProgress,
	selectOrders,
	selectPen,
	selectPlot,
	selectReadyOrders,
	selectStorage,
	type FarmStore,
} from "../index";
import { accept, createFakeApi, failure, fakeName, newEnvelope, type FakeApi } from "./fakeApi";

const start = 1_000_000;
const plant0: Action = { type: "plant", plot: 0, crop: "wheat" };
const plant1: Action = { type: "plant", plot: 1, crop: "wheat" };

let fake: FakeApi;
let store: ReturnType<typeof createFarmStore>;

beforeEach(() => {
	vi.useFakeTimers({ now: start });
	fake = createFakeApi();
	store = createFarmStore({ api: fake.api });
});

afterEach(() => {
	store.getState().stop();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const state = (): FarmStore => store.getState();

/** Keeps what the store logs out of the test output, and returns it to assert on. */
function catchErrorLogs(): unknown[][] {
	const logged: unknown[][] = [];
	vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
		logged.push(args);
	});
	return logged;
}

async function loadReady(envelope = newEnvelope(start)) {
	const loading = state().load();
	await fake.loads[0]?.answer({ ok: true, farm: envelope });
	await loading;
	return envelope;
}

describe("load", () => {
	it("starts loading, then holds the confirmed farm, advanced to now", async () => {
		expect(state().status).toBe("loading");
		const envelope = await loadReady();
		expect(state()).toMatchObject({ status: "ready", confirmed: envelope, now: start });
		expect(selectCoins(state())).toBe(50);
	});

	it("advances a farm loaded after time away to now, with no extra request", async () => {
		const before = newEnvelope(start - 600_000);
		const planted = accept(before, plant0, start - 600_000);
		if (!planted.ok) throw new Error("unreachable");

		await loadReady(planted.farm);
		expect(selectPlot(0)(state())).toEqual({ status: "ready", crop: "wheat" });
		expect(fake.loads).toHaveLength(1);
		expect(fake.sends).toHaveLength(0);
	});

	it("runs the sim once to load a farm after time away: one advance, nothing else (#909)", async () => {
		const planted = accept(newEnvelope(start - 600_000), plant0, start - 600_000);
		if (!planted.ok) throw new Error("unreachable");
		const spies = (Object.keys(clientSim) as (keyof Sim)[]).map(
			(name) => [name, vi.spyOn(clientSim, name)] as const,
		);

		await loadReady(planted.farm);
		const ran = spies.flatMap(([name, spy]) => spy.mock.calls.map(() => name));
		expect(ran).toEqual(["advance"]);
	});

	it("never sets now before the farm's time (MUST-11.3)", async () => {
		await loadReady(newEnvelope(start + 5_000));
		expect(state().now).toBe(start + 5_000);
		vi.advanceTimersByTime(1_000);
		expect(state().now).toBe(start + 5_000);
	});

	it("ticks now every second", async () => {
		await loadReady();
		vi.advanceTimersByTime(1_000);
		expect(state().now).toBe(start + 1_000);
		vi.advanceTimersByTime(2_000);
		expect(state().now).toBe(start + 3_000);
	});

	it("keeps one clock tick when two loads overlap", async () => {
		const first = state().load();
		const second = state().load();
		await fake.loads[0]?.answer({ ok: true, farm: newEnvelope(start) });
		await fake.loads[1]?.answer({ ok: true, farm: newEnvelope(start) });
		await Promise.all([first, second]);
		state().stop();
		vi.advanceTimersByTime(5_000);
		expect(state().now).toBe(start);
	});

	it("sets the error status when the farm can't load", async () => {
		const loading = state().load();
		await fake.loads[0]?.answer(failure("network"));
		await loading;
		expect(state()).toMatchObject({ status: "error", error: "The server said network." });
	});

	it("resolves with the error status when loading throws, and logs what was thrown (#684)", async () => {
		const logged = catchErrorLogs();
		const thrown = new Error("Sign-in broke.");
		const failing = createFarmStore({
			api: { ...fake.api, loadFarm: () => Promise.reject(thrown) },
		});

		await expect(failing.getState().load()).resolves.toBeUndefined();
		expect(failing.getState()).toMatchObject({
			status: "error",
			error: "Your farm could not be loaded. Please try again.",
		});
		expect(logged).toEqual([["The farm could not be loaded:", thrown]]);
	});

	it("resolves with the error status when the loaded farm can't be predicted (#684)", async () => {
		const logged = catchErrorLogs();
		const broken = { ...newEnvelope(start), state: undefined } as unknown as FarmEnvelope;

		const loading = state().load();
		await fake.loads[0]?.answer({ ok: true, farm: broken });
		await expect(loading).resolves.toBeUndefined();
		expect(state()).toMatchObject({
			status: "error",
			error: "Your farm could not be loaded. Please try again.",
		});
		expect(logged).toHaveLength(1);
	});

	it("asks for a reload when the rules version differs", async () => {
		await loadReady(newEnvelope(start, currentRulesVersion + 1));
		expect(state().status).toBe("outdated");
		expect(state().error).toMatch(/reload to update/i);
		expect(state().predicted).toBeNull();
		vi.advanceTimersByTime(5_000);
		expect(state().now).toBe(0);
	});
});

describe("the display name (MUST-09.5, MUST-09.1; #872)", () => {
	it("holds no name until the farm loads, then the name the server answered", async () => {
		expect(state().name).toBeNull();

		await loadReady();

		expect(state().name).toBe(fakeName);
	});

	it("holds null for a first visit, then the name the server kept once it is set", async () => {
		const loading = state().load();
		await fake.loads[0]?.answer({ ok: true, farm: newEnvelope(start), name: null });
		await loading;
		expect(state().name).toBeNull();

		const setting = state().setName(" Clover ");
		expect(fake.names[0]?.request).toBe(" Clover ");
		await fake.names[0]?.answer({ ok: true, name: "Clover" });

		expect(await setting).toBeNull();
		expect(state().name).toBe("Clover");
	});

	it("returns the server's reason, and keeps no name, when the name is refused", async () => {
		const setting = state().setName("");
		await fake.names[0]?.answer(failure("bad_request"));

		expect(await setting).toBe("The server said bad_request.");
		expect(state().name).toBeNull();
	});

	it("returns a sentence, not a rejection, when the call throws", async () => {
		const logged = catchErrorLogs();
		vi.spyOn(fake.api, "setName").mockRejectedValue(new Error("A fake sign-in error."));

		expect(await state().setName("Sam")).toBe("Your name could not be saved. Please try again.");
		expect(logged).toHaveLength(1);
	});
});

describe("act", () => {
	it("shows the prediction before the server answers", async () => {
		await loadReady();
		state().act(plant0);
		expect(selectPlot(0)(state())).toMatchObject({ status: "growing", crop: "wheat" });
		expect(selectCoins(state())).toBe(48);
		expect(state().pending).toHaveLength(1);
		expect(fake.sends).toHaveLength(1);
		expect(fake.sends[0]?.request).toEqual({
			action: plant0,
			expectedSeq: 0,
			idempotencyKey: state().pending[0]?.idempotencyKey,
			report: null,
		});
		expect(state().pending[0]?.at).toBe(start);
	});

	it("reconciles a success: the server's farm becomes confirmed", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		const answer = accept(envelope, plant0, start + 40);
		await fake.sends[0]?.answer(answer);
		expect(state().pending).toEqual([]);
		expect(state().confirmed).toEqual(answer.ok ? answer.farm : null);
		expect(selectPlot(0)(state())).toEqual({
			status: "growing",
			crop: "wheat",
			readyAt: start + 40 + 12_000,
		});
	});

	it("rolls a 422 back and says the farm had changed when the prediction still takes it (#1052)", async () => {
		await loadReady();
		state().act(plant0);
		await fake.sends[0]?.answer({
			ok: false,
			error: "refused",
			message: "Plot 1 is not empty.",
			retryAfterMs: null,
		});
		expect(state().pending).toEqual([]);
		expect(selectPlot(0)(state())).toEqual({ status: "empty" });
		expect(selectCoins(state())).toBe(50);
		expect(state().lastRefusal).toBe("The farm had changed, so that action was undone.");
	});

	it("rolls a 422 back and says why when the rolled-back prediction refuses it too (#1052)", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		state().act(plant1);
		// The server's farm already has plot 2 planted, from another device, so it refuses plant1.
		const elsewhere = accept(envelope, plant1, start);
		if (!elsewhere.ok) throw new Error("unreachable");
		await fake.sends[0]?.answer(accept(elsewhere.farm, plant0, start + 40));
		await fake.sends[1]?.answer(failure("refused"));

		expect(state().pending).toEqual([]);
		expect(state().lastRefusal).toEqual({ kind: "notEmpty" });
	});

	it("never sends an action the local sim refuses", async () => {
		await loadReady();
		state().act({ type: "harvest", plot: 0 });
		expect(fake.sends).toHaveLength(0);
		expect(state().pending).toEqual([]);
		expect(state().lastRefusal).toEqual({ kind: "notReady" });
	});

	it("refuses an action before the farm has loaded", () => {
		state().act(plant0);
		expect(fake.sends).toHaveLength(0);
		expect(state().lastRefusal).toBe("The farm is still loading.");
	});

	it("clears the last refusal on the next accepted prediction", async () => {
		await loadReady();
		state().act({ type: "harvest", plot: 0 });
		state().act(plant0);
		expect(state().lastRefusal).toBeNull();
	});

	it("retries with the same key after retryAfterMs, or 1 s", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		await fake.sends[0]?.answer(failure("busy", 2_000));
		await vi.advanceTimersByTimeAsync(1_999);
		expect(fake.sends).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(fake.sends).toHaveLength(2);
		await fake.sends[1]?.answer(failure("network"));
		await vi.advanceTimersByTimeAsync(1_000);
		await fake.sends[2]?.answer(failure("internal"));
		await vi.advanceTimersByTimeAsync(1_000);
		await fake.sends[3]?.answer(accept(envelope, plant0, start));
		const keys = new Set(fake.sends.map((call) => call.request.idempotencyKey));
		expect(fake.sends).toHaveLength(4);
		expect(keys.size).toBe(1);
		expect(state().pending).toEqual([]);
		expect(state().confirmed?.seq).toBe(1);
	});

	it("waits 1 s before a retry when the server gives no time", async () => {
		await loadReady();
		state().act(plant0);
		await fake.sends[0]?.answer(failure("network"));
		await vi.advanceTimersByTimeAsync(999);
		expect(fake.sends).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(fake.sends[1]?.request.idempotencyKey).toBe(fake.sends[0]?.request.idempotencyKey);
	});

	it("retries a rate-limited action with the same key", async () => {
		await loadReady();
		state().act(plant0);
		await fake.sends[0]?.answer(failure("rate_limited", 3_000));
		await vi.advanceTimersByTimeAsync(3_000);
		expect(fake.sends).toHaveLength(2);
		expect(fake.sends[1]?.request.idempotencyKey).toBe(fake.sends[0]?.request.idempotencyKey);
		expect(state().pending).toHaveLength(1);
	});

	it("drops the action after 3 retries and says so in a sentence", async () => {
		await loadReady();
		state().act(plant0);
		for (let i = 0; i < 4; i++) {
			await fake.sends[i]?.answer(failure("busy"));
			await vi.advanceTimersByTimeAsync(1_000);
		}
		expect(fake.sends).toHaveLength(4);
		expect(state().pending).toEqual([]);
		expect(selectPlot(0)(state())).toEqual({ status: "empty" });
		expect(state().lastRefusal).toMatch(/^The game server .+\.$/);
	});

	it("reconnects while a lost connection retries, and refuses new actions meanwhile (MUST-12.5)", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		expect(state().isReconnecting).toBe(false);
		await fake.sends[0]?.answer(failure("network"));
		expect(state().isReconnecting).toBe(true);

		state().act(plant1);
		expect(state().pending.map((pending) => pending.action)).toEqual([plant0]);
		expect(state().lastRefusal).toMatch(/^.*reconnecting.*\.$/i);

		await vi.advanceTimersByTimeAsync(1_000);
		await fake.sends[1]?.answer(accept(envelope, plant0, start));
		expect(state().isReconnecting).toBe(false);
		expect(fake.sends[1]?.request.idempotencyKey).toBe(fake.sends[0]?.request.idempotencyKey);
		state().act(plant1);
		expect(state().pending.map((pending) => pending.action)).toEqual([plant1]);
	});

	it("stops reconnecting when the retries give up", async () => {
		await loadReady();
		state().act(plant0);
		for (let i = 0; i < 4; i++) {
			await fake.sends[i]?.answer(failure("network"));
			await vi.advanceTimersByTimeAsync(1_000);
		}
		expect(state().isReconnecting).toBe(false);
		expect(state().pending).toEqual([]);
	});

	it("doesn't reconnect when the server answers busy", async () => {
		await loadReady();
		state().act(plant0);
		await fake.sends[0]?.answer(failure("busy"));
		expect(state().isReconnecting).toBe(false);
	});

	it("drops an action the server can't take, with the server's message", async () => {
		await loadReady();
		state().act(plant0);
		await fake.sends[0]?.answer(failure("bad_request"));
		expect(fake.sends).toHaveLength(1);
		expect(state().pending).toEqual([]);
		expect(state().lastRefusal).toBe("The server said bad_request.");
	});

	it("reconciles two quick actions in order", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		state().act(plant1);
		expect(selectCoins(state())).toBe(46);
		expect(fake.sends).toHaveLength(1);

		const first = accept(envelope, plant0, start + 10);
		await fake.sends[0]?.answer(first);
		if (!first.ok) throw new Error("unreachable");

		expect(state().pending.map((pending) => pending.action)).toEqual([plant1]);
		expect(selectPlot(1)(state())).toMatchObject({ status: "growing" });
		expect(fake.sends[1]?.request).toMatchObject({ action: plant1, expectedSeq: 1 });

		await fake.sends[1]?.answer(accept(first.farm, plant1, start + 20));
		expect(state().pending).toEqual([]);
		expect(state().confirmed?.seq).toBe(2);
		expect(selectCoins(state())).toBe(46);
		expect(fake.sends).toHaveLength(2);
	});

	it("rolls back a refused first action under a later prediction", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		state().act(plant1);
		await fake.sends[0]?.answer(failure("refused"));
		expect(state().pending.map((pending) => pending.action)).toEqual([plant1]);
		expect(selectPlot(0)(state())).toEqual({ status: "empty" });
		expect(selectPlot(1)(state())).toMatchObject({ status: "growing" });
		expect(selectCoins(state())).toBe(48);
		expect(fake.sends[1]?.request).toMatchObject({ action: plant1, expectedSeq: 0 });
		await fake.sends[1]?.answer(accept(envelope, plant1, start));
		expect(state().pending).toEqual([]);
	});

	it("asks for a reload when an answer's rules version differs", async () => {
		await loadReady();
		state().act(plant0);
		const answer = accept(newEnvelope(start, currentRulesVersion + 1), plant0, start);
		await fake.sends[0]?.answer(answer);
		expect(state().status).toBe("outdated");
		expect(state().error).toMatch(/reload to update/i);
		state().act(plant1);
		expect(fake.sends).toHaveLength(1);
		expect(state().lastRefusal).toMatch(/reload to update/i);
	});
});

describe("the reconciliation report (MUST-12.4, MUST-19.2; #966)", () => {
	const plant2: Action = { type: "plant", plot: 2, crop: "wheat" };

	it("counts each answered action, a silent difference as a reconciliation, and sends them in the next request", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		// The server's later time alone is no difference.
		const first = accept(envelope, plant0, start + 40);
		await fake.sends[0]?.answer(first);
		if (!first.ok) throw new Error("unreachable");

		state().act(plant1);
		// A roll the server made otherwise: its farm has 5 coins more than the sim predicts.
		const second = accept(first.farm, plant1, start + 50);
		if (!second.ok) throw new Error("unreachable");
		const rolled = {
			...second.farm,
			state: { ...second.farm.state, coins: second.farm.state.coins + 5 },
		};
		await fake.sends[1]?.answer({ ...second, farm: rolled });

		// The snap shows no message (MUST-12.4).
		expect([selectCoins(state()), state().lastRefusal]).toEqual([rolled.state.coins, null]);
		state().act(plant2);
		expect(fake.sends.map((call) => call.request.report)).toEqual([
			null,
			{ predicted: 1, reconciled: 0 },
			{ predicted: 1, reconciled: 1 },
		]);
	});

	it("keeps the counts a failed request carried for the next one", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		await fake.sends[0]?.answer(accept(envelope, plant0, start));
		state().act(plant1);
		await fake.sends[1]?.answer(failure("refused"));
		state().act(plant2);

		const report = { predicted: 1, reconciled: 0 };
		expect(fake.sends.map((call) => call.request.report)).toEqual([null, report, report]);
	});
});

describe("the clock", () => {
	it("advances a growing crop to ready", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		await fake.sends[0]?.answer(accept(envelope, plant0, start));
		vi.advanceTimersByTime(11_000);
		expect(selectPlot(0)(state())).toMatchObject({ status: "growing" });
		vi.advanceTimersByTime(1_000);
		expect(selectPlot(0)(state())).toEqual({ status: "ready", crop: "wheat" });
	});
});

describe("selectors", () => {
	it("read nothing before the farm loads", () => {
		const loading = state();
		expect(selectCoins(loading)).toBeNull();
		expect(selectLevel(loading)).toBeNull();
		expect(selectStorage(loading)).toBeNull();
		expect(selectLevelProgress(loading)).toBeNull();
		expect(selectPlot(0)(loading)).toBeNull();
		expect(selectFacility(0)(loading)).toBeNull();
		expect(selectPen(0)(loading)).toBeNull();
		expect(selectOrders(loading)).toEqual([]);
		expect(selectReadyOrders(loading)).toBe(0);
	});

	it("read the predicted farm", async () => {
		const envelope = await loadReady();
		const farm = state().predicted;
		expect(selectLevel(state())).toBe(1);
		expect(selectStorage(state())).toEqual({
			silo: { goods: {}, used: 0, capacity: 50 },
			barn: { goods: envelope.state.barn, used: 0, capacity: 50 },
		});
		expect(selectPlot(99)(state())).toBeNull();
		expect(selectFacility(0)(state())).toBeNull();
		expect(selectPen(0)(state())).toBeNull();
		expect(selectOrders(state())).toBe(farm?.board);
		expect(farm?.board).toHaveLength(3);
	});

	it("give the same storage object until the farm changes", async () => {
		await loadReady();
		expect(selectStorage(state())).toBe(selectStorage(state()));
	});

	it("give the same slices and storage across a tick that changes none (#1014)", async () => {
		await loadReady();
		const before = state();
		vi.advanceTimersByTime(1_000);
		const after = state();
		expect(after.now).toBe(start + 1_000);
		expect(after.predicted).not.toBe(before.predicted);
		expect(after.predicted?.plots).toBe(before.predicted?.plots);
		expect(after.predicted?.board).toBe(before.predicted?.board);
		expect(selectStorage(after)).toBe(selectStorage(before));
		expect(selectLevelProgress(after)).toBe(selectLevelProgress(before));
	});

	it("keep the unchanged slices when an action changes another (#1014)", async () => {
		await loadReady();
		const before = state();
		state().act(plant0);
		const after = state();
		expect(after.predicted?.plots[0]).not.toBe(before.predicted?.plots[0]);
		expect(after.predicted?.plots[1]).toBe(before.predicted?.plots[1]);
		expect(after.predicted?.board).toBe(before.predicted?.board);
	});

	it("read the Level from XP", async () => {
		const envelope = newEnvelope(start);
		await loadReady({ ...envelope, state: { ...envelope.state, xp: 10 } });
		expect(selectLevel(state())).toBe(2);
	});

	it("read the XP toward the next Level, and give the same object while XP stays", async () => {
		const envelope = newEnvelope(start);
		await loadReady({ ...envelope, state: { ...envelope.state, xp: 15 } });
		// The current Level table: Level 2 at 8 XP, Level 3 at 30.
		expect(selectLevelProgress(state())).toEqual({
			level: 2,
			xp: 15,
			levelXp: 8,
			nextLevelXp: 30,
		});
		expect(selectLevelProgress(state())).toBe(selectLevelProgress({ ...state() }));
	});

	it("read no next Level at the top Level", async () => {
		const envelope = newEnvelope(start);
		await loadReady({ ...envelope, state: { ...envelope.state, xp: 2140 } });
		expect(selectLevelProgress(state())).toEqual({
			level: 15,
			xp: 2140,
			levelXp: 1700,
			nextLevelXp: null,
		});
	});

	it("count the goods held in the silo and the barn", async () => {
		const envelope = newEnvelope(start);
		const farm = { ...envelope.state, silo: { wheat: 12 }, barn: { egg: 3, chickenFeed: 4 } };
		await loadReady({ ...envelope, state: farm });
		expect(selectStorage(state())?.silo.used).toBe(12);
		expect(selectStorage(state())?.barn.used).toBe(7);
	});
});

describe("the named actions", () => {
	it("retry loads again after an error, showing loading meanwhile", async () => {
		const first = state().load();
		await fake.loads[0]?.answer(failure("network"));
		await first;
		expect(state().status).toBe("error");

		const retried = state().retry();
		expect(state()).toMatchObject({ status: "loading", error: null });
		await fake.loads[1]?.answer({ ok: true, farm: newEnvelope(start) });
		await retried;
		expect(state().status).toBe("ready");
	});

	it("clearRefusal drops the last refusal", async () => {
		await loadReady();
		state().act({ type: "harvest", plot: 0 });
		expect(state().lastRefusal).not.toBeNull();
		state().clearRefusal();
		expect(state().lastRefusal).toBeNull();
	});
});

describe("stop", () => {
	it("stops the clock", async () => {
		await loadReady();
		state().stop();
		vi.advanceTimersByTime(5_000);
		expect(state().now).toBe(start);
	});
});

describe("clear, when the player signs out (#1537)", () => {
	it("goes back to the state before a farm loaded, and stops the clock", async () => {
		const before = state();
		await loadReady();
		state().act(plant0);
		state().clear();
		expect(state()).toEqual(before);

		vi.advanceTimersByTime(5_000);
		expect(state()).toEqual(before);
	});

	it("drops the answer to an action it let go of, so the farm doesn't come back", async () => {
		const envelope = await loadReady();
		state().act(plant0);
		state().clear();
		await fake.sends[0]?.answer(accept(envelope, plant0, start));
		expect(state()).toMatchObject({ confirmed: null, predicted: null, lastRefusal: null });
	});

	it("never sends an action it let go of to the next farm, whose own actions go out", async () => {
		await loadReady();
		state().act(plant0);
		await fake.sends[0]?.answer(failure("network"));
		state().clear();

		const next = state().retry();
		await fake.loads[1]?.answer({ ok: true, farm: newEnvelope(start), name: null });
		await next;
		expect(state()).toMatchObject({ status: "ready", pending: [], name: null });

		state().act(plant1);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(fake.sends.map(({ request }) => request.action)).toEqual([plant0, plant1]);
	});
});

describe("listNeeds", () => {
	it("counts a crop in the silo and any other good in the barn, as the sim takes them", () => {
		const order = {
			goods: [
				{ good: "wheat", amount: 2 },
				{ good: "egg", amount: 1 },
			],
		};
		const storage = {
			silo: { goods: { wheat: 3, egg: 9 }, used: 12, capacity: 50 },
			barn: { goods: { wheat: 9 }, used: 9, capacity: 50 },
		};

		expect(listNeeds(order, storage)).toEqual([
			{ good: "wheat", amount: 2, have: 3 },
			{ good: "egg", amount: 1, have: 0 },
		]);
	});
});

describe("isOrderReady (#1275)", () => {
	const storage = {
		silo: { goods: { wheat: 3 }, used: 3, capacity: 50 },
		barn: { goods: { egg: 1 }, used: 1, capacity: 50 },
	};

	it("is true only when the farm holds every good, as the sim's deliver takes them", () => {
		expect(isOrderReady({ goods: [{ good: "wheat", amount: 3 }] }, storage)).toBe(true);
		expect(
			isOrderReady(
				{
					goods: [
						{ good: "wheat", amount: 2 },
						{ good: "egg", amount: 2 },
					],
				},
				storage,
			),
		).toBe(false);
	});
});

describe("selectReadyOrders (#1275)", () => {
	it("counts the open slots whose every good the farm holds", async () => {
		const envelope = newEnvelope(start);
		const [first, ...rest] = envelope.state.board;
		if (first?.status !== "open") throw new Error("The new farm's first slot is open.");

		// Exactly the first order's goods, in the barn and the silo alike, and the rest of the board
		// emptied, so one slot can go and the others wait.
		const goods = Object.fromEntries(first.order.goods.map(({ good, amount }) => [good, amount]));
		const empty: OrderSlot = { status: "empty", refillAt: start + 60_000 };
		await loadReady({
			...envelope,
			state: {
				...envelope.state,
				silo: goods,
				barn: goods,
				board: [first, ...rest.map(() => empty)],
			},
		});

		expect(selectReadyOrders(state())).toBe(1);
	});
});
