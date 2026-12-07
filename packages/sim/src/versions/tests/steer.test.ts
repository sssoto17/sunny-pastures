// The steered farm (steer.ts) and the steered recording it makes for version 2 (#948): it reaches
// version 2's features, so the rules-version check replays them.
import { describe, expect, it } from "vitest";

import { v2Content } from "../../content/index.js";
import { createSim, stateHash } from "../../index.js";
import type { Action, Content } from "../../index.js";
import { registry } from "../index.js";
import { listReplayFaults } from "./check.js";
import { recordSteered } from "./record.js";
import { recordings } from "./recordings.js";
import { steerFarm } from "./steer.js";

/** The actions #948 asks version 2's recording to reach, each as a test on one logged action. */
const features: readonly (readonly [string, (action: Action) => boolean])[] = [
	["plant corn", (a) => a.type === "plant" && a.crop === "corn"],
	["harvest", (a) => a.type === "harvest"],
	["buy the cow pen", (a) => a.type === "buyPen" && a.pen === 1],
	["feed the cows", (a) => a.type === "feed" && a.pen === 1],
	["collect the cows' milk", (a) => a.type === "collectProducts" && a.pen === 1],
	["buy the dairy", (a) => a.type === "buyFacility" && a.facility === 2],
	["start cream", (a) => a.type === "startJob" && a.recipe === "cream"],
	["start butter", (a) => a.type === "startJob" && a.recipe === "butter"],
	["start cheese", (a) => a.type === "startJob" && a.recipe === "cheese"],
	["start cow feed", (a) => a.type === "startJob" && a.recipe === "cowFeed"],
	["buy dairy tier 2", (a) => a.type === "buyTier" && a.facility === 2 && a.tier === 2],
	["buy dairy tier 3", (a) => a.type === "buyTier" && a.facility === 2 && a.tier === 3],
	["collect", (a) => a.type === "collect"],
];

/** How many of `actions` are of each pen upgrade on the chicken pen, which has two steps of each. */
const countUpgrades = (actions: readonly Action[], type: "upgradeTrough" | "addAnimal"): number =>
	actions.filter((a) => a.type === type && a.pen === 0).length;

const steer = (content: Content, farmId: string): Action[] =>
	steerFarm(createSim(content), content, farmId).transitions.map(({ action }) => action);

describe("steerFarm", () => {
	const actions = steer(v2Content, "steered");

	it.each(features)("reaches version 2's features: %s", (_name, isFeature) => {
		expect(actions.some(isFeature)).toBe(true);
	});

	it("buys both of the chicken pen's trough and animal steps", () => {
		expect(countUpgrades(actions, "upgradeTrough")).toBe(2);
		expect(countUpgrades(actions, "addAnimal")).toBe(2);
	});

	it("plays the same farm every time for the same content and farm id", () => {
		const run = steerFarm(createSim(v2Content), v2Content, "steered");

		expect(run.transitions.map(({ action }) => action)).toEqual(actions);
		expect(stateHash(steerFarm(createSim(v2Content), v2Content, "steered").final)).toBe(
			stateHash(run.final),
		);
	});

	it("throws, naming what it didn't reach, for a content it can't finish", () => {
		// Cheese at a dairy tier no Level unlocks: the farm never collects it.
		const [feedMill, bakery, dairy] = v2Content.facilities;
		const cheese = { ...dairy.recipes.cheese, tier: 4 };
		const unfinishable: Content = {
			...v2Content,
			facilities: [feedMill, bakery, { ...dairy, recipes: { ...dairy.recipes, cheese } }],
		};

		expect(() => steerFarm(createSim(unfinishable), unfinishable, "steered")).toThrow(
			"The steered farm didn't reach collect cheese.",
		);
	});
});

describe("recordSteered", () => {
	it.each([1, 2])(
		"records one steered log of version %i that replays to its hashes",
		(rulesVersion) => {
			const recording = recordSteered(registry, rulesVersion);

			expect(recording.logs.map(({ farmId }) => farmId)).toEqual([
				`recorded-v${String(rulesVersion)}-steered`,
			]);
			expect(listReplayFaults(registry, recording)).toEqual([]);
		},
	);
});

describe("version 2's steered recording", () => {
	const steered = recordings.filter(({ logs }) =>
		logs.some((log) => log.farmId.endsWith("-steered")),
	);
	const actions = steered.flatMap(({ logs }) =>
		logs.flatMap(({ rows }) => rows.map((r) => r.action)),
	);

	it("is recorded under version 2", () => {
		expect(steered.map(({ rulesVersion }) => rulesVersion)).toEqual([2]);
	});

	it.each(features)("reaches %s", (_name, isFeature) => {
		expect(actions.some(isFeature)).toBe(true);
	});

	it("reaches both of the chicken pen's trough and animal steps", () => {
		expect(countUpgrades(actions, "upgradeTrough")).toBe(2);
		expect(countUpgrades(actions, "addAnimal")).toBe(2);
	});
});
