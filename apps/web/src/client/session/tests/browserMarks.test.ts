import { afterEach, describe, expect, it, vi } from "vitest";

import { browserMarks } from "../marks";

// The marks in `localStorage` (#1229), over a stand-in storage: the node test project has none.

function stubStorage() {
	const items = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => items.set(key, value),
		removeItem: (key: string) => items.delete(key),
	});
	return items;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("the browser's marks", () => {
	it("keeps a mark across reads until it is cleared", () => {
		const items = stubStorage();
		expect(browserMarks.has("signedOut")).toBe(false);

		browserMarks.set("signedOut");
		expect(items.get("sunny-pastures:signed-out")).toBe("1");
		expect(browserMarks.has("signedOut")).toBe(true);

		browserMarks.clear("signedOut");
		expect(browserMarks.has("signedOut")).toBe(false);
	});

	it("holds nothing and throws nothing when the browser blocks storage", () => {
		const blocked = () => {
			throw new DOMException("The storage is blocked.", "SecurityError");
		};
		vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });

		expect(() => {
			browserMarks.set("signedOut");
			browserMarks.clear("signedOut");
		}).not.toThrow();
		expect(browserMarks.has("signedOut")).toBe(false);
	});

	it("rethrows an error that isn't the browser blocking storage", () => {
		vi.stubGlobal("localStorage", {
			getItem: () => {
				throw new TypeError("A bug, not blocked storage.");
			},
		});

		expect(() => browserMarks.has("signedOut")).toThrow(TypeError);
	});
});
