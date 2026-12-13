import { tv } from "tailwind-variants/lite";

import type { ToastTone } from "./index";
import { focusRing, raised } from "./shared";
import { folderTab, sheetFrame } from "./tabbedDialog";

/*
 * The primitives' styles (ADR-0010, section 6; #611), keyed on their existing props through
 * tailwind-variants. Tokens and roles are in DESIGN.md.
 */

export const toast = {
	// Above the dialog scrim (z-50), so a toast raised while a dialog is open stays readable.
	// 4.25 rem above where the map controls' tray sits, max(0.75rem, inset) (map/index.tsx), so it
	// clears the tray (about 3.4 rem tall) with a 0.875 rem gap at 360 px (#612, #847). With no
	// home-bar inset that is 5 rem up.
	region: `fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+4.25rem)] left-1/2 z-60 flex w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 flex-col-reverse gap-2 rounded-lg ${focusRing}`,
	// React Aria 1.22's Toast sets no data-entering or data-exiting, so it takes no enter or exit styles.
	// The tones (DESIGN.md, Components, "Toast"; #847). The padding is per tone, so the icons line up
	// whatever the edge. The per-side border utilities follow `raised`'s shorthand in Tailwind's
	// output, so they refine its border rather than fight it.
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
	// Each clears 3:1 on linen (DESIGN.md, "Contrast"); in forced colours they turn CanvasText.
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

/**
 * A sheet dialog (#914): TabbedDialog's frame with one folder tab, which is the dialog's heading,
 * so the order board looks like the storage dialog without pretending to have tabs.
 */
export const sheetDialog = {
	modal: sheetFrame.modal,
	dialog: sheetFrame.dialog,
	frame: "grid min-h-0 grid-rows-[auto_minmax(0,1fr)]",
	bar: sheetFrame.bar,
	title: `${folderTab} z-10 -mb-px h-14 bg-card px-4 text-ink forced-colors:border-[CanvasText]`,
	close: sheetFrame.close,
	sheet: sheetFrame.sheet,
	// A little taller than TabbedDialog's sheet: its side panel holds an order of up to three goods
	// with both buttons (#914).
	body: "h-[min(32rem,calc(100dvh-6.5rem))] max-sm:h-[min(38rem,calc(100dvh-6.5rem))] overflow-auto overscroll-contain outline-none",
};

/**
 * A tile to pick from a set (#914): a square oatmeal button whose picked state is a barn-red edge
 * on linen, raised, with `aria-pressed` saying it. An optional linen circle on the top corner acts
 * on the tile's item without picking it (discard an order).
 */
export const pickTile = {
	root: "relative",
	button: [
		"grid aspect-square w-full cursor-pointer place-items-center rounded-lg border-2 border-transparent bg-inset p-2 select-none",
		"transition-[scale,background-color,box-shadow] duration-(--duration-base) ease-out data-hovered:scale-104 data-pressed:scale-97 data-pressed:duration-(--duration-instant)",
		"aria-pressed:border-accent aria-pressed:bg-card aria-pressed:shadow-raised",
		"forced-colors:border-[ButtonText] forced-colors:aria-pressed:border-4 forced-colors:aria-pressed:border-[Highlight]",
		focusRing,
	].join(" "),
	dismiss: `absolute -top-2 -right-2 grid size-7 cursor-pointer place-items-center rounded-full border border-transparent bg-card text-ink shadow-raised transition-[background-color,color] duration-(--duration-fast) ease-out data-hovered:bg-danger data-hovered:text-on-accent forced-colors:border-[ButtonText] ${focusRing}`,
};
