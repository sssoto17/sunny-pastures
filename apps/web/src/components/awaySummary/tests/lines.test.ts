import { describe, expect, it } from "vitest";

import type { TimelineEntry } from "@sunny-pastures/sim";

import { describeEntry, formatTime, listProduced } from "../lines";

// 03:12 on 1 Jan 2027 on the machine's clock: the player reads times in their own time zone.
const at = new Date(2027, 0, 1, 3, 12).getTime();

describe("describeEntry", () => {
	it.each<[TimelineEntry, string]>([
		[{ at, kind: "ripen", plot: 2, crop: "wheat" }, "The wheat on Plot 3 ripened."],
		[
			{ at, kind: "finishJob", facility: 1, good: "cookies", amount: 3 },
			"The bakery finished 3 cookies.",
		],
		[
			{ at, kind: "moveGoods", facility: 0, good: "chickenFeed", amount: 2 },
			"The Collector moved 2 chicken feed from the feed mill to storage.",
		],
		[{ at, kind: "produce", pen: 0, good: "egg", amount: 1 }, "The chicken pen made 1 egg."],
		[
			{ at, kind: "refillSlot", slot: 0, order: { goods: [], coins: 3, xp: 1 } },
			"A new order came in.",
		],
		[
			{ at, kind: "restartRecipe", facility: 0, recipe: "chickenFeed" },
			"The Loop started chicken feed again in the feed mill.",
		],
		[
			{ at, kind: "finishJob", facility: 2, good: "jam", amount: 1 },
			"The facility 3 finished 1 jam.",
		],
	])("tells %o as a sentence", (entry, line) => {
		expect(describeEntry(entry)).toBe(line);
	});
});

describe("formatTime", () => {
	it("shows a server time as hours and minutes on the 24-hour clock", () => {
		expect(formatTime(at)).toBe("03:12");
		expect(formatTime(at + 12 * 3_600_000)).toBe("15:12");
	});
});

describe("listProduced", () => {
	it("lists each good made with its count", () => {
		expect(listProduced({ chickenFeed: 4, egg: 1, bread: 2 })).toBe(
			"4 chicken feed, 1 egg and 2 bread",
		);
	});
});
