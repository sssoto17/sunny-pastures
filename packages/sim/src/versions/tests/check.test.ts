// Each assertion of the rules-version check finds the fault it is for (#154), so a green check
// means something: an edited released version, a log that no longer replays, a version upgrade
// that throws, breaks a bound or loses a fact, and an impure one that breaks the base snapshot or
// the replay from the first action.
import fc from "fast-check";
import { describe, expect, inject, it, vi } from "vitest";

import { v2Content, v3Content } from "../../content/index.js";
import { createSim, sliceContent, stateHash } from "../../index.js";
import type { FarmState } from "../../index.js";
import { listInvariantFaults } from "../../invariants/index.js";
import { timedActions } from "../../state/tests/farms.js";
import { requireProvided } from "../../state/tests/provided.js";
import { createVersions, listVersions, registry } from "../index.js";
import type { LaterVersion, Registry } from "../index.js";
import {
	listBoundaryFaults,
	listFirstActionFaults,
	listFrozenFaults,
	listMergedFaults,
	listReplayFaults,
	listUpgradeFaults,
} from "./check.js";
import { recordLogs } from "./record.js";
import { tunedContent, twoVersions } from "./twoVersions.js";

const params = requireProvided("fastCheck", inject("fastCheck"));
// #208: this file records logs with the property settings, so it takes their timeout too.
vi.setConfig({ testTimeout: inject("propertyTimeout") });
const recording = recordLogs(twoVersions, 1, params);
const [log] = recording.logs;
const [tuned] = twoVersions.later;
const newFarm = createVersions(twoVersions).getSim(1).newFarm("farm-1");

/** `twoVersions` with version 2's entry changed. */
const withTuned = (change: Partial<LaterVersion>): Registry => ({
	...twoVersions,
	later: tuned === undefined ? [] : [{ ...tuned, ...change }],
});

describe("listFrozenFaults", () => {
	it("finds a released version whose content changed after its hash was recorded", () => {
		const edited = {
			...twoVersions,
			first: { content: tunedContent, contentHash: stateHash(sliceContent) },
		};

		expect(listFrozenFaults(edited)).toEqual([
			"version 1's content no longer hashes to its recorded hash",
		]);
	});

	it("finds any change to the game's version 1 content, released for playtest 1 (#856)", () => {
		const silo = { capacity: sliceContent.silo.capacity + 1 };
		const edited = {
			...registry,
			first: { ...registry.first, content: { ...sliceContent, silo } },
		};

		expect(listFrozenFaults(registry)).toEqual([]);
		expect(listFrozenFaults(edited)).toEqual([
			"version 1's content no longer hashes to its recorded hash",
		]);
	});

	it("finds any change to the game's version 2 content, released before its first staging farm (#926)", () => {
		const [v2] = registry.later;
		if (v2 === undefined) throw new Error("The registry has no version 2.");
		const silo = { capacity: v2.content.silo.capacity + 1 };
		const edited = { ...registry, later: [{ ...v2, content: { ...v2.content, silo } }] };

		expect(listFrozenFaults(registry)).toEqual([]);
		expect(listFrozenFaults(edited)).toEqual([
			"version 2's content no longer hashes to its recorded hash",
		]);
	});

	it.each([3, 4, 5, 6, 7, 8])(
		"finds any change to the game's version %i content, released (#1191, #1439, #1502, #1514)",
		(version) => {
			const later = registry.later.map((entry, i) => {
				const silo = { ...entry.content.silo, capacity: entry.content.silo.capacity + 1 };
				return i + 2 === version ? { ...entry, content: { ...entry.content, silo } } : entry;
			});

			expect(listFrozenFaults({ ...registry, later })).toEqual([
				`version ${String(version)}'s content no longer hashes to its recorded hash`,
			]);
		},
	);

	it("finds a version released after an unreleased one", () => {
		const skipped = withTuned({ contentHash: stateHash(tunedContent) });

		expect(
			listFrozenFaults({ ...skipped, first: { content: sliceContent, contentHash: null } }),
		).toEqual(["version 2 is released after an unreleased version"]);
	});
});

