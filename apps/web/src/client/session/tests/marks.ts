import type { Mark, Marks } from "../index";

/** The session's marks in memory, with the set they hold, for a test to read. */
export function fakeMarks(...marks: Mark[]): Marks & { readonly held: Set<Mark> } {
	const held = new Set<Mark>(marks);
	return {
		held,
		has: (mark) => held.has(mark),
		set: (mark) => {
			held.add(mark);
		},
		clear: (mark) => {
			held.delete(mark);
		},
	};
}
