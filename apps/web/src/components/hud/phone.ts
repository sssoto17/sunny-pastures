import { useMediaQuery } from "@/components/ui";

// The `phone` variant's media query (globals.css, LAYOUT; #1177), for the one HUD piece that
// changes its place in the tree, not only its look: the ⓘ (#1230). Keep the two in step.
const phoneQuery =
	"(pointer: coarse) and (max-width: 699px), (pointer: coarse) and (max-height: 499px)";

/**
 * Whether the screen has the phone layout, followed as it turns. Rejected: two ⓘ, one hidden by
 * CSS at each size, which would open the note twice.
 */
export function useIsPhone(): boolean {
	return useMediaQuery(phoneQuery);
}
