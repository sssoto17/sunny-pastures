// Whether the nudge to keep the farm has shown (#1249), kept in `localStorage` as the save note
// keeps its own (`hud/saveNote.tsx`). A browser that blocks storage reads nothing and keeps
// nothing, so there the nudge can show again on a later visit: one extra question, never a lost one.

const key = "sunny-pastures:keep-farm-nudge-shown";

/**
 * The first level-up reaches Level 2, so the second reaches Level 3: a level-up dialog that closes
 * at Level 3 or above has been at least the second. A dialog that names several Levels at once
 * counts by its top one.
 */
const secondLevelUp = 3;

/**
 * Whether a level-up dialog closing at `level` should ask an anonymous player to keep the farm:
 * once, after the second level-up, never for a linked player or one whose account isn't read yet.
 */
export function shouldNudge(level: number, kind: "anonymous" | "linked" | null): boolean {
	return kind === "anonymous" && level >= secondLevelUp && !hasNudged();
}

/** Marks the nudge shown, as it opens, so "Not now" or a reload never brings it back. */
export function markNudged(): void {
	try {
		localStorage.setItem(key, "1");
	} catch (error) {
		if (!(error instanceof DOMException)) throw error;
	}
}

function hasNudged(): boolean {
	try {
		return localStorage.getItem(key) !== null;
	} catch (error) {
		if (!(error instanceof DOMException)) throw error;

		return false;
	}
}
