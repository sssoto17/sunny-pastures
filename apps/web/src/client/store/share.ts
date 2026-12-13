/**
 * `next`, with every part deep-equal to the same part of `previous` replaced by that part, so an
 * unchanged slice keeps its identity across clock ticks and a selector memoised on it holds
 * (#1002, decision 3). Pattern: structural sharing over plain JSON data (the farm, ADR-0003).
 * Rejected: comparing whole farms by hash, which keeps no part when any part changes.
 */
export function shareEqual<T>(previous: unknown, next: T): T {
	if (Object.is(previous, next)) return next;
	if (!isComposite(previous) || !isComposite(next)) return next;
	if (Array.isArray(previous) !== Array.isArray(next)) return next;

	const previousRecord = previous as Record<string, unknown>;
	const nextRecord = next as Record<string, unknown>;
	const keys = Object.keys(nextRecord);
	const shared = (Array.isArray(next) ? [] : {}) as Record<string, unknown>;
	let isPrevious = keys.length === Object.keys(previousRecord).length;
	let isNext = true;
	for (const key of keys) {
		const part = shareEqual(previousRecord[key], nextRecord[key]);
		shared[key] = part;
		if (!Object.hasOwn(previousRecord, key) || part !== previousRecord[key]) isPrevious = false;
		if (part !== nextRecord[key]) isNext = false;
	}
	if (isPrevious) return previous as T;

	return isNext ? next : (shared as T);
}

function isComposite(value: unknown): value is object {
	return typeof value === "object" && value !== null;
}
