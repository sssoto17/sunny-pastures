import { createMark, type StoredMark } from "@/client/mark";

// The flags the session keeps across a reload and the trip to Google (#1229): `signedOut` stops a
// reload from starting an anonymous farm after "Sign out of this browser", and `linking` says the
// next load is the return from a link this browser started. Marks in `localStorage` (#1318); a
// browser that blocks storage keeps nothing, so there a reload after a sign-out starts a new farm,
// and a return from a link shows no toast.

export type Mark = "signedOut" | "linking";

/** The session's marks, so a test passes a fake. */
export interface Marks {
	has(mark: Mark): boolean;
	set(mark: Mark): void;
	clear(mark: Mark): void;
}

const stored = {
	signedOut: createMark("signed-out"),
	linking: createMark("linking"),
} as const satisfies Record<Mark, StoredMark>;

export const browserMarks: Marks = {
	has: (mark) => stored[mark].read() !== null,
	set: (mark) => {
		stored[mark].set();
	},
	clear: (mark) => {
		stored[mark].clear();
	},
};
