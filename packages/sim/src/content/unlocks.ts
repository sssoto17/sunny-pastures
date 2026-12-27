// What the Level table lists and what content defines, per unlock list (MUST-05.5): the content
// check's shared reads (ADR-0003, section 17). Built from arrays in content order; object keys only
// name ids and never decide an order that matters (MUST-10.6).
import type { Content, LevelRow, PenUpgrade, StoreId } from "./index.js";

/** The unlock lists of a Level-table row (`LevelRow`). */
export type UnlockKind =
	| "crops"
	| "facilities"
	| "pens"
	| "tiers"
	| "addOns"
	| "orderGoods"
	| "penUpgrades"
	| "storageUpgrades";

export const unlockKinds: readonly UnlockKind[] = [
	"crops",
	"facilities",
	"pens",
	"tiers",
	"addOns",
	"orderGoods",
	"penUpgrades",
	"storageUpgrades",
];

/** One place an id appears: a Level's listing, or the content entry that defines it. */
export interface Entry {
	readonly id: string;
	readonly path: string;
	/** What the content holds at `path`, for the failure message. */
	readonly value: unknown;
}

/** A Level's listing of an id, Level 1 first (row i is Level i + 1). */
export interface Listing extends Entry {
	readonly level: number;
}

/** Every listing of each id of `kind`, in Level order: the first one unlocks it (`progress/`). */
export function mapListings(
	content: Content,
	kind: UnlockKind,
): ReadonlyMap<string, readonly Listing[]> {
	const listings = new Map<string, Listing[]>();
	content.levels.forEach((row, i) => {
		listEntries(row, kind).forEach(({ id, value }, j) => {
			const listing = {
				id,
				value,
				level: i + 1,
				path: `levels[${String(i)}].${kind}[${String(j)}]`,
			};
			listings.set(id, [...(listings.get(id) ?? []), listing]);
		});
	});
	return listings;
}

/** The Level that unlocks `id`, the first that lists it, or null if none does. */
export function findUnlockLevel(
	listings: ReadonlyMap<string, readonly Listing[]>,
	id: string,
): number | null {
	return listings.get(id)?.[0]?.level ?? null;
}

/** Every id of `kind` that content defines, each where it is defined. */
export function listDefined(content: Content, kind: UnlockKind): readonly Entry[] {
	switch (kind) {
		case "crops":
			return Object.keys(content.crops).map((id) => ({
				id,
				path: `crops.${id}`,
				value: id,
			}));
		case "facilities":
			return content.facilities.map(({ id }, i) => ({
				id,
				path: `facilities[${String(i)}]`,
				value: id,
			}));
		case "pens":
			return content.pens.map(({ id }, i) => ({
				id,
				path: `pens[${String(i)}]`,
				value: id,
			}));
		case "tiers":
			return content.facilities.flatMap((facility, i) =>
				facility.tiers.map((_row, j) => ({
					id: formatTierId(facility.id, j + 2),
					path: `facilities[${String(i)}].tiers[${String(j)}]`,
					value: { facility: facility.id, tier: j + 2 },
				})),
			);
		case "addOns":
			return Object.keys(content.addOns).map((id) => ({
				id,
				path: `addOns.${id}`,
				value: id,
			}));
		case "orderGoods":
			return content.orderGoods.map(({ good }, i) => ({
				id: good,
				path: `orderGoods[${String(i)}]`,
				value: good,
			}));
		case "penUpgrades":
			return content.pens.flatMap((pen, i) =>
				penUpgrades.flatMap((upgrade) =>
					(pen.upgrades?.[upgrade] ?? []).map((_step, j) => ({
						id: formatPenUpgradeId(pen.id, upgrade, j + 1),
						path: `pens[${String(i)}].upgrades.${upgrade}[${String(j)}]`,
						value: { pen: pen.id, upgrade, step: j + 1 },
					})),
				),
			);
		case "storageUpgrades":
			return (["silo", "barn"] as const).flatMap((store) =>
				(content[store].upgrades ?? []).map((_step, j) => ({
					id: formatStorageUpgradeId(store, j + 1),
					path: `${store}.upgrades[${String(j)}]`,
					value: { store, step: j + 1 },
				})),
			);
	}
}

/** One id per storage upgrade step, quoted as `formatTierId` quotes a tier's. */
function formatStorageUpgradeId(store: StoreId, step: number): string {
	return JSON.stringify([store, step]);
}

/** Both pen upgrades, trough first: the order the check lists their steps in. */
export const penUpgrades: readonly PenUpgrade[] = ["trough", "animals"];

/** One id per pen upgrade step, quoted as `formatTierId` quotes a tier's. */
export function formatPenUpgradeId(pen: string, upgrade: PenUpgrade, step: number): string {
	return JSON.stringify([pen, upgrade, step]);
}

/** One id per facility tier: JSON quotes the facility id, so no two tiers share one. */
export function formatTierId(facility: string, tier: number): string {
	return JSON.stringify([facility, tier]);
}

function listEntries(row: LevelRow, kind: UnlockKind): readonly Omit<Entry, "path">[] {
	if (kind === "tiers") {
		return row.tiers.map((tier) => ({
			id: formatTierId(tier.facility, tier.tier),
			value: tier,
		}));
	}

	if (kind === "penUpgrades") {
		// Absent in rules version 1, which has no pen upgrades (ADR-0006, section 8).
		return (row.penUpgrades ?? []).map((unlock) => ({
			id: formatPenUpgradeId(unlock.pen, unlock.upgrade, unlock.step),
			value: unlock,
		}));
	}

	if (kind === "storageUpgrades") {
		// Absent before rules version 3, which has no storage upgrades (ADR-0006, section 8).
		return (row.storageUpgrades ?? []).map((unlock) => ({
			id: formatStorageUpgradeId(unlock.store, unlock.step),
			value: unlock,
		}));
	}

	return row[kind].map((id) => ({ id, value: id }));
}
