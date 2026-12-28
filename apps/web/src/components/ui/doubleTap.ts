import { useRef } from "react";

/** How long after a tap a second one still belongs to it, in ms: the usual double-click time. */
const doubleTapMs = 500;

/** Whether a press on a question's answer is only the second tap of the press that asked it. */
export interface DoubleTapGuard {
	/** Call as the question is asked. */
	readonly start: () => void;
	readonly isSecondTap: () => boolean;
}

/**
 * Keeps a double tap from answering a question asked in place: its answer lies under the button it
 * replaces, so the second tap would buy (#1567). Pattern: a guard over a ref, so it draws nothing.
 * Rejected: disabling the answer for that time, which would flash and drop the keyboard's focus.
 */
export function useDoubleTapGuard(): DoubleTapGuard {
	const startedAt = useRef(Number.NEGATIVE_INFINITY);
	return {
		start: () => {
			startedAt.current = performance.now();
		},
		isSecondTap: () => performance.now() - startedAt.current < doubleTapMs,
	};
}
