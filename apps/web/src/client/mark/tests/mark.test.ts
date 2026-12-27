import { afterEach, describe, expect, it, vi } from "vitest";

import { createMark } from "../index";
import { stubRefusingStorage, stubStorage } from "./storage";

// A named mark in `localStorage` (#1318), over a stand-in storage: the node test project has none.

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("a mark", () => {
	it("keeps its value under the game's prefix until it is cleared", () => {
		const items = stubStorage();
		const mark = createMark("save-note-shown");
		expect(mark.read()).toBeNull();

		mark.set();
		expect(items.get("sunny-pastures:save-note-shown")).toBe("1");
		expect(mark.read()).toBe("1");

		mark.set("4");
		expect(items.get("sunny-pastures:save-note-shown")).toBe("4");

		mark.clear();
		expect(mark.read()).toBeNull();
		expect(items.has("sunny-pastures:save-note-shown")).toBe(false);
	});

	it.each([
		["blocks", new DOMException("The storage is blocked.", "SecurityError")],
		["is full", new DOMException("The storage is full.", "QuotaExceededError")],
	])("reads as not set and throws nothing when the browser %s", (_, error) => {
		stubRefusingStorage(error);
		const mark = createMark("level-shown");

		expect(() => {
			mark.set("2");
			mark.clear();
		}).not.toThrow();
		expect(mark.read()).toBeNull();
	});

	it("rethrows an error that isn't the browser's storage refusing", () => {
		stubRefusingStorage(new TypeError("A bug, not blocked storage."));
		const mark = createMark("linking");

		expect(() => mark.read()).toThrow(TypeError);
		expect(() => {
			mark.set();
		}).toThrow(TypeError);
	});
});
