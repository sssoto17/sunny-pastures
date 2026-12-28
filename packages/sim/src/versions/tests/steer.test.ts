// The steered farm (steer.ts) and the steered recordings it makes for versions 2 to 10 (#948, #1191,
// #1439, #1502, #1514, #1526, #1527): they reach those versions' crops, recipes, pens and pen upgrades, and the
// quick first wheat and feed, so the rules-version check replays them.
// The policy buys no storage upgrade and no add-on, so no recording reaches those yet.
import { describe, expect, it } from "vitest";

import {
	v2Content,
	v3Content,
	v4Content,
	v5Content,
	v6Content,
	v7Content,
	v8Content,
	v9Content,
	v10Content,
} from "../../content/index.js";
import { createSim, levelOf, stateHash } from "../../index.js";
import type { Action, Content, FarmState } from "../../index.js";
import { registry } from "../index.js";
import { listReplayFaults } from "./check.js";
import { recordSteered } from "./record.js";
import { recordings } from "./recordings.js";
import { steerFarm } from "./steer.js";

/** An accepted action and the farm it was applied to. */
interface Step {
	readonly action: Action;
	readonly before: FarmState;
}

/** The actions #948 asks version 2's recording to reach, each as a test on one accepted action. */
const features: readonly (readonly [string, (a: Action, before: FarmState) => boolean])[] = [
	["plant corn", (a) => a.type === "plant" && a.crop === "corn"],
	[
		"harvest corn",
		(a, before) => {
			const plot = a.type === "harvest" ? before.plots[a.plot] : undefined;
			return plot !== undefined && plot.status !== "empty" && plot.crop === "corn";
		},
	],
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

/** How many of `steps` buy `type` on the chicken pen, which has two steps of each upgrade. */
const countBought = (steps: readonly Step[], type: "upgradeTrough" | "addAnimal"): number =>
	steps.filter(({ action: a }) => a.type === type && a.pen === 0).length;

describe("steerFarm", () => {
	const { transitions } = steerFarm(createSim(v2Content), v2Content, "steered");

	it.each(features)("reaches version 2's features: %s", (_name, isFeature) => {
		expect(transitions.some(({ action, before }) => isFeature(action, before))).toBe(true);
	});

	it("buys both of the chicken pen's trough and animal steps", () => {
		expect(countBought(transitions, "upgradeTrough")).toBe(2);
		expect(countBought(transitions, "addAnimal")).toBe(2);
	});

	it("plays the same farm every time for the same content and farm id", () => {
		const run = steerFarm(createSim(v2Content), v2Content, "steered");

		expect(run.transitions.map(({ action }) => action)).toEqual(
			transitions.map(({ action }) => action),
		);
		expect(stateHash(steerFarm(createSim(v2Content), v2Content, "steered").final)).toBe(
			stateHash(run.final),
		);
	});

	it("throws at once, naming what it can't reach, for a content whose Levels don't unlock it", () => {
		// Cheese at a dairy tier no Level unlocks: the farm never collects it.
		const [feedMill, bakery, dairy] = v2Content.facilities;
		const cheese = { ...dairy.recipes.cheese, tier: 4 };
		const unfinishable: Content = {
			...v2Content,
			facilities: [feedMill, bakery, { ...dairy, recipes: { ...dairy.recipes, cheese } }],
		};

		expect(() => steerFarm(createSim(unfinishable), unfinishable, "steered")).toThrow(
			"The steered farm can't reach collect cheese, which no Level unlocks.",
		);
	});
});

describe("recordSteered", () => {
	it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])(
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

/** The features version 3 added that its steered farm reaches (#861), on top of version 2's. */
const v3Features: typeof features = [
	...features,
	["plant strawberries", (a) => a.type === "plant" && a.crop === "strawberries"],
	[
		"harvest strawberries",
		(a, before) => {
			const plot = a.type === "harvest" ? before.plots[a.plot] : undefined;
			return plot !== undefined && plot.status !== "empty" && plot.crop === "strawberries";
		},
	],
	["buy bakery tier 3", (a) => a.type === "buyTier" && a.facility === 1 && a.tier === 3],
	["start strawberry cake", (a) => a.type === "startJob" && a.recipe === "strawberryCake"],
	[
		"collect strawberry cake",
		(a, before) =>
			a.type === "collect" && before.facilities[a.facility]?.jobs[0]?.recipe === "strawberryCake",
	],
];

/** Version 5's wheat time (#1439), on both sides of Level 2, where it ends. */
const v5Features: typeof features = [
	...v3Features,
	["plant wheat at Level 1", (a, before) => isWheat(a) && levelOf(before.xp, v5Content) === 1],
	["plant wheat past Level 1", (a, before) => isWheat(a) && levelOf(before.xp, v5Content) > 1],
];

/** Version 6's first job (#1439): the feed mill's first chicken feed, and a later one. */
const v6Features: typeof features = [
	...v5Features,
	["start the mill's first chicken feed", (a, before) => isFeedJob(a, before, true)],
	["start a later chicken feed", (a, before) => isFeedJob(a, before, false)],
];

/** Version 7's cow pen steps (#1502): both trough steps, the second on a trough of 2, and a third cow. */
const v7Features: typeof features = [
	...v6Features,
	["buy the cow pen's first trough step", (a, before) => isCowTrough(a, before, undefined)],
	["buy the cow pen's second trough step", (a, before) => isCowTrough(a, before, 2)],
	["add a third cow", (a) => a.type === "addAnimal" && a.pen === 1],
];

/** Version 8's wheat (#1514): one planted at Level 1 beside wheat that grows, which takes its time. */
const v8Features: typeof features = [
	...v7Features,
	["plant wheat beside growing wheat at Level 1", (a, before) => isJoiningWheat(a, before)],
];

/** Version 10's troughs (#1527): the cow pen's second step is bought on one of 3, not 2. */
const v10Features = v8Features.map((feature): (typeof features)[number] =>
	feature[0] === "buy the cow pen's second trough step"
		? [feature[0], (a, before) => isCowTrough(a, before, 3)]
		: feature,
);

const steeredRecordings = recordings.filter(({ logs }) =>
	logs.some((log) => log.farmId.endsWith("-steered")),
);

it("has one steered recording for each version from 2 to 13 (#948, #1191, #1439, #1502, #1514, #1526, #1527, #1533, #1553, #1566)", () => {
	expect(steeredRecordings.map(({ rulesVersion }) => rulesVersion)).toEqual([
		2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
	]);
});

describe.each([
	{ version: 2, content: v2Content, reached: features },
	{ version: 3, content: v3Content, reached: v3Features },
	{ version: 4, content: v4Content, reached: v3Features },
	{ version: 5, content: v5Content, reached: v5Features },
	{ version: 6, content: v6Content, reached: v6Features },
	{ version: 7, content: v7Content, reached: v7Features },
	{ version: 8, content: v8Content, reached: v8Features },
	{ version: 9, content: v9Content, reached: v8Features },
	{ version: 10, content: v10Content, reached: v10Features },
])("version $version's steered recording", ({ version, content, reached }) => {
	// Its rows applied under its version's content, so a test can read the farm each one met.
	const sim = createSim(content);
	const recorded = steeredRecordings.filter(({ rulesVersion }) => rulesVersion === version);
	const steps = recorded.flatMap(({ logs }) =>
		logs.flatMap(({ farmId, rows }) => {
			let farm = sim.newFarm(farmId);
			return rows.map(({ action, at }): Step => {
				const before = farm;
				const result = sim.apply(before, action, at);
				if (result.ok) farm = result.state;
				return { action, before };
			});
		}),
	);

	it.each(reached)("reaches %s", (_name, isFeature) => {
		expect(steps.some(({ action, before }) => isFeature(action, before))).toBe(true);
	});

	it("reaches both of the chicken pen's trough and animal steps", () => {
		expect(countBought(steps, "upgradeTrough")).toBe(2);
		expect(countBought(steps, "addAnimal")).toBe(2);
	});
});

/** Whether `action` buys a cow pen trough step on a trough that stores `capacity` (none at first). */
function isCowTrough(action: Action, before: FarmState, capacity: number | undefined): boolean {
	return (
		action.type === "upgradeTrough" &&
		action.pen === 1 &&
		before.pens[1]?.troughCapacity === capacity
	);
}

function isWheat(action: Action): boolean {
	return action.type === "plant" && action.crop === "wheat";
}

function isJoiningWheat(action: Action, before: FarmState): boolean {
	const isGrowing = before.plots.some(({ status }) => status === "growing");
	return isWheat(action) && isGrowing && levelOf(before.xp, v8Content) === 1;
}

/** Whether `action` starts a chicken feed job, as its facility's first job or as a later one. */
function isFeedJob(action: Action, before: FarmState, isFirst: boolean): boolean {
	if (action.type !== "startJob" || action.recipe !== "chickenFeed") return false;

	return (before.facilities[action.facility]?.lastRecipe === null) === isFirst;
}
