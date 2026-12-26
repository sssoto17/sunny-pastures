import { vi } from "vitest";

// Stand-in `localStorage` for the tests of the marks and the features that keep one (#1318): the
// node test project has none, and a jsdom test can't make its own refuse. Each test that stubs it
// calls `vi.unstubAllGlobals()` after.

/** A working storage over `items`, for a client that takes one (auth-js, #1229). */
export function buildStorage(items: Map<string, string>) {
	return {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => {
			items.set(key, value);
		},
		removeItem: (key: string) => {
			items.delete(key);
		},
	};
}

/** Stubs a working `localStorage` over a map, returned so a test reads what was stored. */
export function stubStorage(): Map<string, string> {
	const items = new Map<string, string>();
	vi.stubGlobal("localStorage", buildStorage(items));
	return items;
}

/** A storage whose every call throws `error`: by default the browser blocking storage. */
export function stubRefusingStorage(
	error: Error = new DOMException("The storage is blocked.", "SecurityError"),
): void {
	const refuse = () => {
		throw error;
	};
	vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse, removeItem: refuse });
}
