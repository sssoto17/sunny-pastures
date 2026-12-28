import { createStore, type StoreApi } from "zustand/vanilla";

import {
	currentContent,
	currentRulesVersion,
	levelOf,
	type Action,
	type FarmState,
	type GoodCount,
	type Order,
	type OrderSlot,
	type OwnedFacility,
	type OwnedPen,
	type Plot,
	type Refusal,
	type StoreId,
} from "@sunny-pastures/sim";

import type { FarmEnvelope } from "@/contract";

import type { Api } from "../api";
import { clientSim as sim } from "../sim";
import { findHintStep, firstMill, hasFed, type HintStep } from "./hint";
import { withoutAction, type PendingAction } from "./pending";
import { isReconciled, predict } from "./predict";
import { sendPending, type ReportCounts } from "./sync";
import { deriveView, type FarmStorage, type LevelProgress } from "./view";

export { firstMill, firstPen } from "./hint";
export type { HintStep } from "./hint";
export type { FarmStorage, LevelProgress } from "./view";

// The client farm store (ADR-0010, section 4): an observable store with selectors (Zustand), so a
// screen subscribes to the slice it shows and the clock tick doesn't redraw the whole farm. It
// holds the last confirmed farm and the pending actions, and derives the predicted farm with the
// shared sim (MUST-12). Rejected there: `useReducer` + context, and our own store.

export interface FarmStore {
	/** The farm the server last answered with; null until it loads. */
	readonly confirmed: FarmEnvelope | null;
	/** In the order the player acted; the first is the one in flight. */
	readonly pending: readonly PendingAction[];
	/**
	 * `confirmed.state` with each pending action applied in order at its time, advanced to `now`;
	 * null until the farm loads.
	 */
	readonly predicted: FarmState | null;
	/** What the storage selector reads, derived from `predicted`'s silo and barn; null until it loads. */
	readonly storage: FarmStorage | null;
	/** What the Level selector reads, derived from `predicted`'s XP; null until it loads. */
	readonly levelProgress: LevelProgress | null;
	/**
	 * The Level the last delivery reached in the prediction, never above the predicted Level; null
	 * until the player delivers one.
	 */
	readonly deliveredLevel: number | null;
	/** The farm's clock, in ms: never before `confirmed.at` and never backwards (MUST-11.3). */
	readonly now: number;
	/**
	 * `"outdated"` when the server runs another rules version than this page's code: only a page
	 * reload gets past it, since `retry` asks again with the same code.
	 */
	readonly status: "loading" | "ready" | "error" | "outdated";
	/** Why `status` is `"error"` or `"outdated"`, as a sentence a player reads; null otherwise. */
	readonly error: string | null;
	/**
	 * Why the last action was refused or undone: a sentence a player reads, or the sim's refusal,
	 * which `words/` phrases (#1052); null otherwise.
	 */
	readonly lastRefusal: string | Refusal | null;
	/**
	 * True while the action in flight lost its connection and is retried with the same key; `act`
	 * refuses meanwhile (MUST-12.5, WONT-07: no play without a connection).
	 */
	readonly isReconnecting: boolean;
	/**
	 * The player's display name (MUST-09.5), read with the farm: null until it loads and on a first
	 * visit, until the player picks one (MUST-09.1; #872).
	 */
	readonly name: string | null;
	/** Loads the farm and starts the 1-second clock tick. */
	readonly load: () => Promise<void>;
	/**
	 * Applies `action` to the prediction at once, as a plain state update and never inside a
	 * transition (BASE-05), then sends it. A refusal is set as `lastRefusal`, never thrown.
	 */
	readonly act: (action: Action) => void;
	/** Shows loading again and loads the farm, after an error the player chose to retry. */
	readonly retry: () => Promise<void>;
	/** Stops the clock tick, when the game unmounts. */
	readonly stop: () => void;
	/**
	 * Lets go of the farm, the name and the waiting actions, back to the store's first state, when
	 * the player signs out (#1537). `retry` loads the next farm.
	 */
	readonly clear: () => void;
	/** Drops the last refusal: the player has been shown it. */
	readonly clearRefusal: () => void;
	/**
	 * Sets the player's display name on the server and holds the name it kept. Resolves to null
	 * once it is set, or to why it wasn't, as a sentence a player reads; it never rejects.
	 */
	readonly setName: (name: string) => Promise<string | null>;
}

