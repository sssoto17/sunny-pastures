// The flags the session keeps across a reload (#1229): `signedOut` stops a reload from starting an
// anonymous farm after "Sign out of this browser". Kept in `localStorage`, as the save note keeps
// its flag; a browser that blocks storage keeps nothing, so there a reload after a sign-out starts
// a new farm.

export type Mark = "signedOut";

/** The session's marks, so a test passes a fake. */
export interface Marks {
	has(mark: Mark): boolean;
	set(mark: Mark): void;
	clear(mark: Mark): void;
}

const keys = {
	signedOut: "sunny-pastures:signed-out",
} as const satisfies Record<Mark, string>;

export const browserMarks: Marks = {
	has: (mark) => readStorage(() => localStorage.getItem(keys[mark]) !== null, false),
	set: (mark) => {
		readStorage(() => {
			localStorage.setItem(keys[mark], "1");
		}, undefined);
	},
	clear: (mark) => {
		readStorage(() => {
			localStorage.removeItem(keys[mark]);
		}, undefined);
	},
};

function readStorage<T>(use: () => T, fallback: T): T {
	try {
		return use();
	} catch (error) {
		if (!(error instanceof DOMException)) throw error;

		return fallback;
	}
}
