import { currentContent, type Action, type FarmState, type Recipe } from "@sunny-pastures/sim";

import { checkRun } from "@/client/sim";
import type { SpriteId } from "@/client/sprites";
import type { FarmStore } from "@/client/store";
import { joinWords, nameGood } from "@/components/words";

import type { Lot } from "./lots";

// The goods waiting on the map (#1054, admin 14 Dec 2026): what a building or pen has finished,
// the token over it shows, and what one tap on the token collects. Pure, so the lot reads it
// through a memo-free selector of plain values (#1002, decision 3) and the test reads it directly.
// Whether the barn has room is the sim's dry run of the very actions the tap sends (MUST-12).

/** What waits on a lot, as plain values, so a shallow compare holds it across clock ticks. */
export interface LotGoods {
	/** The first pieces' picture ids, at most 3, joined by commas: what the token fans. */
	readonly pictures: string;
	/** How many pieces wait. */
	readonly count: number;
	/** The token's name: what a tap does ("Collect 3 bread from the bakery"). */
	readonly label: string;
	/** How many of the tap's actions the sim accepts now: 0 when the store is full. */
	readonly collects: number;
	/** What those actions collect, in words ("3 bread"), and how many pieces that is. */
	readonly collected: string;
	readonly collectedCount: number;
	/** The good ids of the pieces collected, joined by commas, one per piece: what flies. */
	readonly flying: string;
	/** The store the goods go to, as the word on a full one ("Barn"). */
	readonly store: "Barn" | "Silo";
}

/** The goods that wait in a container's picture; every other good waits in its own (#1365). */
const waitingPictures: Readonly<Record<string, SpriteId | undefined>> = {
	egg: "eggBasket",
	milk: "milkPail",
};

/**
 * The selector for what waits on `lot`, read through `useFarmShallow`: `count` is 0 for a plot, the
 * barn or the stall, an unbought lot, or one with nothing finished.
 */
export function selectLotGoods(lot: Lot): (store: FarmStore) => LotGoods {
	return ({ predicted }) => (predicted === null ? null : findLotGoods(lot, predicted)) ?? noGoods;
}

const noGoods: LotGoods = {
	pictures: "",
	count: 0,
	label: "",
	collects: 0,
	collected: "",
	collectedCount: 0,
	flying: "",
	store: "Barn",
};

/** The actions one tap sends to collect `collects` of what waits on `lot`, oldest first. */
export function listCollectActions(lot: Lot, collects: number): readonly Action[] {
	const action: Action =
		lot.kind === "pen"
			? { type: "collectProducts", pen: lot.index }
			: { type: "collect", facility: lot.index };
	return Array.from({ length: collects }, () => action);
}

/** What waits on `lot` in `farm`, and what a tap collects of it now. */
export function findLotGoods(lot: Lot, farm: FarmState): LotGoods | null {
	const batches = listBatches(lot, farm);
	const pieces = batches.flat();
	if (pieces.length === 0) return null;

	const { applied, state } = checkRun(farm, listCollectActions(lot, batches.length));
	// A pen's one collect takes what the barn has room for, so what it leaves is the sim's (#1566).
	const left = lot.kind === "pen" ? (state.pens[lot.index]?.products ?? 0) : 0;
	const taken = batches.slice(0, applied).flat();
	const collected = taken.slice(0, taken.length - left);
	const place = lot.label.toLowerCase();
	return {
		pictures: pieces
			.slice(0, 3)
			.map((good) => waitingPictures[good] ?? good)
			.join(","),
		count: pieces.length,
		label: `Collect ${countInWords(pieces)} from the ${place}`,
		collects: applied,
		collected: countInWords(collected),
		collectedCount: collected.length,
		flying: collected.join(","),
		store: Object.hasOwn(currentContent.crops, pieces[0] ?? "") ? "Silo" : "Barn",
	};
}

/**
 * The finished goods on `lot`, one batch per collect action and one good id per piece in it: a
 * pen's waiting products, collected at once as far as they fit; a facility's done jobs, oldest first, one at a time.
 */
function listBatches(lot: Lot, farm: FarmState): readonly (readonly string[])[] {
	if (lot.kind === "pen") return listPenBatches(lot.index, farm);

	return lot.kind === "facility" ? listJobBatches(lot.index, farm) : [];
}

/** A pen's waiting products: one batch, since one `collectProducts` takes all that fit. */
function listPenBatches(index: number, farm: FarmState): readonly (readonly string[])[] {
	const waiting = farm.pens[index]?.products ?? 0;
	const product = currentContent.pens[index]?.product;
	return waiting === 0 || product === undefined ? [] : [Array<string>(waiting).fill(product)];
}

/** A facility's done jobs, oldest first: a batch each, since one `collect` takes the oldest. */
function listJobBatches(index: number, farm: FarmState): readonly (readonly string[])[] {
	const recipes: Readonly<Record<string, Recipe | undefined>> =
		currentContent.facilities[index]?.recipes ?? {};
	const jobs = farm.facilities[index]?.jobs ?? [];
	return jobs.flatMap((job) => {
		const output = job.status === "done" ? recipes[job.recipe]?.output : undefined;
		return output === undefined ? [] : [Array<string>(output.amount).fill(output.good)];
	});
}

/** The pieces counted by good, in the order they first appear: "2 bread and 1 cream". */
function countInWords(pieces: readonly string[]): string {
	const counts = new Map<string, number>();
	for (const good of pieces) counts.set(good, (counts.get(good) ?? 0) + 1);
	return joinWords([...counts].map(([good, count]) => `${String(count)} ${nameGood(good, count)}`));
}
