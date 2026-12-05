import { tv } from "tailwind-variants/lite";

import type { BadgeTone, ButtonSize, ButtonVariant, ToastTone } from "./index";

/*
 * The primitives' styles (ADR-0010, section 6; #611), keyed on their existing props through
 * tailwind-variants. The lite entry has no class merger: no variant overrides a base class, so
 * nothing needs merging. Tokens and roles are in DESIGN.md.
 *
 * Forced colours (#842): shadows and backgrounds vanish there, so every raised piece carries a
 * transparent border that becomes a system-colour border, and focus switches to Highlight.
 */

/**
 * Focus ring for every interactive primitive: React Aria sets data-focus-visible on keyboard focus.
 * `outline-solid` is required: `outline-none` leaves --tw-outline-style at none, which `outline-3`
 * reads. A 2 px linen halo fills the offset gap, so the ring keeps 6.16:1 over any map colour
 * (#611 critique); forced colours drop the halo and use Highlight.
 */
const focusRing =
	"outline-none data-focus-visible:outline-3 data-focus-visible:outline-solid data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-focus-visible:ring-2 data-focus-visible:ring-card forced-colors:data-focus-visible:outline-[Highlight] forced-colors:data-focus-visible:ring-0";

/** A raised surface: a card with a warm shadow, and a system-colour border in forced colours. */
const raised = "border border-transparent bg-card text-ink forced-colors:border-[CanvasText]";

const pressable = [
	"inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent font-bold leading-none select-none",
	"transition-[background-color,scale] duration-(--duration-fast) ease-out motion-safe:data-pressed:scale-[0.97]",
	"data-disabled:cursor-not-allowed data-disabled:opacity-50",
	"forced-colors:border-[ButtonText] forced-colors:data-disabled:border-[GrayText] forced-colors:data-disabled:text-[GrayText] forced-colors:data-disabled:opacity-100",
	focusRing,
].join(" ");

const pressableVariants = {
	primary:
		"bg-accent text-on-accent shadow-flat data-hovered:bg-accent-ink data-pressed:bg-accent-ink",
	// Oatmeal, not linen, so a secondary button still reads as one on a card (#611 critique).
	secondary:
		"bg-inset text-ink shadow-flat data-hovered:bg-[color-mix(in_oklab,var(--color-inset),var(--color-ink)_8%)] data-pressed:bg-[color-mix(in_oklab,var(--color-inset),var(--color-ink)_8%)]",
	quiet: "bg-transparent text-ink data-hovered:bg-inset data-pressed:bg-inset",
	danger:
		"bg-danger text-on-accent shadow-flat data-hovered:bg-[color-mix(in_oklab,var(--color-danger),var(--color-ink)_20%)] data-pressed:bg-[color-mix(in_oklab,var(--color-danger),var(--color-ink)_20%)]",
} as const satisfies Record<ButtonVariant, string>;

/** Targets: 32 px small and 44 px medium, both above WCAG 2.5.8's 24 px. */
export const button = tv({
	base: pressable,
	variants: {
		variant: pressableVariants,
		size: {
			sm: "min-h-8 min-w-8 px-3 text-sm",
			md: "min-h-11 min-w-11 px-4 text-base",
		} satisfies Record<ButtonSize, string>,
	},
});

/** Square targets of the same sizes; the icon sets its own size. */
export const iconButton = tv({
	base: pressable,
	variants: {
		variant: pressableVariants,
		size: { sm: "size-8", md: "size-11" } satisfies Record<ButtonSize, string>,
	},
});

/**
 * Text that takes focus only after the button that held it went away (a plot's status, an order's
 * heading): no ring for a pointer, but a keyboard player still sees where focus landed (#612 audit).
 */
export const focusTarget =
	"rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid forced-colors:focus-visible:outline-[Highlight]";

/**
 * A lot on the map (#612): the sprite is the button, so it has no fill, padding or minimum size;
 * its hit area is the tile inside it. Hover brightens it and, when motion is allowed, lifts it 2 px,
 * like a piece picked up off the board.
 */
export const spriteButton = [
	"relative block cursor-pointer rounded-lg select-none",
	"transition-[translate,filter] duration-(--duration-fast) ease-out data-hovered:brightness-105 motion-safe:data-hovered:-translate-y-0.5 motion-safe:data-pressed:translate-y-0",
	focusRing,
].join(" ");

