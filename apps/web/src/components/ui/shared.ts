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

/** Float's soft layer only, with no edge line: a small card that reads lighter than a popover. */
export const softShadow = "shadow-[0_10px_24px_rgb(60_40_20/0.18)]";

/** The scrim every modal sits on: 40% walnut, fading in and out. */
export const overlay =
	"fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4 transition-opacity duration-(--duration-slow) ease-out data-entering:opacity-0 data-exiting:opacity-0";

/**
 * The HUD's pieces (#907): a raised linen pill pinned to the screen's edge, with a round token or
 * a picture overlapping its left end, like a game piece standing on the board's rim. The coin
 * tally uses them, at its own height (#1176); the Level meter that shared them gave way to the
 * player panel's `ProfileButton` (#1177).
 */
export const hudPill =
	"flex min-w-0 items-center rounded-full border border-transparent bg-card text-ink shadow-raised forced-colors:border-[CanvasText]";

/** The round piece over the pill's left end: 3 rem, standing a little proud of the pill. */
export const hudPiece = "relative z-10 -my-1 grid size-12 shrink-0 place-items-center";

/** A piece bumping to 112% and back once, as a count passes a number (#1054). */
export const bump = "animate-[piece-bump_var(--duration-base)_var(--ease-out)]";

/**
 * The map's tokens (#1054, #1275): a raised linen pill, 44 × 44 px at least, that grows back by
 * `max(1, 1 / --map-zoom)` (the map sets it on its content), so its tap area holds at every zoom
 * (WCAG 2.5.8). The goods token and the bell token share it, so they keep one look.
 */
export const tokenPill =
	"inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-transparent bg-card px-2 py-1 text-ink shadow-raised forced-colors:border-[ButtonText]";
export const tokenZoom = "max(1, calc(1 / var(--map-zoom, 1)))";