/** The rest of the client the store reaches: the game API (ADR-0010, section 5). */
export interface FarmStoreDeps {
	readonly api: Api;
}

const reloadMessage = "The game has been updated. Please reload to update.";
const loadFailedMessage = "Your farm could not be loaded. Please try again.";
const nameFailedMessage = "Your name could not be saved. Please try again.";
const reconnectingMessage = "The game is reconnecting to the server. Please wait a moment.";
const serverRefusedMessage = "The farm had changed, so that action was undone.";
const tickMs = 1000;

/** The state before a farm loads, and again once the player signs out. */
const noFarm = {
	confirmed: null,
	pending: [],
	predicted: null,
	storage: null,
	levelProgress: null,
	deliveredLevel: null,
	now: 0,
	status: "loading",
	error: null,
	lastRefusal: null,
	isReconnecting: false,
	name: null,
} as const satisfies Partial<FarmStore>;

export function createFarmStore(deps: FarmStoreDeps): StoreApi<FarmStore> {
	let tick: ReturnType<typeof setInterval> | null = null;
	let isSending = false;
	// Kept across sends until the server accepts them in a report (MUST-19.2, #966).
	const counts: ReportCounts = { predicted: 0, reconciled: 0 };

	return createStore<FarmStore>()((set, get) => {
		/** `max(Date.now(), confirmed.at)`, and never below the last `now` (MUST-11.3). */
		const readNow = () => Math.max(Date.now(), get().confirmed?.at ?? 0, get().now);

		const stop = () => {
			if (tick !== null) clearInterval(tick);
			tick = null;
		};

		/**
		 * `next` as the predicted farm, sharing the last prediction's equal slices (`deriveView`). A
		 * prediction below the delivered Level, as after a refusal, takes that Level back for good.
		 */
		const withPredicted = (next: FarmState) => {
			const { deliveredLevel } = get();
			const level = levelOf(next.xp, currentContent);
			return {
				...deriveView(get(), next),
				deliveredLevel: deliveredLevel === null ? null : Math.min(deliveredLevel, level),
			};
		};

		/**
		 * Takes the server's farm, or reports a rules version this client doesn't run. The client runs
		 * the current version (ADR-0006, "The client"), whose content is `currentContent`: an envelope
		 * under another means the server's rules changed, so it reloads instead of predicting under the
		 * wrong rules (MUST-12).
		 */
		const confirm = (farm: FarmEnvelope, pending: readonly PendingAction[]): boolean => {
			if (farm.rulesVersion !== currentRulesVersion) {
				stop();
				set({ status: "outdated", error: reloadMessage });
				return false;
			}

			// `readNow` reads the farm confirmed so far, so the incoming farm's `at` counts here too.
			const now = Math.max(readNow(), farm.at);
			set({ confirmed: farm, pending, now, ...withPredicted(predict(sim, farm, pending, now)) });
			return true;
		};

		/**
		 * Drops the pending action with `key`, so the prediction rolls back, and shows why. A null
		 * `reason` is the server's sim refusing it: the rolled-back prediction says why, if it refuses
		 * it too (#1052).
		 */
		const undo = (key: string, reason: string | null) => {
			const { confirmed, now } = get();
			const undone = get().pending.find((entry) => entry.idempotencyKey === key);
			const pending = withoutAction(get().pending, key);
			const predicted =
				confirmed === null ? null : withPredicted(predict(sim, confirmed, pending, now));
			const lastRefusal = reason ?? findRefusal(predicted?.predicted ?? null, undone);
			set({ pending, ...predicted, lastRefusal });
		};

		/**
		 * Loads the farm and confirms it; false, with the error status set, when that fails. Anything
		 * thrown on the way, a sign-in that throws included, ends here as an error the player can
		 * retry, never as a rejection nobody handles (#684). Its text goes to the console, not the
		 * screen: a library's message isn't a sentence for a player.
		 */
		const loadConfirmed = async (): Promise<boolean> => {
			try {
				const result = await deps.api.loadFarm();
				if (!result.ok) {
					set({ status: "error", error: result.message });
					return false;
				}

				set({ name: result.name });
				return confirm(result.farm, get().pending);
			} catch (thrown) {
				console.error("The farm could not be loaded:", thrown);
				stop();
				set({ status: "error", error: loadFailedMessage });
				return false;
			}
		};

		const drain = async () => {
			if (isSending) return;

			isSending = true;
			try {
				await sendPending({
					api: deps.api,
					get,
					confirm,
					undo,
					counts,
					isReconciled: (entry, farm) => {
						const before = get().confirmed;
						return before !== null && isReconciled(sim, before, entry, farm);
					},
					// Only a change is written, so an answer adds no store update (BASE-05).
					setReconnecting: (isReconnecting) => {
						if (get().isReconnecting !== isReconnecting) set({ isReconnecting });
					},
				});
			} finally {
				isSending = false;
			}
		};

		const load = async () => {
			stop();
			if (!(await loadConfirmed())) return;

			set({ status: "ready", error: null });
			// A second load, or a stop while this one was in flight, leaves one tick, never two.
			stop();
			tick = setInterval(() => {
				const { confirmed, pending } = get();
				const now = readNow();
				if (confirmed === null) return;

				set({ now, ...withPredicted(predict(sim, confirmed, pending, now)) });
			}, tickMs);
		};

		return {
			...noFarm,
			load,
			retry: () => {
				set({ status: "loading", error: null });
				return load();
			},
			act: (action) => {
				const { predicted, status, error, isReconnecting } = get();
				if (predicted === null || status !== "ready") {
					set({ lastRefusal: error ?? "The farm is still loading." });
					return;
				}

				if (isReconnecting) {
					set({ lastRefusal: reconnectingMessage });
					return;
				}

				const at = readNow();
				const result = sim.attempt(predicted, action, at);
				if (!result.ok) {
					set({ lastRefusal: result.refusal });
					return;
				}

				const entry = { action, idempotencyKey: crypto.randomUUID(), at };
				set({
					pending: [...get().pending, entry],
					...withPredicted(result.state),
					...(action.type === "deliver" && {
						deliveredLevel: levelOf(result.state.xp, currentContent),
					}),
					now: at,
					lastRefusal: null,
				});
				void drain();
			},
			stop,
			clear: () => {
				stop();
				set(noFarm);
			},
			clearRefusal: () => {
				set({ lastRefusal: null });
			},
			setName: async (name) => {
				// As in `loadConfirmed`: a throw (a sign-in that throws) is a sentence, logged (#684).
				try {
					const result = await deps.api.setName(name);
					if (!result.ok) return result.message;

					set({ name: result.name });
					return null;
				} catch (thrown) {
					console.error("The name could not be saved:", thrown);
					return nameFailedMessage;
				}
			},
		};
	});
}

