import { levelOf, type Content, type FarmState } from "@sunny-pastures/sim";

import type { Unlocked } from "@/server/store";

/** A Level or a facility tier the farm reached (MUST-19.3). */
export type Unlock = Unlocked["unlocks"][number];

/**
 * What the farm reached between `before` and `after` (#966): each Level above `before`'s, and each
 * facility tier above `before`'s (bought is tier 1, unbought 0), Levels first, each from the lowest.
 * The farms are compared, not the action read: a Level comes from a harvest, a collect or a delivery.
 */
export function findUnlocks(
	content: Pick<Content, "levels" | "facilities">,
	before: FarmState,
	after: FarmState,
): Unlock[] {
	const levels = countUp(levelOf(before.xp, content), levelOf(after.xp, content)).map(
		(level): Unlock => ({ kind: "level", reached: String(level) }),
	);
	const tiers = after.facilities.flatMap((owned, i) => {
		const id = content.facilities[i]?.id ?? String(i);
		return countUp(before.facilities[i]?.tier ?? 0, owned?.tier ?? 0).map((tier): Unlock => ({
			kind: "tier",
			reached: `${id}:${String(tier)}`,
		}));
	});
	return [...levels, ...tiers];
}

/** The whole numbers above `from`, up to and including `to`; none when `to ≤ from`. */
function countUp(from: number, to: number): number[] {
	return Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i + 1);
}
