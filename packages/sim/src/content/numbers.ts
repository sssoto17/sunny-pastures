// The content check's rules on numbers and timers (ADR-0003, section 17).
import { fail, isTimer } from "./failure.js";
import type { Content, ContentFailure } from "./index.js";

/**
 * R1 (D16; ADR-0003, section 10): every number in content is a safe integer, not -0 and not
 * negative: prices, coins, XP, amounts, capacities, plots, slots and per-milles alike. The rules
 * add, multiply and store them, so a fraction or a -0 would reach the state.
 */
export function checkNumbers(content: Content): ContentFailure[] {
	return listNumbers(content, "").flatMap(([path, value]) =>
		Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0)
			? []
			: [fail("safeInteger", path, value, "content numbers are safe integers of 0 or more (D16).")],
	);
}

/**
 * R2 (MUST-10.4): every timer is a whole number of seconds from 10 s to 24 h: each crop's grow
 * times, each recipe's tier-1 and
 * first-job times, each pen's laying time and both refill delays at every Level.
 * A 0 s recipe or pen time repeats a step key, which `advance` throws on (#86, #88).
 */
export function checkTimers(content: Content): ContentFailure[] {
	const timers: [string, number][] = [
		...Object.entries(content.crops).flatMap(([id, crop]) =>
			listTimes(`crops.${id}`, {
				growSeconds: crop.growSeconds,
				firstLevelGrowSeconds: crop.firstLevelGrowSeconds,
			}),
		),
		...content.facilities.flatMap((facility, i) =>
			Object.entries(facility.recipes).flatMap(([id, recipe]) =>
				listTimes(`facilities[${String(i)}].recipes.${id}`, {
					seconds: recipe.seconds,
					firstJobSeconds: recipe.firstJobSeconds,
				}),
			),
		),
		...content.pens.map((pen, i): [string, number] => [`pens[${String(i)}].seconds`, pen.seconds]),
		...content.levels.flatMap((row, i): [string, number][] => [
			[`levels[${String(i)}].refillSeconds.delivered`, row.refillSeconds.delivered],
			[`levels[${String(i)}].refillSeconds.discarded`, row.refillSeconds.discarded],
		]),
	];
	return timers.flatMap(([path, seconds]) =>
		isTimer(seconds)
			? []
			: [
					fail(
						"timer",
						path,
						seconds,
						"a timer is a whole number of seconds from 10 to 86400 (MUST-10.4).",
					),
				],
	);
}

/** The `times` that content sets, each with its path under `path`. */
function listTimes(
	path: string,
	times: Readonly<Record<string, number | undefined>>,
): [string, number][] {
	return Object.entries(times).flatMap(([key, seconds]): [string, number][] =>
		seconds === undefined ? [] : [[`${path}.${key}`, seconds]],
	);
}

/** Every number in `value`, with its path (`levels[1].xp`). */
function listNumbers(value: unknown, path: string): [string, number][] {
	if (typeof value === "number") return [[path, value]];

	if (Array.isArray(value)) {
		return value.flatMap((item, i) => listNumbers(item, `${path}[${String(i)}]`));
	}

	if (typeof value === "object" && value !== null) {
		return Object.entries(value).flatMap(([key, item]) =>
			listNumbers(item, path === "" ? key : `${path}.${key}`),
		);
	}

	return [];
}
