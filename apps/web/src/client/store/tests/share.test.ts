import { describe, expect, it } from "vitest";

import { shareEqual } from "../share";

describe("shareEqual", () => {
	it("gives back the previous value when the next one is deep-equal", () => {
		const previous = { plots: [{ status: "empty" }], silo: { wheat: 2 } };
		const next = { plots: [{ status: "empty" }], silo: { wheat: 2 } };
		expect(shareEqual(previous, next)).toBe(previous);
	});

	it("keeps each unchanged part and takes each changed one", () => {
		const previous = { time: 1, plots: [{ status: "empty" }, { status: "empty" }], silo: {} };
		const next = { time: 2, plots: [{ status: "empty" }, { status: "ready" }], silo: {} };
		const shared = shareEqual(previous, next);
		expect(shared).toEqual(next);
		expect(shared.silo).toBe(previous.silo);
		expect(shared.plots[0]).toBe(previous.plots[0]);
		expect(shared.plots[1]).toBe(next.plots[1]);
	});

	it("takes the next value when keys or kinds differ", () => {
		expect(shareEqual({ a: 1 }, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
		expect(shareEqual({ a: 1, b: 2 }, { a: 1 })).toEqual({ a: 1 });
		expect(shareEqual({ a: 1 }, { b: 1 })).toEqual({ b: 1 });
		expect(shareEqual([1], { 0: 1 })).toEqual({ 0: 1 });
		expect(shareEqual(null, { a: 1 })).toEqual({ a: 1 });
		expect(shareEqual([1, 2], [1])).toEqual([1]);
	});

	it("keeps an array's type", () => {
		const shared = shareEqual([{ a: 1 }], [{ a: 1 }, { a: 2 }]);
		expect(Array.isArray(shared)).toBe(true);
		expect(shared).toEqual([{ a: 1 }, { a: 2 }]);
	});
});
