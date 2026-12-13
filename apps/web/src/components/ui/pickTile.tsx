import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface PickTileProps {
	/** The tile's accessible name: its picture is hidden. */
	label: string;
	isSelected: boolean;
	onPress: () => void;
	/** The tile's picture. */
	children: ReactNode;
	/** A small × on the top corner that acts on the tile's item without picking it. */
	dismiss?: { label: string; onPress: () => void } | null;
}

/** A tile in a set the player picks one of (#914); `aria-pressed` says which one is picked. */
export function PickTile({ label, isSelected, onPress, children, dismiss = null }: PickTileProps) {
	const styles = pickTile();
	return (
		<div className={styles.root()}>
			<AriaButton
				aria-label={label}
				aria-pressed={isSelected}
				onPress={onPress}
				className={styles.button()}
			>
				<span aria-hidden className="contents">
					{children}
				</span>
			</AriaButton>
			{dismiss !== null && (
				<AriaButton
					aria-label={dismiss.label}
					onPress={dismiss.onPress}
					className={styles.dismiss()}
				>
					<X size={16} aria-hidden="true" />
				</AriaButton>
			)}
		</div>
	);
}

/**
 * A square oatmeal button whose picked state is a barn-red edge on linen, raised, with
 * `aria-pressed` saying it. An optional linen circle on the top corner acts on the tile's item
 * without picking it (discard an order).
 */
const pickTile = tv({
	slots: {
		root: "relative",
		button: [
			"grid aspect-square w-full cursor-pointer place-items-center rounded-lg border-2 border-transparent bg-inset p-2 select-none",
			"transition-[scale,background-color,box-shadow] duration-(--duration-base) ease-out data-hovered:scale-104 data-pressed:scale-97 data-pressed:duration-(--duration-instant)",
			"aria-pressed:border-accent aria-pressed:bg-card aria-pressed:shadow-raised",
			"forced-colors:border-[ButtonText] forced-colors:aria-pressed:border-4 forced-colors:aria-pressed:border-[Highlight]",
			focusRing,
		].join(" "),
		dismiss: `absolute -top-2 -right-2 grid size-7 cursor-pointer place-items-center rounded-full border border-transparent bg-card text-ink shadow-raised transition-[background-color,color] duration-(--duration-fast) ease-out data-hovered:bg-danger data-hovered:text-on-accent forced-colors:border-[ButtonText] ${focusRing}`,
	},
});
