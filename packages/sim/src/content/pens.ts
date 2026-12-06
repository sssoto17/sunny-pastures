// The content check's rules on animal pens (MUST-02; ADR-0003, sections 13 and 17).
import { fail } from "./failure.js";
import type { Content, ContentFailure } from "./index.js";
import { filterRequired } from "./production.js";

/**
 * MUST-02.1's animals, as content names their pens. Chickens (`needs: null`) are always required;
 * cows once content names cow feed or milk (`filterRequired`), so version 1's content, frozen
 * before cows (#856), still passes (ADR-0006, "Consequences"; #859).
 */
const specAnimals = [
	{ pen: "chickenPen", animals: "chickens", feed: "chickenFeed", product: "egg", needs: null },
	{ pen: "cowPen", animals: "cows", feed: "cowFeed", product: "milk", needs: ["cowFeed", "milk"] },
] as const;

/**
 * R21 (MUST-02.5; #86): a pen holds at least one animal, and its trough holds one portion at the
 * start, and each trough upgrade step raises it (MUST-06.3; #862). R22 (#86): its feed and product
 * aren't crops, which `storage/` would send to the silo. R23 (MUST-02.1): chickens eat chicken
 * feed and lay eggs, and cows eat cow feed and produce milk.
 */
export function checkPens(content: Content): ContentFailure[] {
	const isCrop = (good: string): boolean => Object.hasOwn(content.crops, good);
	const pens = content.pens.flatMap((pen, i) => {
		const at = `pens[${String(i)}]`;
		return [
			...(pen.animals >= 1
				? []
				: [fail("penSize", `${at}.animals`, pen.animals, "a pen holds at least 1 animal (#86).")]),
			...(pen.troughCapacity === 1
				? []
				: [
						fail(
							"penSize",
							`${at}.troughCapacity`,
							pen.troughCapacity,
							"a trough holds one portion at the start (MUST-02.5).",
						),
					]),
			...(pen.upgrades?.trough ?? []).flatMap((step, j, steps) =>
				step.capacity > (steps[j - 1]?.capacity ?? pen.troughCapacity)
					? []
					: [
							fail(
								"penSize",
								`${at}.upgrades.trough[${String(j)}].capacity`,
								step.capacity,
								"each trough upgrade raises the trough's capacity (MUST-06.3).",
							),
						],
			),
			...(["feed", "product"] as const).flatMap((field) =>
				isCrop(pen[field])
					? [
							fail(
								"penGoods",
								`${at}.${field}`,
								pen[field],
								"a pen's goods are barn goods, not crops (#86).",
							),
						]
					: [],
			),
		];
	});
	const animals = filterRequired(specAnimals, content).flatMap((spec) => {
		const i = content.pens.findIndex(({ id }) => id === spec.pen);
		const pen = content.pens[i];
		if (pen === undefined) {
			const ids = content.pens.map(({ id }) => id);
			return [fail("animals", "pens", ids, `content has ${spec.animals} (MUST-02.1; #72 D1).`)];
		}

		return (["feed", "product"] as const).flatMap((field) =>
			pen[field] === spec[field]
				? []
				: [
						fail(
							"animals",
							`pens[${String(i)}].${field}`,
							pen[field],
							`${spec.animals}' ${field} is ${spec[field]} (MUST-02.1).`,
						),
					],
		);
	});
	return [...pens, ...animals];
}
