import { tv } from "tailwind-variants/lite";

import type { BadgeTone, ToastTone } from "./index";
import { focusRing, raised } from "./shared";

/*
 * The primitives' styles (ADR-0010, section 6; #611), keyed on their existing props through
 * tailwind-variants. Tokens and roles are in DESIGN.md.
 */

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

/**
 * A HUD button (#911): a picture on a 56 px linen tile, named for assistive tech only, with an
 * optional badge on the top corner. Hover grows it a little, over the calm base duration, and
 * pressing settles it back (admin, 5 Dec). The scale runs under reduced motion too: it is small,
 * follows the pointer and never loops, which is what the Still Stall Rule guards against.
 */
export const tileButton = {
	root: `group relative grid size-14 shrink-0 cursor-pointer place-items-center rounded-xl select-none ${focusRing}`,
	tile: "grid size-14 place-items-center rounded-xl border border-transparent bg-card shadow-raised transition-[scale,box-shadow] duration-(--duration-base) ease-out group-data-hovered:scale-108 group-data-hovered:shadow-float group-data-pressed:scale-97 group-data-pressed:duration-(--duration-instant) forced-colors:border-[ButtonText]",
	badge: "absolute -top-1.5 -right-1.5",
};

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

/** A folder tab: rounded on top, open at the bottom where it meets the sheet. */
const folderTab =
	"relative flex items-center justify-center gap-2 rounded-t-lg border border-b-0 border-transparent font-display text-lg font-semibold select-none";

/**
 * A dialog of tabs (#911), modelled on a game's inventory: folder tabs stand on the sheet's top
 * edge, with the close button at the far end of their row. The modal itself is bare; the sheet
 * under the tabs is the card. An unselected tab is oatmeal, sits a little lower and shows only its
 * picture; the selected one is linen, taller, joins the sheet and shows its name too.
 */
export const tabbedDialog = {
	modal:
		"w-full max-w-2xl transition-[scale] duration-(--duration-slow) ease-out motion-safe:data-entering:scale-95",
	dialog: "grid max-h-[calc(100dvh-2rem)] outline-none",
	tabs: "grid min-h-0 grid-rows-[auto_minmax(0,1fr)]",
	// A fixed height, the selected tab's: while one tab shrinks and the other grows, the row and the
	// sheet under it stay put (#911).
	bar: "flex h-14 items-end justify-between gap-2 px-4",
	list: "flex items-end gap-1.5",
	tab: [
		`${folderTab} h-11 min-w-14 cursor-pointer bg-inset px-3 text-muted`,
		"transition-[height,background-color,color] duration-(--duration-base) ease-out data-hovered:text-ink",
		"data-selected:z-10 data-selected:-mb-px data-selected:h-14 data-selected:bg-card data-selected:px-4 data-selected:text-ink",
		"forced-colors:border-[CanvasText] forced-colors:data-selected:border-[Highlight]",
		focusRing,
	].join(" "),
	sheet: `${raised} relative min-h-0 overflow-hidden rounded-xl shadow-float`,
	// One height for every tab, so switching tabs never resizes the sheet and the centred dialog
	// never moves; the tab's content scrolls inside it.
	panel: "h-[min(28rem,calc(100dvh-6.5rem))] overflow-auto overscroll-contain outline-none",
	// Its own classes, not iconButton's quiet ones, whose transparent fill would fight bg-card (no class merger).
	close: `mb-1.5 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-transparent bg-card text-ink shadow-raised transition-[background-color,scale] duration-(--duration-fast) ease-out data-hovered:bg-inset motion-safe:data-pressed:scale-[0.97] forced-colors:border-[ButtonText] ${focusRing}`,
};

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
	modal: tabbedDialog.modal,
	dialog: tabbedDialog.dialog,
	frame: "grid min-h-0 grid-rows-[auto_minmax(0,1fr)]",
	bar: tabbedDialog.bar,
	title: `${folderTab} z-10 -mb-px h-14 bg-card px-4 text-ink forced-colors:border-[CanvasText]`,
	close: tabbedDialog.close,
	sheet: tabbedDialog.sheet,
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
