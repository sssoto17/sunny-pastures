import { describe, expect, it } from "vitest";

import { findShortfall } from "../goods";

describe("findShortfall", () => {
	it("names every short good, joined as a sentence", () => {
		const needs = [
			{ good: "wheat", amount: 2, have: 0 },
			{ good: "egg", amount: 3, have: 0 },
			{ good: "chickenFeed", amount: 2, have: 1 },
			{ good: "bread", amount: 1, have: 1 },
		];

		expect(findShortfall(needs)).toBe(
			"You need 2 more wheat, 3 more eggs and 1 more chicken feed to deliver this order.",
		);
	});

	it("is null when the farm holds every good", () => {
		expect(findShortfall([{ good: "wheat", amount: 2, have: 5 }])).toBeNull();
	});
});