describe("listMergedFaults", () => {
	const hashes = listVersions(registry).map(({ content }) => stateHash(content));

	it("finds #1127's change to version 3, made after version 3 was on main", () => {
		// #1127 gave the silo and the barn their upgrade steps in version 3's content, in place.
		const before = {
			...v3Content,
			silo: v2Content.silo,
			barn: v2Content.barn,
			levels: v3Content.levels.map((level) => ({ ...level, storageUpgrades: [] })),
		};
		const merged = [...hashes.slice(0, 2), stateHash(before)];

		expect(listMergedFaults(registry, merged)).toEqual([
			"version 3 is on main, so its content is frozen, but its content here is different: add a new version instead",
		]);
	});

	it("finds an edit that records the edited content's hash too, or a version with no hash", () => {
		const fault = [
			"version 2 is on main, so its content is frozen, but its content here is different: add a new version instead",
		];
		const merged = [sliceContent, tunedContent].map((content) => stateHash(content));
		const content = { ...tunedContent, silo: { capacity: tunedContent.silo.capacity + 1 } };

		expect(
			listMergedFaults(withTuned({ content, contentHash: stateHash(content) }), merged),
		).toEqual(fault);
		expect(listMergedFaults(withTuned({ content, contentHash: null }), merged)).toEqual(fault);
	});

	it("accepts a new version, and the versions main has unchanged", () => {
		expect(listMergedFaults(registry, hashes.slice(0, -1))).toEqual([]);
		expect(listMergedFaults(registry, hashes)).toEqual([]);
	});

	it("finds a version main has that was removed", () => {
		expect(listMergedFaults(twoVersions, [...hashes.slice(0, 1), "", ""]).at(-1)).toBe(
			"version 3 is on main, but not in the registry",
		);
	});
});

describe("listReplayFaults", () => {
	it("records logs with actions in them", () => {
		expect(recording.logs.length).toBeGreaterThan(0);
		expect(log?.rows.length).toBeGreaterThan(0);
	});

	it("finds a row whose recorded hash today's code no longer reaches", () => {
		const [first, ...rest] = log?.rows ?? [];
		if (log === undefined || first === undefined) throw new Error("The recording has no row.");

		const moved = { ...log, rows: [{ ...first, hash: "0".repeat(64) }, ...rest] };

		expect(listReplayFaults(twoVersions, { ...recording, logs: [moved] })).toEqual([
			`${log.farmId}: seq 1 replays to another farm`,
		]);
	});

	it("finds a final farm whose recorded hash today's code no longer reaches", () => {
		if (log === undefined) throw new Error("The recording has no log.");

		const moved = { ...log, hash: "0".repeat(64) };

		expect(listReplayFaults(twoVersions, { ...recording, logs: [moved] })).toEqual([
			`${log.farmId}: the farm after its last row replays to another farm`,
		]);
	});

	it("finds logs that replay differently, or not at all, when version 1's content is tuned in place", () => {
		const edited = { ...twoVersions, first: { content: tunedContent, contentHash: null } };

		expect(listReplayFaults(edited, recording).length).toBeGreaterThan(0);
	});
});

describe("listUpgradeFaults", () => {
	it("finds a version upgrade that throws", () => {
		const throwing = withTuned({
			upgrade: () => {
				throw new Error("No room for the new mill.");
			},
		});

		expect(listUpgradeFaults(throwing, 1, newFarm)).toEqual([
			"1 → 2 throws: No room for the new mill.",
		]);
	});

	it("finds a shared fact changed without being declared, and accepts it once declared", () => {
		const taxing = (farm: FarmState): FarmState => ({
			...farm,
			coins: farm.coins - 1,
			facilities: [...farm.facilities, null],
		});

		expect(listUpgradeFaults(withTuned({ upgrade: taxing }), 1, newFarm)).toEqual([
			"1 → 2: it changed the shared fact coins",
		]);
		expect(
			listUpgradeFaults(withTuned({ upgrade: taxing, changes: ["coins"] }), 1, newFarm),
		).toEqual([]);
	});

	it("finds a farm that doesn't fit the new version's content, or isn't plain JSON", () => {
		const forgetful = withTuned({ upgrade: (farm) => farm });
		const lossy = withTuned({
			upgrade: (farm) =>
				({
					...farm,
					facilities: [...farm.facilities, null],
					xp: undefined,
				}) as unknown as FarmState,
		});

		expect(listUpgradeFaults(forgetful, 1, newFarm)).toEqual([
			"1 → 2: not one facility entry per content facility",
		]);
		expect(listUpgradeFaults(lossy, 1, newFarm)).toContain(
			"1 → 2: it doesn't survive a JSON round trip",
		);
	});
});

