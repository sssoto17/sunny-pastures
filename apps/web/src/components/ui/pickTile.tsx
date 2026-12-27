import type { ReactNode, Ref } from "react";
import { ToggleButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface PickTileProps {
	/** The accessible name: "Eggs: 9", or a store's fill and upgrade. */
	readonly label: string;
	/** Picked: linen, raised, with a 2 px barn red edge, and `aria-pressed`. */
	readonly isPicked: boolean;
	/** Its picture faded and its words muted: a good the farm has none of. @default false */
	readonly isFaded?: boolean;
	/** A small piece in its corner: the store's picture on a good, the UpgradeMark on a store. */
	readonly corner?: ReactNode;
	/** `card`: a store card, its content in a row; `tile`: a good in a grid, centred. @default "tile" */
	readonly layout?: "card" | "tile";
	/** A good's count under its picture, bold and tabular; none on a store card. */
	readonly count?: number;
	/** Every press, also on a picked one, so a second press keeps it picked. */
	readonly onPress: () => void;
	readonly children: ReactNode;
	readonly ref?: Ref<HTMLButtonElement>;
}

/**
 * One of a set the player picks from, whose details show beside it (#1265, decided in #1146, C1):
 * Storage's store cards and goods. Unpicked, it is a light oatmeal piece; picked, linen with the
 * raised shadow and a barn red edge, swapped at once, since nothing moves on a pick (#1146's
 * motion sheet). Pattern: a presentational atom over React Aria's ToggleButton, so a screen reader
 * hears which is picked; rejected: Tabs, whose panel would hold one store and hide the other
 * (#1146, round 1's B), and a radio group, which moves the pick with the arrow keys before a press.
 */
export function PickTile({
	label,
	isPicked,
	isFaded = false,
	corner = null,
	layout = "tile",
	count,
	onPress,
	children,
	ref,
}: PickTileProps) {
	const styles = pickTile({ layout, isPicked, isFaded });
	return (
		<ToggleButton
			aria-label={label}
			isSelected={isPicked}
			onChange={onPress}
			{...(isPicked ? { "data-picked": "" } : {})}
			{...(isFaded ? { "data-faded": "" } : {})}
			{...(ref === undefined ? {} : { ref })}
			className={styles.root()}
		>
			<span className={styles.body()}>
				{children}
				{count !== undefined && <span className={styles.count()}>{count}</span>}
			</span>
			{corner !== null && <span className={styles.corner()}>{corner}</span>}
		</ToggleButton>
	);
}

const pickTile = tv({
	slots: {
		// In forced colours the fill and shadow vanish, so the pick is a Highlight edge (#1265 review).
		root: `relative grid min-h-11 w-full min-w-11 cursor-pointer rounded-lg border-2 text-ink select-none forced-colors:border-[ButtonText] forced-colors:data-selected:border-[Highlight] ${focusRing}`,
		body: "grid w-full min-w-0",
		count: "text-sm leading-tight font-extrabold tabular-nums",
		corner: "absolute",
	},
	variants: {
		layout: {
			// Room on the right for the UpgradeMark, which sits on the card's corner on a phone.
			card: {
				root: "p-2 pr-8 text-left max-sm:pr-2",
				corner: "top-2 right-2 max-sm:-top-2 max-sm:-right-2",
			},
			tile: {
				root: "rounded-md px-0.5 pt-2 pb-1",
				body: "justify-items-center",
				corner: "top-0.5 left-0.5 size-4.5 *:size-full *:object-contain",
			},
		},
		// Unpicked: 40% linen over oatmeal, so it stands off the well without competing with the pick.
		isPicked: {
			true: { root: "border-accent bg-card shadow-raised" },
			false: {
				root: "bg-[color-mix(in_srgb,var(--color-card)_40%,var(--color-inset))] data-hovered:bg-inset",
			},
		},
		isFaded: {
			true: { body: "text-muted [&_img]:opacity-40 [&_img]:grayscale-80" },
			false: {},
		},
	},
	// One border colour per tile, since the lite build merges no classes: a good's tile keeps an
	// `edge` line unpicked, a store card none.
	compoundVariants: [
		{ layout: "tile", isPicked: false, class: { root: "border-edge" } },
		{ layout: "card", isPicked: false, class: { root: "border-transparent" } },
	],
});
