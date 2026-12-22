/** 86% to full size and 40% to full opacity (#1240's Resolution). */
const popKeyframes: Keyframe[] = [
	{ scale: "0.86", opacity: 0.4 },
	{ scale: "1", opacity: 1 },
];

/** `--duration-base` and `--ease-out`, held to the tokens by the test. */
const popTiming: KeyframeAnimationOptions = {
	duration: 240,
	easing: "cubic-bezier(0.22, 1, 0.36, 1)",
};

/**
 * Pops a piece in where it stands, once, as a bought building does (#1288; DESIGN.md, "Lot for
 * sale"). It plays under reduced motion too, so it is for the map's own motion only (DESIGN.md,
 * "The Still Stall Rule").
 * Pattern: a function over the Web Animations API, called as the piece changes. Rejected: a CSS
 * class, which its owner would have to hold in state and take off again.
 */
export function popIn(element: HTMLElement): void {
	if (typeof element.animate === "function") element.animate(popKeyframes, popTiming);
}