describe("listInvariantFaults", () => {
	it("finds each of MUST-14.4's bounds broken", () => {
		const broken: FarmState = {
			...newFarm,
			coins: -1,
			silo: { wheat: sliceContent.silo.capacity + 1 },
			barn: { eggs: 0 },
			time: 0.5,
			plots: Array.from({ length: 99 }, () => ({ status: "empty" }) as const),
			board: Array.from({ length: 33 }, () => newFarm.board).flat(),
			pens: [{ trough: 9, animals: [], products: -1 }],
			facilities: [
				{ tier: 9, jobs: [], lastRecipe: null, addOns: { loop: false, collector: false } },
				null,
			],
		};

		expect(listInvariantFaults(broken, sliceContent)).toEqual([
			"$.time is 0.5, not a safe integer",
			"coins or XP below 0",
			"the silo holds more than its capacity",
			"the barn keeps a count of 0 or less",
			"more plots than content allows",
			"more order slots than content gives",
			"facility 0's queue is over its tier's slots",
			"pen 0 is out of its bounds",
		]);
	});
});

// #946: a version 2 farm that bought the chicken pen's upgrades (#862) failed assertion 3 once
// version 3 came after it, because the bounds read the pen's base trough and animals only.
describe("listInvariantFaults, a pen with upgrades (#862)", () => {
	// Version 2's chicken pen: 3 chickens and a trough of 1, then trough steps to 2 and 3 and two
	// animal steps.
	const farm = createSim(v2Content).newFarm("farm-1");
	const idle = { status: "idle" } as const;
	const chickens = (count: number) => Array.from({ length: count }, () => idle);
	const withPen = (pen: NonNullable<FarmState["pens"][number]>): FarmState => ({
		...farm,
		pens: [pen, null],
	});

	it("accepts every step bought: the trough full at the last step's capacity, and 5 chickens", () => {
		const upgraded = withPen({ trough: 3, troughCapacity: 3, animals: chickens(5), products: 0 });

		expect(listInvariantFaults(upgraded, v2Content)).toEqual([]);
	});

	it.each([
		["a trough over its upgraded capacity", { trough: 3, troughCapacity: 2 }],
		["a capacity no step gives", { troughCapacity: 4 }],
		["more animals than its steps add", { animals: chickens(6) }],
		["fewer animals than content gives", { animals: chickens(2) }],
	])("finds %s", (_name, change) => {
		const pen = { trough: 0, animals: chickens(3), products: 0, ...change };

		expect(listInvariantFaults(withPen(pen), v2Content)).toEqual(["pen 0 is out of its bounds"]);
	});
});

/** `twoVersions` with an impure version upgrade: each call adds its call count to the farm's XP. */
const withCountingUpgrade = (): Registry => {
	let calls = 0;
	return withTuned({
		upgrade: (farm) => {
			calls += 1;
			return { ...farm, xp: farm.xp + calls, facilities: [...farm.facilities, null] };
		},
	});
};

describe("listBoundaryFaults", () => {
	it("finds an impure version upgrade, whose base snapshot holds another farm than a replay from the first action", () => {
		if (log === undefined) throw new Error("The recording has no log.");

		expect(listBoundaryFaults(withCountingUpgrade(), 1, log, [])).toEqual([
			`${log.farmId}: the replay from the old version's farm at the boundary ends on another farm`,
			`${log.farmId}: the replay from the base snapshot ends on another farm`,
		]);
		expect(listBoundaryFaults(twoVersions, 1, log, [])).toEqual([]);
	});
});

describe("listFirstActionFaults", () => {
	it("finds an impure version upgrade, whose replay from the first action through every row ends on another farm", () => {
		if (log === undefined) throw new Error("The recording has no log.");

		const [played = []] = fc.sample(timedActions, params);
		expect(listFirstActionFaults(withCountingUpgrade(), 1, log, played)).toEqual([
			`${log.farmId}: the replay from the first action ends on another farm`,
		]);
		expect(listFirstActionFaults(twoVersions, 1, log, played)).toEqual([]);
	});
});
