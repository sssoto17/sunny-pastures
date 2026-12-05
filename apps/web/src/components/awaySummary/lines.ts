import type { TimelineEntry } from "@sunny-pastures/sim";

import { nameLot } from "../map";
import { joinWords, nameGood } from "../orderBoard";

// What the away summary says (MUST-07.3): the sim's summary holds ids and indexes only, so the
// sentences are copy and live with the screen, named as the map and the order board name things.

/** A timeline entry as a sentence a player reads. */
export function describeEntry(entry: TimelineEntry): string {
	switch (entry.kind) {
		case "ripen":
			return `The ${nameGood(entry.crop, 2)} on ${nameLot("plot", entry.plot)} ripened.`;
		case "finishJob":
			return `The ${nameBuilding("facility", entry.facility)} finished ${count(entry.good, entry.amount)}.`;
		case "moveGoods":
			return `The Collector moved ${count(entry.good, entry.amount)} from the ${nameBuilding("facility", entry.facility)} to storage.`;
		case "produce":
			return `The ${nameBuilding("pen", entry.pen)} made ${count(entry.good, entry.amount)}.`;
		case "refillSlot":
			return "A new order came in.";
		case "restartRecipe":
			return `The Loop started ${nameGood(entry.recipe, 2)} again in the ${nameBuilding("facility", entry.facility)}.`;
	}
}

const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** A server time, in ms, as "03:12" on the 24-hour clock, in the player's own time zone. */
export function formatTime(at: number): string {
	return timeFormat.format(at);
}

/** The goods made, as a list: "4 chicken feed, 1 egg and 2 bread". */
export function listProduced(produced: Readonly<Record<string, number>>): string {
	return joinWords(Object.entries(produced).map(([good, amount]) => count(good, amount)));
}

function count(good: string, amount: number): string {
	return `${String(amount)} ${nameGood(good, amount)}`;
}

function nameBuilding(kind: "facility" | "pen", index: number): string {
	return nameLot(kind, index).toLowerCase();
}