/** The attention pulse runs only while data-pulse is set, and only without reduced motion. */
export const badge = tv({
	base: "inline-flex min-w-6 items-center justify-center rounded-full border border-transparent px-2 py-0.5 text-xs leading-normal font-bold tabular-nums forced-colors:border-[CanvasText]",
	variants: {
		tone: {
			neutral: "bg-inset text-ink",
			attention:
				"bg-accent text-on-accent data-pulse:animate-cue forced-colors:border-2 forced-colors:border-[Highlight]",
			success: "bg-success text-on-accent",
		} satisfies Record<BadgeTone, string>,
	},
});

export const panel = `${raised} grid content-start gap-3 rounded-lg p-4 shadow-raised`;

export const meter = {
	root: "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1",
	label: "text-sm font-bold",
	value: "text-sm text-muted tabular-nums",
	track:
		"col-span-2 h-2 overflow-hidden rounded-full border border-transparent bg-inset forced-colors:border-[CanvasText]",
	// The fill is the meter's information, so in forced colours it keeps a system colour
	// (Highlight) instead of vanishing into Canvas; that is what forced-color-adjust is for (#842).
	fill: "h-full rounded-full bg-success forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none",
};

/** Overlays fade in; they only slide or scale when motion is allowed (DESIGN.md, Motion). */
const enterExit =
	"transition-[opacity,translate,scale] duration-(--duration-base) ease-out data-entering:opacity-0 data-exiting:opacity-0";

export const popover = {
	root: `${raised} ${enterExit} max-w-[min(20rem,calc(100vw-2rem))] rounded-xl shadow-float motion-safe:data-[placement=bottom]:data-entering:-translate-y-1 motion-safe:data-[placement=top]:data-entering:translate-y-1`,
	// React Aria caps the popover's height at the space beside its trigger; the content scrolls inside
	// that cap, so a tall pen popover on a phone on its side keeps its buttons reachable (#612 audit).
	dialog: "grid max-h-[inherit] gap-3 overflow-y-auto overscroll-contain p-4 outline-none",
	arrow:
		"block fill-card forced-colors:fill-[Canvas] forced-colors:stroke-[CanvasText] group-data-[placement=bottom]:rotate-180 group-data-[placement=left]:-rotate-90 group-data-[placement=right]:rotate-90",
};

export const dialog = {
	overlay:
		"fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4 transition-opacity duration-(--duration-slow) ease-out data-entering:opacity-0 data-exiting:opacity-0",
	modal: `${raised} w-full max-w-md rounded-xl shadow-float transition-[scale] duration-(--duration-slow) ease-out motion-safe:data-entering:scale-95`,
	dialog: "grid max-h-[calc(100dvh-2rem)] gap-4 overflow-auto p-6 outline-none",
	// The close button sits in the top corner, pulled into the padding so the title keeps its line.
	header: "-mt-2 -mr-2 flex items-start justify-between gap-3",
	heading: "pt-2 text-xl",
};

export const toast = {
	// Above the dialog scrim (z-50), so a toast raised while a dialog is open stays readable.
	// 5 rem up plus the home bar's inset, so it clears the map controls' tray at 360 px (#612, #847):
	// the tray sits max(0.75rem, inset) up and is 3.25 rem tall (map/index.tsx), and 1 rem more
	// keeps a gap. With no inset that is the 5 rem DESIGN.md names.
	region: `fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+4.25rem)] left-1/2 z-60 flex w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 flex-col-reverse gap-2 rounded-lg ${focusRing}`,
	// React Aria 1.22's Toast sets no data-entering or data-exiting, so it takes no enter or exit styles.
	// A tone is a 4 px left edge and its icon's colour, on the same linen card (#847); the padding
	// is per tone, so the icons line up whatever the edge. In forced colours every edge turns
	// CanvasText: the icon's shape and the edges tell the tones apart (neutral 1 px, success a 4 px
	// left edge, danger also 2 px all round).
	toast: tv({
		base: `${raised} flex items-center gap-3 rounded-lg py-2 pr-2 shadow-raised ${focusRing}`,
		variants: {
			tone: {
				neutral: "pl-4",
				success: "border-l-4 border-l-success pl-3",
				danger: "border-l-4 border-l-danger pl-3 forced-colors:border-2 forced-colors:border-l-4",
			} satisfies Record<ToastTone, string>,
		},
	}),
	// Icons are UI parts, so each needs 3:1 on linen: muted 5.94, success 5.41, danger 6.17
	// (DESIGN.md, "Contrast"). In forced colours they take the text colour.
	icon: tv({
		base: "shrink-0 forced-colors:text-[CanvasText]",
		variants: {
			tone: {
				neutral: "text-muted",
				success: "text-success",
				danger: "text-danger",
			} satisfies Record<ToastTone, string>,
		},
	}),
	content: "min-w-0 flex-1 text-sm",
};
