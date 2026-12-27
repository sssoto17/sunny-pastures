import type { ReactNode, Ref } from "react";
import { Button as AriaButton, type PressEvent } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

/**
 * The buttons (ADR-0010, section 6): thin React Aria wrappers. Callers pass no class names; each
 * sets `data-variant` and `data-size` from its props and takes its styles from `tv()` below, keyed
 * on the same props (#611). Pattern: Adapter over React Aria Components, with a closed set of
 * variants.
 */

export type ButtonVariant = "primary" | "secondary" | "quiet" | "raised" | "danger" | "dangerQuiet";
export type ButtonSize = "sm" | "md";

export interface ButtonProps {
	/** @default "secondary" */
	variant?: ButtonVariant;
	/** @default "md" */
	size?: ButtonSize;
	children: ReactNode;
	onPress?: (event: PressEvent) => void;
	isDisabled?: boolean;
	/**
	 * Off, as `isDisabled` looks, but still focusable and pressable (`aria-disabled`), so a Tooltip
	 * on it can say why; its `onPress` opens that Tooltip rather than acting. @default false
	 */
	isRefused?: boolean;
	/** The row's whole width at 52 px tall, in place of `size`: a panel's last action. @default false */
	isWide?: boolean;
	/** `"submit"` sends the form it sits in, so Enter in a field presses it too. @default "button" */
	type?: "button" | "submit";
}

export function Button({
	variant = "secondary",
	size = "md",
	isRefused = false,
	isWide = false,
	...rest
}: ButtonProps) {
	return (
		<AriaButton
			{...rest}
			{...(isRefused ? { "aria-disabled": true } : {})}
			data-variant={variant}
			data-size={size}
			className={isWide ? button({ variant, isWide }) : button({ variant, size })}
		/>
	);
}

export interface IconButtonProps {
	/** The accessible name: an icon has no text of its own. */
	label: string;
	/** @default "quiet" */
	variant?: ButtonVariant;
	/** @default "md" */
	size?: ButtonSize;
	/** The icon. */
	children: ReactNode;
	onPress?: (event: PressEvent) => void;
	isDisabled?: boolean;
	/** For a button that shows and hides a piece beside it (the HUD's ⓘ, #1177). */
	"aria-expanded"?: boolean;
	"aria-controls"?: string;
	ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ label, variant = "quiet", size = "md", ...rest }: IconButtonProps) {
	return (
		<AriaButton
			{...rest}
			aria-label={label}
			data-variant={variant}
			data-size={size}
			className={iconButton({ variant, size })}
		/>
	);
}

const pressable = [
	"inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent font-bold leading-none select-none",
	"transition-[background-color,scale] duration-(--duration-fast) ease-out motion-safe:data-pressed:scale-[0.97]",
	"data-disabled:cursor-not-allowed data-disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
	"forced-colors:border-[ButtonText] forced-colors:data-disabled:border-[GrayText] forced-colors:data-disabled:text-[GrayText] forced-colors:data-disabled:opacity-100",
	focusRing,
].join(" ");

const pressableVariants = {
	primary:
		"bg-accent text-on-accent shadow-flat data-hovered:bg-accent-ink data-pressed:bg-accent-ink",
	// Oatmeal, not linen, so a secondary button still reads as one on a card (#611 critique).
	// Hover and press shade the fill 8% toward walnut. A mix of two tokens, kept on background-color
	// so the transition fades it: a gradient layer would snap, and no token holds the shade (#1016).
	secondary:
		"bg-inset text-ink shadow-flat data-hovered:bg-[color-mix(in_oklab,var(--color-inset),var(--color-ink)_8%)] data-pressed:bg-[color-mix(in_oklab,var(--color-inset),var(--color-ink)_8%)]",
	quiet: "bg-transparent text-ink data-hovered:bg-inset data-pressed:bg-inset",
	// A round linen piece standing on the map, as the HUD's ⓘ (#1132's Resolution; #1177).
	raised: "rounded-full! bg-card text-ink shadow-raised data-hovered:shadow-float",
	// Brick ink on a brick edge, filled only under the pointer: a destructive action beside the
	// screen's one barn-red button, which a brick fill would make a second red (#914).
	dangerQuiet:
		"border-danger! bg-transparent text-danger data-hovered:bg-danger/10 data-pressed:bg-danger/10",
	// Shaded 20% toward walnut under the pointer, as the secondary is 8%.
	danger:
		"bg-danger text-on-accent shadow-flat data-hovered:bg-[color-mix(in_oklab,var(--color-danger),var(--color-ink)_20%)] data-pressed:bg-[color-mix(in_oklab,var(--color-danger),var(--color-ink)_20%)]",
} as const satisfies Record<ButtonVariant, string>;

/** Targets: 32 px small and 44 px medium, both above WCAG 2.5.8's 24 px. */
const button = tv({
	base: pressable,
	variants: {
		variant: pressableVariants,
		size: {
			sm: "min-h-8 min-w-8 px-3 text-sm",
			md: "min-h-11 min-w-11 px-4 text-base",
		} satisfies Record<ButtonSize, string>,
		isWide: { true: "min-h-13 w-full px-4 text-base", false: "" },
	},
});

/**
 * Square targets of the same sizes; the icon sets its own size. The dialogs' and toasts' close
 * buttons take its quiet look too.
 */
export const iconButton = tv({
	base: pressable,
	variants: {
		variant: pressableVariants,
		size: { sm: "size-8", md: "size-11" } satisfies Record<ButtonSize, string>,
	},
});
