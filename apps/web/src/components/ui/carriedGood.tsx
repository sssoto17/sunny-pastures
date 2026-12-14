import { tv } from "tailwind-variants/lite";

import { GoodPicture } from "./goodPicture";

export interface CarriedGoodProps {
	/** The good being carried, by id. */
	readonly id: string;
	/** Whether the drag stopped acting: it fades, and shakes once when motion is allowed. */
	readonly isRefused: boolean;
}

/**
 * A good held under the pointer while a drag carries it across the map (#1158, admin 14 Dec 2026):
 * its picture at a crop bubble's size, with no frame, over a lifted Badge's soft drop shadow. Its
 * owner places it; this only draws it. A refusal fades it and plays the goods' shake once, the
 * shake only when motion is allowed: the picture is direct manipulation, so it always follows, but
 * the shake is decoration.
 */
export function CarriedGood({ id, isRefused }: CarriedGoodProps) {
	return (
		<span data-refused={isRefused} className={carriedGood({ isRefused })}>
			<GoodPicture id={id} size="sm" />
		</span>
	);
}

const carriedGood = tv({
	base: "block drop-shadow-[0_2px_4px_rgb(60_40_20/0.25)] transition-opacity duration-(--duration-fast) ease-out",
	variants: {
		isRefused: {
			true: "opacity-50 motion-safe:animate-[token-shake_var(--duration-slow)_var(--ease-in-out)]",
			false: "",
		},
	},
});
