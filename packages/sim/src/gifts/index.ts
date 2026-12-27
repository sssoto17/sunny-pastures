// Gifts, the farm's side (SHOULD-09.2, 09.3): sending takes a gift's goods out of storage and claiming
// puts them in. The recipient and the inbox are the API's (ADR-0001, "Gifts use one inbox table"),
// which fills a claim's goods from the inbox; the sim does no I/O and reads no other farm.
// Pattern: a Command per action over the shared storage rules (put, take), as harvesting and jobs
// use them. Rejected: a gift id or recipient in the action, which only the API reads (#874), and
// a coins field, which SHOULD-09.2 rules out by type.
import type { Content, GoodCount } from "../content/index.js";
import { refuse } from "../state/index.js";
import type { Attempt, FarmState } from "../state/index.js";
import { put, take } from "../storage/index.js";
import type { StorageRules } from "../storage/index.js";

/**
 * The gift actions. A gift holds goods only, never coins or clovers (SHOULD-09.2): each good is one
 * the content stores, each amount a whole number above 0, and a gift holds at least one.
 */
export type GiftAction =
	/** Takes the goods from storage as the gift leaves; refused if the farm doesn't hold them all. */
	| { readonly type: "sendGift"; readonly goods: readonly GoodCount[] }
	/** Puts a claimed gift's goods in storage; refused if they don't all fit (SHOULD-09.3). */
	| { readonly type: "claimGift"; readonly goods: readonly GoodCount[] };

/** The gift rules for one content, prepared once in createSim. */
export interface GiftRules {
	/** Every good the content stores: its crops, recipes' inputs and outputs, pens' feed and products. */
	readonly goods: ReadonlySet<string>;
	readonly storage: StorageRules;
}

/** Copies what the rules read, so a later change to the content object can't reach them. */
export function prepareGiftRules(content: Content, storage: StorageRules): GiftRules {
	const recipes = content.facilities.flatMap((facility) => Object.values(facility.recipes));
	const goods = new Set([
		...Object.keys(content.crops),
		...recipes.flatMap((recipe) => [recipe.output, ...recipe.inputs].map(({ good }) => good)),
		...content.pens.flatMap((pen) => [pen.feed, pen.product]),
	]);
	return { goods, storage };
}

/** Sends a gift: its goods leave the farm, in list order (SHOULD-09.2). */
export function sendGift(farm: FarmState, goods: unknown, rules: GiftRules): Attempt {
	const fault = findFault(goods, rules);
	if (fault !== null) return refuse(fault, { kind: "unknown" });

	return take(farm, goods as readonly GoodCount[], "The gift", rules.storage);
}

/** Claims a gift: every good goes into its store, or none does (SHOULD-09.3). */
export function claimGift(farm: FarmState, goods: unknown, rules: GiftRules): Attempt {
	const fault = findFault(goods, rules);
	if (fault !== null) return refuse(fault, { kind: "unknown" });

	let current: Attempt = { ok: true, state: farm };
	for (const count of goods as readonly GoodCount[]) {
		if (!current.ok) break;
		current = put(current.state, count, "the gift", rules.storage);
	}
	return current;
}

/**
 * Why `goods` is no gift, or null. Takes `unknown` because a logged action is JSON: the checks come
 * before storage is read, so an id such as `__proto__` never reaches a store (MUST-14.4).
 */
function findFault(goods: unknown, rules: GiftRules): string | null {
	if (!Array.isArray(goods) || goods.length === 0) return "A gift holds at least one good.";

	for (const count of goods as unknown[]) {
		const { good, amount } = (count ?? {}) as Partial<Record<keyof GoodCount, unknown>>;
		if (typeof good !== "string" || !rules.goods.has(good)) {
			return `A gift holds only goods the farm stores, and ${String(good)} isn't one.`;
		}
		if (!Number.isSafeInteger(amount) || (amount as number) < 1) {
			return `A gift holds a whole number of each good above 0, and ${String(amount)} ${good} isn't.`;
		}
	}
	return null;
}
