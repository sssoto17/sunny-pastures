import type { FocusEvent, ReactNode } from "react";
import { Button as AriaButton, type PressEvent } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface SpriteButtonProps {
	/** The sprite, whose `alt` names the button, and its hit area. */
	children: ReactNode;
	onPress?: (event: PressEvent) => void;
	onFocus?: (event: FocusEvent) => void;
	onBlur?: (event: FocusEvent) => void;
	/** A mouse or pen moving onto or off it; touch never hovers (#1144). */
	onHoverChange?: (isHovering: boolean) => void;
	/**
	 * Both brighten on hover and stay put; `plot` also lifts 6 px with a warm shadow while the
	 * popover it opens is open (#1091). @default "piece"
	 */
	variant?: "piece" | "plot";
	/**
	 * `hop` hops 7 px every 6 s, as waiting goods do; `shake` says no once; `breathe` swells gently
	 * from its base while a building works (#1144), resting under reduced motion. @default "rest"
	 */
	motion?: "rest" | "hop" | "shake" | "breathe";
	/** Change it to play `shake` again. @default 0 */
	motionKey?: number;
}

/** A piece on the map: a button that is only its picture, with the shared focus ring (#612). */
export function SpriteButton({
	children,
	variant = "piece",
	motion = "rest",
	motionKey = 0,
	...props
}: SpriteButtonProps) {
	const styles = spriteButton({ variant, motion });
	return (
		<AriaButton {...props} data-variant={variant} data-motion={motion} className={styles.root()}>
			{/* The motion plays on the inner box, so a replay never remounts the focused button. */}
			<span key={motionKey} className={styles.motion()}>
				{children}
			</span>
		</AriaButton>
	);
}

/**
 * A piece's brightening (#1189): a hovered button's, and a picture's lit with its button, such as a
 * pen's parts drawn as scenery (`data-lit`, #1291), so the two never drift apart.
 */
const glow = [
	"data-hovered:brightness-110 data-hovered:saturate-105",
	"data-lit:brightness-110 data-lit:saturate-105",
].join(" ");

/**
 * A picture that brightens with its piece's button while it carries `data-lit` (#1291): the
 * button's filter, fading as the button's does. It takes no press of its own.
 */
export const spritePartClass = [
	"[transition:filter_var(--duration-base)_var(--ease-in-out)]",
	glow,
].join(" ");

/**
 * A working building's slow swell (#1055), for a picture drawn outside its button too, as the dairy's
 * storehouse is (#1497). The picture's own transform origin is its base.
 */
export const spriteBreatheClass =
	"motion-safe:animate-[building-breathe_var(--duration-ambient)_var(--ease-in-out)_infinite]";

/**
 * The picture of a piece to come, inside the button that offers it (#1240's Resolution): at 32% and
 * greyed (grayscale 0.7, sepia 0.2); 50% and less grey while the button is hovered, 55% while the
 * popover it opens is open. It fades over Base with `ease-in-out`, as the brightening does (#1189),
 * and takes no press of its own.
 */
export const spriteGhostClass = [
	"pointer-events-none opacity-32 grayscale-70 sepia-20",
	"transition duration-(--duration-base) ease-(--ease-in-out)",
	"in-data-hovered:opacity-50 in-data-hovered:grayscale-40",
	"in-aria-expanded:opacity-55 in-aria-expanded:grayscale-30 in-aria-expanded:sepia-15",
].join(" ");

/**
 * A lot on the map (#612): the sprite is the button, so it has no fill, padding or minimum size;
 * its hit areas, its tile and its picture's visible pixels, are inside it (ADR-0010, "Hit
 * areas"). Every piece brightens on hover (brightness 1.1, saturation 1.05) and stays put,
 * as the facility prototype's buildings do (#1091, #1189), so a swipe across the field doesn't
 * jitter. The brightening fades over `--duration-base` (240 ms) with
 * `--ease-in-out`, on and off, for every player: it changes colour, not position, and a CSS
 * transition turns round from where it is. The plot whose popover is open lifts 6 px over a warm
 * shadow and stays bright, in place of an outline; its lift keeps `--duration-fast` and
 * `ease-out`, and the shadow, a filter, fades in with the brightening.
 */
const spriteButton = tv({
	slots: {
		root: [
			"relative block cursor-pointer rounded-lg select-none",
			"[transition:filter_var(--duration-base)_var(--ease-in-out),translate_var(--duration-fast)_var(--ease-out)]",
			glow,
			focusRing,
		].join(" "),
		motion: "block",
	},
	variants: {
		variant: {
			piece: {},
			plot: {
				root: [
					"aria-expanded:-translate-y-1.5 aria-expanded:brightness-110 aria-expanded:saturate-105",
					"aria-expanded:drop-shadow-[0_8px_10px_rgb(60_40_20/0.28)]",
				].join(" "),
			},
		},
		motion: {
			rest: {},
			// The goods' wave and shake (#1054), so a ripe crop and a full silo move as goods do.
			hop: { motion: "animate-[goods-wave_6s_var(--ease-in-out)_infinite]" },
			shake: { motion: "animate-[token-shake_var(--duration-slow)_var(--ease-in-out)]" },
			// A working building (#1055): an interface loop on the ambient beat, so it rests under
			// reduced motion (DESIGN.md, The Still Stall Rule).
			breathe: { motion: `origin-bottom ${spriteBreatheClass}` },
		},
	},
});
