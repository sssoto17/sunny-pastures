// A named mark this browser keeps in `localStorage` (#1318): the save note, the level-up dialog,
// the nudge and the session each keep one, so a hint, a dialog or a nudge shows once. A browser may
// refuse storage (a private window, blocked site data, a full quota) with a `DOMException`; then a
// mark reads as not set and keeps nothing, so a feature shows its hint again rather than lose it.
// Any other error is a bug and is rethrown.

/** A mark under `sunny-pastures:<name>`, its value a string. */
export interface StoredMark {
	/** The stored value; null when none is stored or the browser refuses storage. */
	read(): string | null;
	/** Stores `value`, `"1"` by default; a browser that refuses storage keeps nothing. */
	set(value?: string): void;
	clear(): void;
}

export function createMark(name: string): StoredMark {
	const key = `sunny-pastures:${name}`;
	return {
		read: () => guardStorage(() => localStorage.getItem(key), null),
		set: (value = "1") => {
			guardStorage(() => {
				localStorage.setItem(key, value);
			}, undefined);
		},
		clear: () => {
			guardStorage(() => {
				localStorage.removeItem(key);
			}, undefined);
		},
	};
}

function guardStorage<T>(run: () => T, fallback: T): T {
	try {
		return run();
	} catch (error) {
		if (!(error instanceof DOMException)) throw error;

		return fallback;
	}
}
