/*
 * The UI primitives (ADR-0010, section 6): thin React Aria wrappers every screen uses, one private
 * file per atom behind the export-only `index.tsx` (#1016). Callers pass no class names, colours or
 * sizes; each primitive sets `data-variant`, `data-size` or `data-tone` from its props and keys its
 * styles on the same props through tailwind-variants, in its own file (#611). Pattern: Adapter over
 * React Aria Components, with a closed set of variants, behind a Facade. The lite entry has no class
 * merger: no variant overrides a base class, so nothing needs merging.
 *
 * This file holds the style fragments several atoms share. Tokens and roles are in DESIGN.md.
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
export const focusRing =
	"outline-none data-focus-visible:outline-3 data-focus-visible:outline-solid data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-focus-visible:ring-2 data-focus-visible:ring-card forced-colors:data-focus-visible:outline-[Highlight] forced-colors:data-focus-visible:ring-0";

/** A raised surface: a card with a warm shadow, and a system-colour border in forced colours. */
export const raised =
	"border border-transparent bg-card text-ink forced-colors:border-[CanvasText]";

/** The scrim every modal sits on: 40% walnut, fading in and out. */
export const overlay =
	"fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4 transition-opacity duration-(--duration-slow) ease-out data-entering:opacity-0 data-exiting:opacity-0";

/**
 * The HUD's pieces (#907): a raised linen pill pinned to the screen's edge, with a round token or
 * a picture overlapping its left end, like a game piece standing on the board's rim. The Level
 * meter and the coin tally share them.
 */
export const hudPill =
	"flex h-11 min-w-0 items-center rounded-full border border-transparent bg-card text-ink shadow-raised forced-colors:border-[CanvasText]";

/** The round piece over the pill's left end: 3 rem, standing a little proud of the pill. */
export const hudPiece = "relative z-10 -my-1 grid size-12 shrink-0 place-items-center";

/** A folder tab: rounded on top, open at the bottom where it meets the sheet. */
export const folderTab =
	"relative flex items-center justify-center gap-2 rounded-t-lg border border-b-0 border-transparent font-display text-lg font-semibold select-none";

/**
 * The frame SheetDialog shares (#914): the bare modal, the tab row's bar, the linen close circle
 * and the sheet under the tabs, which is the card.
 */
export const sheetFrame = {
	modal:
		"w-full max-w-2xl transition-[scale] duration-(--duration-slow) ease-out motion-safe:data-entering:scale-95",
	dialog: "grid max-h-[calc(100dvh-2rem)] outline-none",
	// A fixed height, the selected tab's: while one tab shrinks and the other grows, the row and the
	// sheet under it stay put (#911).
	bar: "flex h-14 items-end justify-between gap-2 px-4",
	// Its own classes, not iconButton's quiet ones, whose transparent fill would fight bg-card (no class merger).
	close: `mb-1.5 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-transparent bg-card text-ink shadow-raised transition-[background-color,scale] duration-(--duration-fast) ease-out data-hovered:bg-inset motion-safe:data-pressed:scale-[0.97] forced-colors:border-[ButtonText] ${focusRing}`,
	sheet: `${raised} relative min-h-0 overflow-hidden rounded-xl shadow-float`,
};
