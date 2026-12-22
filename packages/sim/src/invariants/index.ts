// The invariants one farm can be checked against on its own: MUST-14.4's bounds, and the shape its
// content fixes. The audit runs them on a rebuilt farm (MUST-16.2, #878), and the rules-version
// check on an upgraded one (ADR-0006, section 10). MUST-14's other invariants compare two farms or
// two runs, so only the property tests can check them. Pattern: Specification, one per part of the
// farm, each listing what it finds broken instead of answering true or false.
import type { Content, Store, StoreId } from "../content/index.js";
import type { OwnedFacility } from "../facilities/index.js";
import { troughCapacityOf } from "../pens/index.js";
import type { OwnedPen } from "../pens/index.js";
import { assertSafeIntegers } from "../state/index.js";
import type { FarmState } from "../state/index.js";
import { capacityOf } from "../storage/index.js";

/**
 * Every invariant `farm` breaks under `content`, the content of its own rules version, as a phrase
 * each; none for a farm the rules reached. Never throws for a farm of the state's shape.
 */
export function listInvariantFaults(farm: FarmState, content: Content): readonly string[] {
	return [
		...listNumberFaults(farm),
		...listStoreFaults(farm, "silo", content.silo),
		...listStoreFaults(farm, "barn", content.barn),
		...listLengthFaults(farm, content),
		...farm.facilities.flatMap((owned, i) => listFacilityFaults(owned, content, i)),
		...farm.pens.flatMap((owned, i) => listPenFaults(owned, content, i)),
	];
}

function listNumberFaults(farm: FarmState): string[] {
	const faults: string[] = [];
	try {
		assertSafeIntegers(farm);
	} catch (error) {
		faults.push(error instanceof Error ? error.message : String(error));
	}
	if (farm.coins < 0 || farm.xp < 0) faults.push("coins or XP below 0");
	return faults;
}

/** A store's counts and capacity; an upgrade step (#866) stores one of content's capacities. */
function listStoreFaults(farm: FarmState, id: StoreId, store: Store): string[] {
	const faults: string[] = [];
	const counts = Object.values(farm[id]);
	const capacity = capacityOf(farm, id, store);
	const capacities = [store.capacity, ...(store.upgrades ?? []).map((step) => step.capacity)];
	if (!capacities.includes(capacity)) faults.push(`the ${id} has a capacity no upgrade gives`);
	if (counts.some((count) => count <= 0)) faults.push(`the ${id} keeps a count of 0 or less`);
	if (counts.reduce((total, count) => total + count, 0) > capacity) {
		faults.push(`the ${id} holds more than its capacity`);
	}
	return faults;
}

/** The farm's lists, against what every Level together gives. */
function listLengthFaults(farm: FarmState, { start, levels, facilities, pens }: Content): string[] {
	const faults: string[] = [];
	const plots = levels.reduce((total, row) => total + row.plots, start.plots);
	const orderSlots = levels.reduce((total, row) => total + row.orderSlots, 0);
	if (farm.plots.length > plots) faults.push("more plots than content allows");
	if (farm.board.length > orderSlots) faults.push("more order slots than content gives");
	if (farm.facilities.length !== facilities.length) {
		faults.push("not one facility entry per content facility");
	}
	if (farm.pens.length !== pens.length) faults.push("not one pen entry per content pen");
	return faults;
}

function listFacilityFaults(owned: OwnedFacility | null, content: Content, i: number): string[] {
	const facility = content.facilities[i];
	if (owned === null || facility === undefined) return [];

	const slots = owned.tier === 1 ? facility.slots : facility.tiers[owned.tier - 2]?.slots;
	return slots === undefined || owned.jobs.length > slots
		? [`facility ${String(i)}'s queue is over its tier's slots`]
		: [];
}

/**
 * A pen's upgrades (#862) raise its trough to one of their capacities and add one animal a step, so
 * the bounds are the pen's own, read as the rules read them (`troughCapacityOf`).
 */
function listPenFaults(owned: OwnedPen | null, content: Content, i: number): string[] {
	const pen = content.pens[i];
	if (owned === null || pen === undefined) return [];

	const capacity = troughCapacityOf(owned, pen);
	const capacities = [pen.troughCapacity, ...(pen.upgrades?.trough ?? []).map((s) => s.capacity)];
	const maxAnimals = pen.animals + (pen.upgrades?.animals.length ?? 0);
	const isBounded =
		capacities.includes(capacity) &&
		owned.trough >= 0 &&
		owned.trough <= capacity &&
		owned.products >= 0 &&
		owned.animals.length >= pen.animals &&
		owned.animals.length <= maxAnimals;
	return isBounded ? [] : [`pen ${String(i)} is out of its bounds`];
}
