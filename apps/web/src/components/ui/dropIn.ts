/** Falls from 96 map px up, squashes as it lands, springs once and stands. */
const dropKeyframes: Keyframe[] = [
	{ translate: "0 -96px", scale: "1", opacity: 0, easing: "cubic-bezier(0.5, 0, 0.9, 0.6)" },
	{ opacity: 1, offset: 0.2 },
	{ translate: "0 0", scale: "1", opacity: 1, offset: 0.5 },
	{ translate: "0 0", scale: "1.18 0.8", offset: 0.62 },
	{ translate: "0 0", scale: "0.94 1.1", offset: 0.8 },
	{ translate: "0 0", scale: "1", opacity: 1 },
];

const dropMs = 640;

/** When the piece touches the ground, half way through: what bursts from it waits this long. */
export const dropLandMs = dropMs / 2;

/**
 * Drops a new piece onto the map where it stands, once: what a pen's upgrade adds (#1527). Bigger
 * than `popIn`, since it adds to a building the player already knows. A picture still loading drops
 * once it has loaded. It plays under reduced motion too, as the map's own motion (DESIGN.md, "The
 * Still Stall Rule"). Pattern: `popIn`'s, a function over the Web Animations API.
 */
export function dropIn(element: HTMLElement): void {
	if (typeof element.animate !== "function") return;

	const drop = () => {
		element.animate(dropKeyframes, dropMs);
	};
	if (element instanceof HTMLImageElement && !element.complete) {
		element.addEventListener("load", drop, { once: true });
	} else drop();
}
