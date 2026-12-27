import { checkContent, v3Content } from "../index.js";
import type { Content, ContentRule } from "../index.js";

/** Content with every field writable, so a test changes the fewest values that break one rule. */
export type Draft<T> = T extends readonly (infer U)[]
	? Draft<U>[]
	: T extends object
		? { -readonly [K in keyof T]: Draft<T[K]> }
		: T;

/**
 * A fresh, writable copy of rules version 3's content: the slice grown by M6 (#857, #861), as a JSON
 * copy, since content is plain data. The check's tests break this copy, never a version's content:
 * versions 1 to 11 are frozen (#856, #926, #1191, #1439, #1502, #1514, #1526, #1527, #1533).
 */
export function draftSlice(): Draft<Content> {
	return JSON.parse(JSON.stringify(v3Content)) as Draft<Content>;
}

/**
 * The draft without the pen upgrades (#862), for a test that moves or copies a pen and checks
 * another rule: the steps would follow the pen into failures of their own.
 */
export function dropPenUpgrades(content: Draft<Content>): Draft<Content> {
	for (const pen of content.pens) delete pen.upgrades;
	for (const level of content.levels) delete level.penUpgrades;
	return content;
}

/** Level `level` of the draft's Level table, counted from 1. */
export function findLevel(
	content: Draft<Content>,
	level: number,
): Draft<Content>["levels"][number] {
	return requireFound(content.levels[level - 1], `Level ${String(level)}`);
}

export function findCrop(content: Draft<Content>, id: string): Draft<Content>["crops"][string] {
	return requireFound(content.crops[id], `crop ${id}`);
}

export function findFacility(
	content: Draft<Content>,
	id: string,
): Draft<Content>["facilities"][number] {
	return requireFound(
		content.facilities.find((entry) => entry.id === id),
		`facility ${id}`,
	);
}

export function findRecipe(
	content: Draft<Content>,
	facilityId: string,
	id: string,
): Draft<Content>["facilities"][number]["recipes"][string] {
	return requireFound(findFacility(content, facilityId).recipes[id], `recipe ${id}`);
}

export function findPen(content: Draft<Content>, id: string): Draft<Content>["pens"][number] {
	return requireFound(
		content.pens.find((entry) => entry.id === id),
		`pen ${id}`,
	);
}

export function findOrderGood(
	content: Draft<Content>,
	good: string,
): Draft<Content>["orderGoods"][number] {
	return requireFound(
		content.orderGoods.find((entry) => entry.good === good),
		`order good ${good}`,
	);
}

/**
 * What the check reports, as [rule, path] in its order: a test asserts the whole list, so it
 * proves the rule it breaks fails and no other does.
 */
export function listFailures(content: Content): readonly (readonly [ContentRule, string])[] {
	return checkContent(content).map(({ rule, path }) => [rule, path] as const);
}

function requireFound<T>(value: T | undefined, what: string): T {
	if (value === undefined) throw new Error(`Version 3's content has no ${what}.`);

	return value;
}
