// The farm state and the actions: the persisted format (ADR-0001, action log plus snapshots), so a
// change here meets CONSTRAINTS.md's "Interface change" row. Plain JSON data with readonly types
// (ADR-0003, section 5, D12); the invariants the property tests check are below. Each feature
// module owns its part of the state and its actions (ADR-0005, section 3); this module composes them.
import type { FacilityAction, OwnedFacility } from "../facilities/index.js";
import type { GiftAction } from "../gifts/index.js";
import type { OrderAction, OrderSlot } from "../orders/index.js";
import type { OwnedPen, PenAction } from "../pens/index.js";
import type { Plot, PlotAction } from "../plots/index.js";
import type { StorageAction } from "../storage/index.js";

/** A farm at a server time. Facts only: Level and unlocks are derived from content (D12). */
export interface FarmState {
	/** The server time the farm has been advanced to, in integer ms (D7). */
	readonly time: number;
	readonly coins: number;
	readonly xp: number;
	/** Crops by good id. A good has a key only while its count is above 0, so equal farms hash equally. */
	readonly silo: Readonly<Record<string, number>>;
	/** Every other good by good id, keyed as the silo is (MUST-06.4). */
	readonly barn: Readonly<Record<string, number>>;
	/**
	 * Each store's capacity once an upgrade step is bought, stored then (ADR-0006, section 7; #866).
	 * Absent until then: the content's capacity, so a farm of rules versions 1 and 2, which have no
	 * storage upgrades, keeps its shape (ADR-0006, section 8). Read it with `capacityOf`.
	 */
	readonly siloCapacity?: number;
	readonly barnCapacity?: number;
	/** In content order. */
	readonly plots: readonly Plot[];
	/** One entry per content facility, in content order: null until bought (MUST-05.6). */
	readonly facilities: readonly (OwnedFacility | null)[];
	/** One entry per content pen, in content order: null until bought (MUST-05.6). */
	readonly pens: readonly (OwnedPen | null)[];
	/**
	 * The order board, one entry per slot the farm's Level gives (MUST-04.1): it only grows, as the
	 * Level does, and every slot holds an open order or refills at a stored time.
	 */
	readonly board: readonly OrderSlot[];
	/** The mulberry32 state of each stream, an unsigned 32-bit integer (ADR-0003, section 7). */
	readonly streams: { readonly yields: number; readonly orders: number };
}

/** Something a player chooses to do, applied at a server time (`GLOSSARY.md`). */
export type Action =
	PlotAction | FacilityAction | PenAction | StorageAction | OrderAction | GiftAction;

/** A refusal is data, not a throw, and carries no state (ADR-0003, section 4, D15). */
export type ApplyResult =
	| { readonly ok: true; readonly state: FarmState }
	| { readonly ok: false; readonly reason: string };

/** `apply`'s result with why a refusal happened as data (ADR-0003, section 20; #1052). */
export type Attempt = { readonly ok: true; readonly state: FarmState } | Refused;

export interface Refused {
	readonly ok: false;
	/** A full sentence, ending in a full stop: the 422's message and replay's error (MUST-12.3). */
	readonly reason: string;
	readonly refusal: Refusal;
}

/**
 * Why the rules refused, with no words: the client phrases it with player names (#1052). Numbers
 * are what's short, never what's held; goods and stores are content ids.
 */
export type Refusal =
	/** Unlocked at `level`; null when no Level unlocks it. */
	| { readonly kind: "locked"; readonly level: number | null }
	| { readonly kind: "coins"; readonly short: number }
	| { readonly kind: "goods"; readonly good: string; readonly short: number }
	| { readonly kind: "room"; readonly store: "silo" | "barn"; readonly short: number }
	/** The trough, or the facility's queue, has no room left. */
	| { readonly kind: "full"; readonly what: "trough" | "queue" }
	/** A tier or plot must be bought before this one: `next` is the one to buy. */
	| { readonly kind: "order"; readonly what: "plot" | "tier"; readonly next: number }
	/** A recipe made from a higher tier than the facility has. */
	| { readonly kind: "tier"; readonly tier: number }
	/** An add-on that is bought but switched off (#1144). */
	| { readonly kind: "off" }
	| {
			readonly kind:
				| "bought"
				| "notBought"
				| "maxed"
				| "nothingToCollect"
				| "notEmpty"
				| "notReady"
				| "noOrder"
				| "unknown";
	  };

/** A refusal (D15) with its sentence and its data. */
export function refuse(reason: string, refusal: Refusal): Refused {
	return { ok: false, reason, refusal };
}

/**
 * D16 (ADR-0003, section 10): every number in the state is a safe integer, and not -0. Throws on
 * the first number that isn't, naming its path (for example `$.plots[1].grownAt`).
 */
export function assertSafeIntegers(value: unknown): void {
	check(value, "$");
}

function check(value: unknown, path: string): void {
	if (typeof value === "number") {
		if (!Number.isSafeInteger(value)) {
			throw new Error(`${path} is ${String(value)}, not a safe integer`);
		}
		// -0 is a safe integer to JavaScript, but a JSON round trip turns it into 0, so a state holding
		// it wouldn't survive a snapshot unchanged (ADR-0003, section 9).
		if (Object.is(value, -0)) throw new Error(`${path} is -0, not a safe integer for the state`);
	} else if (Array.isArray(value)) {
		value.forEach((item, i) => {
			check(item, `${path}[${String(i)}]`);
		});
	} else if (typeof value === "object" && value !== null) {
		for (const [key, item] of Object.entries(value)) check(item, `${path}.${key}`);
	}
}
