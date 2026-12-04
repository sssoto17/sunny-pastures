import { describe, expect, it } from "vitest";

import { bringIntoView, middleOf } from "../view";

// A 360 × 640 phone whose HUD covers the top 226 px (#612 audit, WCAG 2.4.11).
const visible = { left: 0, top: 226, right: 360, bottom: 640 };

describe("middleOf", () => {
	it("is the middle of the part the HUD leaves visible", () => {
		expect(middleOf(visible)).toEqual({ x: 180, y: 433 });
	});
});

describe("bringIntoView", () => {
	it("leaves the view alone when the point is already inside the visible part", () => {
		const view = { x: 0, y: 0, scale: 1 };

		expect(bringIntoView(view, { x: 180, y: 400 }, visible, 64)).toBe(view);
	});

	it("pans a point under the HUD to the middle of the visible part, keeping the scale", () => {
		const view = { x: 0, y: 0, scale: 2 };

		const next = bringIntoView(view, { x: 50, y: 50 }, visible, 64);

		expect(next.scale).toBe(2);
		expect(next.x + 50 * next.scale).toBe(180);
		expect(next.y + 50 * next.scale).toBe(433);
	});

	it("leaves the view alone while the map has no area", () => {
		const view = { x: 0, y: 0, scale: 1 };
		const empty = { left: 0, top: 0, right: 0, bottom: 0 };

		expect(bringIntoView(view, { x: 500, y: 500 }, empty, 64)).toBe(view);
	});

	it("pans a point within the margin of an edge", () => {
		const view = { x: 0, y: 0, scale: 1 };

		expect(bringIntoView(view, { x: 340, y: 400 }, visible, 64)).not.toBe(view);
	});
});