// SELECTORS: what the screens read, from the predicted farm. Each returns a value already in the
// state, whose slices keep their identity while equal, so a subscriber re-renders only when its
// slice changes; no selector keeps a cache of its own (#1002, decisions 3 and 8).

/** True while the game reconnects: every action button is off meanwhile (MUST-12.5). */
export const selectIsReconnecting = (store: FarmStore): boolean => store.isReconnecting;

export const selectCoins = (store: FarmStore): number | null => store.predicted?.coins ?? null;

/** The Level from 1, derived from XP through the Level table (MUST-05.3). */
export const selectLevel = (store: FarmStore): number | null =>
	store.predicted === null ? null : levelOf(store.predicted.xp, currentContent);

/**
 * The Level of the last confirmed farm (MUST-05.3): what the server accepted, so a prediction that
 * rolls back never raises it (#607). Null until the farm loads.
 */
const selectConfirmedLevel = (store: FarmStore): number | null =>
	store.confirmed === null ? null : levelOf(store.confirmed.state.xp, currentContent);

/**
 * The Level the level-up dialog may show: the confirmed one, or the one a delivery just reached,
 * without waiting for the server, so the order board can't take a second order meanwhile. A refused
 * delivery takes it back. Other actions wait for the answer: a harvest's Level-up would cut a swipe
 * across the field short. Null until the farm loads.
 */
export function selectReachedLevel(store: FarmStore): number | null {
	const confirmed = selectConfirmedLevel(store);
	return confirmed === null ? null : Math.max(confirmed, store.deliveredLevel ?? confirmed);
}

