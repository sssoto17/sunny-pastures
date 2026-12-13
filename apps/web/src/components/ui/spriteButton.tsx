import type { FocusEvent, ReactNode } from "react";
import { Button as AriaButton, type PressEvent } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface SpriteButtonProps {
	/** The sprite, whose `alt` names the button, and its hit area. */
	children: ReactNode;
	onPress?: (event: PressEvent) => void;
	onFocus?: (event: FocusEvent) => void;
}

/** A piece on the map: a button that is only its picture, with the shared focus ring (#612). */
export function SpriteButton(props: SpriteButtonProps) {
	return <AriaButton {...props} className={spriteButton()} />;
}

/**
 * A lot on the map (#612): the sprite is the button, so it has no fill, padding or minimum size;
 * its hit area is the tile inside it. Hover brightens it and, when motion is allowed, lifts it 2 px,
 * like a piece picked up off the board.
 */
const spriteButton = tv({
	base: [
		"relative block cursor-pointer rounded-lg select-none",
		"transition-[translate,filter] duration-(--duration-fast) ease-out data-hovered:brightness-105 motion-safe:data-hovered:-translate-y-0.5 motion-safe:data-pressed:translate-y-0",
		focusRing,
	],
});
