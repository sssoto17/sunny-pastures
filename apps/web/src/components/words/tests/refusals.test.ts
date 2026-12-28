import { describe, expect, it } from "vitest";

import { currentContent, type Content, type Refusal } from "@sunny-pastures/sim";

import { phraseRefusal, phraseUpgradeTag, shortenRefusal } from "../index";

// One short line at 390 px (#1052): a dialog there leaves 390 - 2 * 16 (overlay) - 2 * 24 (padding)
// = 310 px of text, and Nunito at `text-sm` (14 px) averages under 7 px a character.
const lineLength = 44;

const content: Content = currentContent;

const goods = [
	...new Set([
		...Object.keys(content.crops),
		...content.facilities.flatMap((facility) =>
			Object.values(facility.recipes).flatMap((recipe) => [
				recipe.output.good,
				...recipe.inputs.map((input) => input.good),
			]),
		),
		...content.pens.flatMap((pen) => [pen.feed, pen.product]),
	]),
];

/** Every id content gives a player-facing thing, as the sim may put it in a refusal. */
const contentIds = [
	...goods,
	...content.facilities.flatMap((facility) => [facility.id, ...Object.keys(facility.recipes)]),
	...content.pens.map((pen) => pen.id),
];
/** An id that isn't also a word ("wheat", "egg") reads as code: "chickenPen", "feedMill". */
const codeIds = contentIds.filter((id) => id !== id.toLowerCase());

// More than any store holds, so a count is never longer than this one.
const most = 999;
const levels = content.levels.map((_level, i) => i + 1);

/** Every refusal the sim can give, by kind, over every good, store and Level in content. */
const refusals = {
	locked: [null, ...levels].map((level) => ({ kind: "locked", level })),
	coins: [1, most].map((short) => ({ kind: "coins", short })),
	goods: goods.flatMap((good) => [1, most].map((short) => ({ kind: "goods", good, short }))),
	room: (["silo", "barn"] as const).flatMap((store) =>
		[1, most].map((short) => ({ kind: "room", store, short })),
	),
	full: (["trough", "queue"] as const).map((what) => ({ kind: "full", what })),
	order: (["plot", "tier"] as const).map((what) => ({ kind: "order", what, next: 99 })),
	tier: [{ kind: "tier", tier: 99 }],
	bought: [{ kind: "bought" }],
	notBought: [{ kind: "notBought" }],
	off: [{ kind: "off" }],
	maxed: [{ kind: "maxed" }],
	nothingToCollect: [{ kind: "nothingToCollect" }],
	notEmpty: [{ kind: "notEmpty" }],
	notReady: [{ kind: "notReady" }],
	noOrder: [{ kind: "noOrder" }],
	unknown: [{ kind: "unknown" }],
} as const satisfies { [Kind in Refusal["kind"]]: readonly (Refusal & { kind: Kind })[] };

const lines = Object.values(refusals)
	.flat()
	.map((refusal: Refusal) => phraseRefusal(refusal));

describe("phraseRefusal", () => {
	it("names no content id in any refusal the sim can give", () => {
		expect(codeIds).toContain("chickenPen");
		for (const line of lines) {
			for (const id of codeIds) expect(line).not.toMatch(new RegExp(`\\b${id}\\b`));
		}
	});

	it("fits every refusal in one short line, a sentence ending in a full stop", () => {
		for (const line of lines) {
			expect(line.length).toBeLessThanOrEqual(lineLength);
			expect(line).toMatch(/^[A-Z].*\.$/);
		}
	});

	it("says what good is short, how many, and where to get it", () => {
		expect(phraseRefusal({ kind: "goods", good: "chickenFeed", short: 1 })).toBe(
			"Needs 1 chicken feed from the feed mill.",
		);
		expect(phraseRefusal({ kind: "goods", good: "egg", short: 3 })).toBe(
			"Needs 3 eggs from the chicken pen.",
		);
		expect(phraseRefusal({ kind: "goods", good: "wheat", short: 2 })).toBe(
			"Needs 2 wheat from a plot.",
		);
		expect(phraseRefusal({ kind: "goods", good: "jam", short: 1 })).toBe("Needs 1 jam.");
	});

	it("says how many coins or how much room is short, and which Level unlocks it", () => {
		expect(phraseRefusal({ kind: "coins", short: 1 })).toBe("Needs 1 more coin.");
		expect(phraseRefusal({ kind: "coins", short: 1_200 })).toBe("Needs 1,200 more coins.");
		expect(phraseRefusal({ kind: "room", store: "barn", short: 4 })).toBe(
			"Needs room for 4 more in the barn.",
		);
		expect(phraseRefusal({ kind: "locked", level: 3 })).toBe("Unlocks at Level 3.");
		expect(phraseRefusal({ kind: "order", what: "tier", next: 2 })).toBe("Buy tier 2 first.");
	});
});

describe("shortenRefusal", () => {
	it("says a full queue or a short good in a plate's few words, and anything else as can't start", () => {
		expect(shortenRefusal({ kind: "full", what: "queue" })).toBe("Full!");
		expect(shortenRefusal({ kind: "goods", good: "egg", short: 1 })).toBe("No eggs!");
		expect(shortenRefusal({ kind: "coins", short: 1 })).toBe("Can't start!");
	});
});

describe("phraseUpgradeTag (#1056)", () => {
	it("names the Level a locked upgrade waits for, or that it's at the most; else its price shows", () => {
		expect(phraseUpgradeTag(null, "trough")).toBeNull();
		expect(phraseUpgradeTag({ kind: "coins", short: 5 }, "trough")).toBeNull();
		expect(phraseUpgradeTag({ kind: "locked", level: 3 }, "trough")).toBe("Level 3");
		expect(phraseUpgradeTag({ kind: "maxed" }, "trough")).toBe("Largest");
		expect(phraseUpgradeTag({ kind: "maxed" }, "animals")).toBe("Full pen");
	});
});