/**
 * The Level with the XP toward the next one, from the Level table (MUST-05.3). The same object
 * while XP stays the same, so the clock tick doesn't redraw what shows it.
 */
export const selectLevelProgress = (store: FarmStore): LevelProgress | null => store.levelProgress;

/** The silo and the barn; the same object while neither changes. */
export const selectStorage = (store: FarmStore): FarmStorage | null => store.storage;

/** One good of an order or recipe, with how many the farm holds now. */
export interface GoodNeed extends GoodCount {
	readonly have: number;
}

/**
 * The goods in their own order, each with the farm's count of it in the good's own store, as the
 * sim's `take` reads it: a crop from the silo, any other good from the barn (MUST-06.4). The order
 * board and the facility dialog both show it (#603).
 */
export function listNeeds(order: Pick<Order, "goods">, storage: FarmStorage): readonly GoodNeed[] {
	return order.goods.map((good) => ({
		...good,
		have: storage[findGoodStore(good.good)].goods[good.good] ?? 0,
	}));
}

/**
 * True when the farm holds every good of `order`, as `listNeeds` counts them: the one check the
 * sim's `deliver` makes (MUST-04.4), read by the order board's slips and the stall's bell (#1275).
 */
export function isOrderReady(order: Pick<Order, "goods">, storage: FarmStorage): boolean {
	return listNeeds(order, storage).every(({ amount, have }) => have >= amount);
}

/** The store that keeps `good`, as the sim's storage reads it: a crop the silo, any other the barn. */
export function findGoodStore(good: string): StoreId {
	return Object.hasOwn(currentContent.crops, good) ? "silo" : "barn";
}

/** Plot `index`, in content order; null before the farm loads or past the last plot. */
export const selectPlot =
	(index: number) =>
	(store: FarmStore): Plot | null =>
		store.predicted?.plots[index] ?? null;

/** Facility `index`, in content order; null before the farm loads or until it is bought. */
export const selectFacility =
	(index: number) =>
	(store: FarmStore): OwnedFacility | null =>
		store.predicted?.facilities[index] ?? null;

/** Pen `index`, in content order; null before the farm loads or until it is bought. */
export const selectPen =
	(index: number) =>
	(store: FarmStore): OwnedPen | null =>
		store.predicted?.pens[index] ?? null;

const noOrders: readonly OrderSlot[] = [];

/** The order board's slots; empty before the farm loads. */
export const selectOrders = (store: FarmStore): readonly OrderSlot[] =>
	store.predicted?.board ?? noOrders;

/** How many of the board's orders the farm can deliver now; 0 before it loads (#1275). */
export function selectReadyOrders(store: FarmStore): number {
	const { storage } = store;
	if (storage === null) return 0;

	return selectOrders(store).filter(
		(slot) => slot.status === "open" && isOrderReady(slot.order, storage),
	).length;
}

/**
 * The step a new player is shown next (#1439); null before the farm loads and once the first
 * building is bought. A plain word, so the clock tick redraws nothing while the step stays.
 */
export function selectHintStep(store: FarmStore): HintStep | null {
	const level = selectLevel(store);
	if (store.predicted === null || level === null) return null;

	return findHintStep(store.predicted, level, selectReadyOrders(store));
}

/** Whether an animal on the farm has eaten, which ends the onboarding hints (#1439). */
export const selectHasFed = (store: FarmStore): boolean =>
	store.predicted !== null && hasFed(store.predicted);

/** How long the first feed mill's running job has left, in ms; 0 with none. */
export function selectMillTimeLeft(store: FarmStore): number {
	const mill = store.predicted?.facilities[firstMill] ?? null;
	const running = mill?.jobs.find((job) => job.status === "running");
	return running === undefined ? 0 : Math.max(0, running.readyAt - store.now);
}

/** Why `farm` refuses the undone action, or that the farm had changed if it doesn't (#1052). */
function findRefusal(farm: FarmState | null, undone: PendingAction | undefined): string | Refusal {
	if (farm === null || undone === undefined) return serverRefusedMessage;

	const result = sim.attempt(farm, undone.action, farm.time);
	return result.ok ? serverRefusedMessage : result.refusal;
}
