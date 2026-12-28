import { describe, expect, it } from "vitest";

import {
	checkContent,
	v2Content,
	v3Content,
	v4Content,
	v5Content,
	v6Content,
	v7Content,
	v8Content,
	v9Content,
	v10Content,
	v11Content,
	v12Content,
	v13Content,
} from "../../content/index.js";
import {
	createSim,
	currentContent,
	currentRulesVersion,
	levelOf,
	sliceContent,
	stateHash,
} from "../../index.js";
import type { Action, Content, FarmState } from "../../index.js";
import {
	createVersions,
	fillFromContent,
	listVersions,
	registry,
	switchAddOnsOn,
} from "../index.js";
import type { LoggedRow } from "../index.js";
import { tunedContent, twoVersions } from "./twoVersions.js";

const farmId = "farm-1";
const plant = { type: "plant", plot: 0, crop: "wheat" } as const;
const harvest = { type: "harvest", plot: 0 } as const;
/** Wheat grows for 120 s under version 1 (`sliceContent`) and 150 s under version 2. */
const v1Ripe = 121_000;

const row = (seq: number, at: number, action: Action, rulesVersion = 1): LoggedRow => ({
	seq,
	at,
	action,
	rulesVersion,
});

describe("registry", () => {
	const [v2, v3, v4, v5, v6, v7, v8, v9, v10, v11, v12, v13] = registry.later;

	it("holds version 1 released: the slice content, at its recorded hash (#856)", () => {
		expect(registry.first).toEqual({
			content: sliceContent,
			contentHash: stateHash(sliceContent),
		});
	});

	it("holds version 2 released, at its recorded hash, with no change to version 1's facts (#926)", () => {
		expect(v2?.content).toBe(v2Content);
		expect(v2?.contentHash).toBe(stateHash(v2Content));
		expect(v2?.changes).toEqual([]);
	});

	it("holds version 3 released, at its recorded hash, with no change to version 2's facts (#861, #1191)", () => {
		expect(v3?.content).toBe(v3Content);
		expect(v3?.contentHash).toBe(stateHash(v3Content));
		expect(v3?.changes).toEqual([]);
	});

	it("holds version 4 released, at its recorded hash: version 3's content with the add-on switches on (#1144, #1191)", () => {
		expect(v4?.content).toEqual({ ...v3Content, addOnSwitches: true });
		expect(v4?.content).toBe(v4Content);
		expect(v4?.contentHash).toBe(stateHash(v4Content));
		expect(v4?.changes).toEqual(["facilities"]);
	});

	it("holds version 5 released, at its recorded hash: version 4's content with quick wheat at Level 1 (#1439)", () => {
		const { wheat } = v4Content.crops;
		expect(v5?.content).toBe(v5Content);
		expect(v5?.content).toEqual({
			...v4Content,
			crops: { ...v4Content.crops, wheat: { ...wheat, firstLevelGrowSeconds: 12 } },
		});
		expect(v5?.contentHash).toBe(stateHash(v5Content));
		expect(v5?.changes).toEqual([]);
	});

	it("holds version 6 released, at its recorded hash: version 5's content with a quick first chicken feed (#1439)", () => {
		expect(v6?.content).toBe(v6Content);
		expect(v6?.contentHash).toBe(stateHash(v6Content));
		expect(v6?.changes).toEqual([]);
		// Without the first job's time, it is version 5's content.
		const { firstJobSeconds, ...chickenFeed } = v6Content.facilities[0].recipes.chickenFeed;
		expect(firstJobSeconds).toBe(15);
		const [mill, ...others] = v6Content.facilities;
		const recipes = { ...mill.recipes, chickenFeed };
		expect({ ...v6Content, facilities: [{ ...mill, recipes }, ...others] }).toEqual(v5Content);
	});

	it("holds version 7 released, at its recorded hash: version 6's content with the cow pen's upgrades (#1502)", () => {
		expect(v7?.content).toBe(v7Content);
		expect(v7?.contentHash).toBe(stateHash(v7Content));
		expect(v7?.changes).toEqual([]);
		// Without the cow pen's steps, it is version 6's content.
		const { upgrades, ...cowPen } = v7Content.pens[1];
		expect(upgrades).toEqual({
			trough: [
				{ price: 100, capacity: 2 },
				{ price: 200, capacity: 3 },
			],
			animals: [{ price: 130 }],
		});
		const levels = v7Content.levels.map((row) =>
			"penUpgrades" in row
				? { ...row, penUpgrades: row.penUpgrades.filter(({ pen }) => pen !== "cowPen") }
				: row,
		);
		expect({ ...v7Content, pens: [v7Content.pens[0], cowPen], levels }).toEqual(v6Content);
	});

	it("holds version 8 released, at its recorded hash: version 7's content with the wheat of Level 1 ripening together (#1514)", () => {
		const { wheat } = v7Content.crops;
		expect(v8?.content).toBe(v8Content);
		expect(v8?.content).toEqual({
			...v7Content,
			crops: { ...v7Content.crops, wheat: { ...wheat, firstLevelRipensTogether: true } },
		});
		expect(v8?.contentHash).toBe(stateHash(v8Content));
		expect(v8?.changes).toEqual([]);
	});

	it("holds version 9 released, at its recorded hash: version 8's content with Level 2 at 8 XP (#1526)", () => {
		expect(v9?.content).toBe(v9Content);
		expect(v9?.contentHash).toBe(stateHash(v9Content));
		expect(v9?.changes).toEqual(["coins"]);
		const levels = v9Content.levels.map((level, i) => (i === 1 ? { ...level, xp: 10 } : level));
		expect(v9Content.levels[1].xp).toBe(8);
		expect({ ...v9Content, levels }).toEqual(v8Content);
	});

	it.each([
		{ xp: 7, coins: 50 },
		{ xp: 8, coins: 70 },
		{ xp: 9, coins: 70 },
		{ xp: 10, coins: 50 },
		{ xp: 30, coins: 50 },
	])(
		"upgrades a version 8 farm at $xp XP and 50 coins to $coins coins (#1526)",
		({ xp, coins }) => {
			const versions = createVersions(registry);
			const state: FarmState = { ...versions.getSim(8).newFarm(farmId), xp, coins: 50 };

			expect(versions.upgradeTo({ state, rulesVersion: 8 }, 9)).toEqual({
				state: { ...state, coins },
				rulesVersion: 9,
			});
		},
	);

	it("holds version 10 released, at its recorded hash: version 9's content with larger trough steps (#1527)", () => {
		expect(v10?.content).toBe(v10Content);
		expect(v10?.contentHash).toBe(stateHash(v10Content));
		expect(v10?.changes).toEqual(["pens"]);
		const capacities = v10Content.pens.map((pen) => pen.upgrades.trough.map((s) => s.capacity));
		expect(capacities).toEqual([
			[5, 10],
			[3, 6],
		]);
		const pens = v10Content.pens.map((pen, i) => ({
			...pen,
			upgrades: { ...pen.upgrades, trough: v9Content.pens[i]?.upgrades.trough },
		}));
		expect({ ...v10Content, pens }).toEqual(v9Content);
	});

	it("keeps each trough step a version 9 farm bought, at its new size (#1527)", () => {
		const versions = createVersions(registry);
		const pen = { trough: 1, animals: [{ status: "producing", readyAt: 5_000 }], products: 2 };
		const upgrade = (pens: unknown) =>
			versions.upgradeTo(
				{
					state: { ...versions.getSim(9).newFarm(farmId), pens: pens as FarmState["pens"] },
					rulesVersion: 9,
				},
				10,
			).state.pens;

		expect(upgrade([pen, null])).toEqual([pen, null]);
		expect(
			upgrade([
				{ ...pen, troughCapacity: 2 },
				{ ...pen, troughCapacity: 2 },
			]),
		).toEqual([
			{ ...pen, troughCapacity: 5 },
			{ ...pen, troughCapacity: 3 },
		]);
		expect(
			upgrade([
				{ ...pen, troughCapacity: 3 },
				{ ...pen, troughCapacity: 3 },
			]),
		).toEqual([
			{ ...pen, troughCapacity: 10 },
			{ ...pen, troughCapacity: 6 },
		]);
	});

	it.each(v10Content.pens.map((pen, index) => ({ id: pen.id, index })))(
		"feeds a full $id for one more round with each trough step (#1527)",
		({ index }) => {
			const sim = createSim(v10Content);
			const { feed, seconds, animals, upgrades } = v10Content.pens[index as 0 | 1];
			const full = animals + upgrades.animals.length;
			const rounds = [0, ...upgrades.trough.map((step) => step.capacity)].map((capacity) => {
				const pen = {
					trough: 0,
					...(capacity === 0 ? {} : { troughCapacity: capacity }),
					animals: Array.from({ length: full }, () => ({ status: "idle" }) as const),
					products: 0,
				};
				let farm: FarmState = {
					...sim.newFarm(farmId),
					barn: { [feed]: 50 },
					pens: v10Content.pens.map((_, i) => (i === index ? pen : null)),
				};
				// Fed until the trough is full; the first trough only until every animal eats.
				const isFed = () => {
					const now = farm.pens[index];
					const isEating = now?.animals.every(({ status }) => status === "producing") === true;
					return isEating && now.trough === capacity;
				};
				while (!isFed()) farm = applied(sim, farm, { type: "feed", pen: index }, 0);
				return (sim.advance(farm, seconds * 10_000).pens[index]?.products ?? 0) / full;
			});
			expect(rounds).toEqual([1, 2, 3]);
		},
	);

	it("holds version 11 released, at its recorded hash: version 10's content with 15 Levels, and cookies and strawberry cake in orders (#1533)", () => {
		expect(v11?.content).toBe(v11Content);
		expect(v11?.contentHash).toBe(stateHash(v11Content));
		expect(v11?.changes).toEqual(["xp", "coins", "plots"]);
		expect(v11Content.levels.map(({ xp }) => xp)).toEqual([
			0, 8, 30, 50, 75, 105, 145, 200, 270, 380, 520, 700, 950, 1300, 1700,
		]);
		const { levels } = v10Content;
		const orderGoods = v11Content.orderGoods.slice(0, v10Content.orderGoods.length);
		expect({ ...v11Content, levels, orderGoods }).toEqual(v10Content);
	});

	it("unlocks in version 11 everything version 10 does but the plots, and cookies and strawberry cake in orders (#1533)", () => {
		const listUnlocks = ({ levels }: Content) =>
			levels
				.flatMap((row) => [
					...[row.crops, row.facilities, row.pens, row.addOns, row.orderGoods].flat(),
					...[row.tiers, row.penUpgrades ?? [], row.storageUpgrades ?? []].flat(),
				])
				.map((unlock) => JSON.stringify(unlock));
		const added = ["cookies", "strawberryCake"].map((good) => JSON.stringify(good));

		expect([...listUnlocks(v11Content)].sort()).toEqual(
			[...listUnlocks(v10Content), ...added].sort(),
		);
		expect(new Set(v11Content.levels.map(({ plots }) => plots))).toEqual(new Set([0]));
	});

	it.each([
		{ xp: 7, level: 1, upgraded: { xp: 7, level: 1, coins: 50 } },
		{ xp: 29, level: 2, upgraded: { xp: 29, level: 2, coins: 50 } },
		{ xp: 30, level: 3, upgraded: { xp: 75, level: 5, coins: 120 } },
		{ xp: 60, level: 4, upgraded: { xp: 520, level: 11, coins: 440 } },
		{ xp: 100, level: 5, upgraded: { xp: 1700, level: 15, coins: 860 } },
		{ xp: 5000, level: 5, upgraded: { xp: 5000, level: 15, coins: 860 } },
	])(
		"brings a version 10 farm at Level $level with $xp XP to Level $upgraded.level, paid for each it passes (#1533)",
		({ xp, level, upgraded }) => {
			const versions = createVersions(registry);
			const state: FarmState = { ...versions.getSim(10).newFarm(farmId), xp, coins: 50 };
			const farm = versions.upgradeTo({ state, rulesVersion: 10 }, 11);

			expect(levelOf(xp, v10Content)).toBe(level);
			expect(levelOf(farm.state.xp, v11Content)).toBe(upgraded.level);
			expect(farm).toEqual({
				state: { ...state, xp: upgraded.xp, coins: upgraded.coins },
				rulesVersion: 11,
			});
		},
	);

	it("locks no crop, building, pen, add-on or tier again for a version 10 farm of any Level (#1533)", () => {
		const versions = createVersions(registry);
		const listUnlocked = ({ levels }: Content, xp: number) =>
			levels
				.filter((row) => row.xp <= xp)
				.flatMap((row) => [row.crops, row.facilities, row.pens, row.addOns, row.tiers].flat())
				.map((unlock) => JSON.stringify(unlock));
		for (const { xp } of v10Content.levels) {
			const state: FarmState = { ...versions.getSim(10).newFarm(farmId), xp };
			const upgraded = versions.upgradeTo({ state, rulesVersion: 10 }, 11).state;
			expect(listUnlocked(v11Content, upgraded.xp)).toEqual(
				expect.arrayContaining(listUnlocked(v10Content, xp)),
			);
		}
	});

	it("keeps the pen and storage steps an old Level 3 farm bought, though later Levels unlock them now (#1533)", () => {
		const versions = createVersions(registry);
		const sim = versions.getSim(10);
		const start: FarmState = { ...sim.newFarm(farmId), xp: 30, coins: 5_000 };
		const steps: readonly Action[] = [
			{ type: "buyPen", pen: 0 },
			{ type: "upgradeTrough", pen: 0 },
			{ type: "upgradeStorage", store: "barn" },
			{ type: "upgradeStorage", store: "silo" },
		];
		const bought = steps.reduce((farm, action) => applied(sim, farm, action, 1_000), start);
		const upgraded = versions.upgradeTo({ state: bought, rulesVersion: 10 }, 11).state;

		expect(bought.siloCapacity).toBe(75);
		expect(upgraded).toEqual({ ...bought, xp: 75, coins: bought.coins + 70 });
	});

	it("sells back a plot bought through the API, at its price and with its seed (#1533)", () => {
		const versions = createVersions(registry);
		const farm = versions.getSim(10).newFarm(farmId);
		const extra = [
			{ status: "empty" },
			{ status: "growing", crop: "corn", readyAt: 9_000 },
		] as const;
		const state: FarmState = { ...farm, coins: 0, plots: [...farm.plots, ...extra] };
		const upgraded = versions.upgradeTo({ state, rulesVersion: 10 }, 11).state;

		// Plots 7 and 8 cost 20 and 30 coins, and the corn's seed comes back too.
		expect(upgraded).toEqual({
			...state,
			coins: 50 + v10Content.crops.corn.seedPrice,
			plots: farm.plots,
		});
	});

	it("reaches Level 2 with any first order after one harvest of the start plots (#1526)", () => {
		const sim = createSim(v9Content);
		const plots = Array.from({ length: v9Content.start.plots }, (_, plot) => plot);
		for (let seed = 0; seed < 200; seed++) {
			const planted = plots.reduce(
				(farm, plot) => applied(sim, farm, { ...plant, plot }, 1_000),
				sim.newFarm(`farm-${String(seed)}`),
			);
			const harvested = plots.reduce(
				(farm, plot) => applied(sim, farm, { ...harvest, plot }, 13_000),
				planted,
			);
			expect(levelOf(harvested.xp, v9Content)).toBe(1);
			for (const slot of harvested.board.keys()) {
				const delivered = applied(sim, harvested, { type: "deliver", slot }, 13_000);
				expect(levelOf(delivered.xp, v9Content)).toBe(2);
			}
		}
	});

	it("leaves a version 7 farm's wheat at its own times until the next is planted (#1514)", () => {
		const versions = createVersions(registry);
		const v7Sim = versions.getSim(7);
		const first = applied(v7Sim, v7Sim.newFarm(farmId), plant, 1_000);
		const state = applied(v7Sim, first, { ...plant, plot: 1 }, 3_000);
		expect(state.plots.slice(0, 2)).toMatchObject([{ readyAt: 13_000 }, { readyAt: 15_000 }]);
		const farm = versions.upgradeTo({ state, rulesVersion: 7 }, 8);
		expect(farm).toEqual({ state, rulesVersion: 8 });

		const next = applied(versions.getSim(8), farm.state, { ...plant, plot: 2 }, 5_000);
		const ripe = { status: "growing", crop: "wheat", readyAt: 17_000 };
		expect(next.plots.slice(0, 3)).toEqual([ripe, ripe, ripe]);
	});

	it("leaves a version 6 farm's cow pen as it is, and sells it the steps (#1502)", () => {
		const versions = createVersions(registry);
		const v6Sim = versions.getSim(6);
		const rich: FarmState = {
			...v6Sim.newFarm(farmId),
			xp: 100,
			coins: 510,
			barn: { cowFeed: 2 },
		};
		const buyAndFeed: readonly Action[] = [
			{ type: "buyPen", pen: 1 },
			{ type: "feed", pen: 1 },
		];
		const state = buyAndFeed.reduce((farm, action) => applied(v6Sim, farm, action, 1_000), rich);
		const farm = versions.upgradeTo({ state, rulesVersion: 6 }, 7);
		expect(farm).toEqual({ state, rulesVersion: 7 });

		const steps: readonly Action[] = [
			{ type: "upgradeTrough", pen: 1 },
			{ type: "upgradeTrough", pen: 1 },
			{ type: "addAnimal", pen: 1 },
		];
		const bought = steps.reduce(
			(current, action) => applied(versions.getSim(7), current, action, 2_000),
			farm.state,
		);
		expect(bought.coins).toBe(0);
		// The cow that was eating keeps its finish time (MUST-06.7); the new one is idle.
		expect(bought.pens[1]).toEqual({
			trough: 0,
			troughCapacity: 3,
			animals: [{ status: "producing", readyAt: 301_000 }, { status: "idle" }, { status: "idle" }],
			products: 0,
		});
	});

	it("holds version 12 released, at its recorded hash: version 11's content with one cow in a new pen, and the second for sale (#1553)", () => {
		expect(v12?.content).toBe(v12Content);
		expect(v12?.contentHash).toBe(stateHash(v12Content));
		expect(v12?.changes).toEqual([]);

		const { pens, levels } = v11Content;
		expect({ ...v12Content, pens, levels }).toEqual(v11Content);
		const [chickenPen, cowPen] = pens;
		const animals = [{ price: 100 }, { price: 130 }];
		expect(v12Content.pens).toEqual([
			chickenPen,
			{ ...cowPen, animals: 1, upgrades: { ...cowPen.upgrades, animals } },
		]);
		const second = { pen: "cowPen", upgrade: "animals", step: 1 };
		const third = { ...second, step: 2 };
		expect(v12Content.levels).toEqual(
			levels.map((row, i) => {
				if (i === 9) return { ...row, penUpgrades: [...row.penUpgrades, second] };
				return i === 13 ? { ...row, penUpgrades: [third] } : row;
			}),
		);
	});

	it.each([
		{ cows: 2, bought: [], next: "sold" },
		{ cows: 3, bought: [{ type: "addAnimal", pen: 1 }], next: "refused" },
	] as const)(
		"keeps the $cows cows of a version 11 farm, and a third is then $next (#1553)",
		({ cows, bought, next }) => {
			const versions = createVersions(registry);
			const v11Sim = versions.getSim(11);
			const rich: FarmState = {
				...v11Sim.newFarm(farmId),
				xp: 1300,
				coins: 500,
				barn: { cowFeed: 1 },
			};
			const actions: readonly Action[] = [
				{ type: "buyPen", pen: 1 },
				{ type: "feed", pen: 1 },
				...bought,
			];
			const state = actions.reduce((farm, action) => applied(v11Sim, farm, action, 1_000), rich);
			const farm = versions.upgradeTo({ state, rulesVersion: 11 }, 12);
			expect(farm).toEqual({ state, rulesVersion: 12 });
			expect(farm.state.pens[1]?.animals).toHaveLength(cows);

			const result = versions.getSim(12).apply(farm.state, { type: "addAnimal", pen: 1 }, 2_000);
			expect(result.ok ? result.state.coins : "refused").toBe(
				next === "sold" ? state.coins - 130 : "refused",
			);
		},
	);

	it("holds version 13 released and current, at its recorded hash: version 12's content with pens that collect what fits (#1566)", () => {
		expect(registry.later).toHaveLength(12);
		expect(v13?.content).toBe(v13Content);
		expect(v13?.contentHash).toBe(stateHash(v13Content));
		expect(v13?.changes).toEqual([]);
		expect(v13Content).toEqual({ ...v12Content, pensCollectWhatFits: true });
	});

	it("frees a version 12 farm whose pen holds more than the largest barn (#1566)", () => {
		const versions = createVersions(registry);
		const [v12Sim, v13Sim] = [versions.getSim(12), versions.getSim(13)];
		const animals = Array.from({ length: 5 }, () => ({ status: "idle" }) as const);
		// 11 full feedings of the fully upgraded pen, never collected, in the largest barn.
		let state: FarmState = {
			...v12Sim.newFarm(farmId),
			xp: 1700,
			barnCapacity: 100,
			pens: [{ trough: 0, troughCapacity: 10, animals, products: 0 }, null],
		};
		for (let round = 0; round < 11; round += 1) {
			for (let fed = 0; fed < 2; fed += 1) {
				const farm = { ...state, barn: { chickenFeed: 10 } };
				const result = v12Sim.apply(farm, { type: "feed", pen: 0 }, state.time);
				if (result.ok) ({ state } = result);
			}
			state = { ...v12Sim.advance(state, state.time + 3_600_000), barn: {} };
		}
		const waiting = state.pens[0]?.products ?? 0;
		expect(waiting).toBeGreaterThan(100);
		const collect: Action = { type: "collectProducts", pen: 0 };
		expect(v12Sim.apply(state, collect, state.time).ok).toBe(false);

		const farm = versions.upgradeTo({ state, rulesVersion: 12 }, 13);
		expect(farm).toEqual({ state, rulesVersion: 13 });

		const first = applied(v13Sim, farm.state, collect, state.time);
		expect(first.barn).toEqual({ egg: 100 });
		expect(first.pens[0]?.products).toBe(waiting - 100);
		const second = applied(v13Sim, { ...first, barn: {} }, collect, state.time);
		expect(second.pens[0]?.products).toBe(0);
		expect(second.xp).toBe(state.xp + waiting);
	});

	it("leaves the wheat a version 4 farm planted at its own time, and quickens the next (#1439)", () => {
		const versions = createVersions(registry);
		const v4Farm = applied(versions.getSim(4), versions.getSim(4).newFarm(farmId), plant, 1_000);
		const farm = versions.upgradeTo({ state: v4Farm, rulesVersion: 4 }, 5);
		expect(farm.state.plots[0]).toMatchObject({ status: "growing", readyAt: 121_000 });

		const next = applied(versions.getSim(5), farm.state, { ...plant, plot: 1 }, 2_000);
		expect(next.plots[1]).toMatchObject({ status: "growing", readyAt: 14_000 });
	});

	it("migrates a saved farm to version 4 with its add-ons on and its Loop on its last recipe (#1144)", () => {
		const farm = createSim(v3Content).newFarm(farmId);
		const looping = { tier: 1, jobs: [], lastRecipe: "chickenFeed" };
		const saved: FarmState = {
			...farm,
			facilities: [
				{ ...looping, addOns: { loop: true, collector: false } },
				{ ...looping, lastRecipe: null, addOns: { loop: true, collector: true } },
				{ ...looping, lastRecipe: "cream", addOns: { loop: false, collector: true } },
			],
		};

		expect(switchAddOnsOn(v4Content)(saved).facilities).toEqual([
			{
				...looping,
				addOns: { loop: true, collector: false },
				enabled: { loop: true, collector: false },
				loopRecipe: "chickenFeed",
			},
			{
				...looping,
				lastRecipe: null,
				addOns: { loop: true, collector: true },
				enabled: { loop: true, collector: true },
			},
			{
				...looping,
				lastRecipe: "cream",
				addOns: { loop: false, collector: true },
				enabled: { loop: false, collector: true },
			},
		]);
		// A Loop not bought has nothing to loop: a later purchase picks from the recipe started last.
		expect(switchAddOnsOn(v4Content)(saved).facilities[2]).not.toHaveProperty("loopRecipe");
	});

	it("migrates a farm with no add-ons to both switches off and no Loop recipe (#1144)", () => {
		const farm = createSim(v3Content).newFarm(farmId);
		const plain = {
			tier: 1,
			jobs: [],
			lastRecipe: "bread",
			addOns: { loop: false, collector: false },
		};
		const saved: FarmState = { ...farm, facilities: [null, plain, null] };

		const [, bakery] = switchAddOnsOn(v4Content)(saved).facilities;
		expect(bakery).toEqual({ ...plain, enabled: { loop: false, collector: false } });
		expect(bakery).not.toHaveProperty("loopRecipe");
	});

	it("gives version 2 version 1's content with corn, cow feed, cows, the dairy, butter, cheese and the chicken pen's upgrades added (#862)", () => {
		expect(Object.keys(v2?.content.crops ?? {})).toEqual(["wheat", "corn"]);
		expect(v2?.content.pens.map(({ id }) => id)).toEqual(["chickenPen", "cowPen"]);
		expect(v2?.content.facilities.map(({ id }) => id)).toEqual(["feedMill", "bakery", "dairy"]);
		expect(Object.keys(v2?.content.facilities[2]?.recipes ?? {})).toEqual([
			"cream",
			"butter",
			"cheese",
		]);
		expect(v2?.content.start).toEqual(sliceContent.start);
		expect(v2?.content.levels.map(({ penUpgrades }) => penUpgrades ?? [])).toEqual([
			[],
			[],
			[{ pen: "chickenPen", upgrade: "trough", step: 1 }],
			[{ pen: "chickenPen", upgrade: "animals", step: 1 }],
			[
				{ pen: "chickenPen", upgrade: "trough", step: 2 },
				{ pen: "chickenPen", upgrade: "animals", step: 2 },
			],
		]);
		expect(v2?.content.pens.map(({ upgrades }) => upgrades ?? null)).toEqual([
			{
				trough: [
					{ price: 40, capacity: 2 },
					{ price: 80, capacity: 3 },
				],
				animals: [{ price: 50 }, { price: 100 }],
			},
			null,
		]);
	});

	// The values themselves are written out in sim/tests/strawberries.test.ts.
	it("gives version 3 version 2's content with strawberries, strawberry cake, two order slots at Levels 4 and 5 (#861) and storage upgrades (#866)", () => {
		const omitKey = (record: object, id: string) =>
			Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));
		const withoutAdditions = {
			...v3Content,
			crops: omitKey(v3Content.crops, "strawberries"),
			silo: v2Content.silo,
			barn: v2Content.barn,
			levels: v3Content.levels.map((level, i) => {
				const { crops, orderSlots } = v2Content.levels[i] ?? level;
				return { ...omitKey(level, "storageUpgrades"), crops, orderSlots };
			}),
			facilities: v3Content.facilities.map((facility) => ({
				...facility,
				recipes: omitKey(facility.recipes, "strawberryCake"),
			})),
		};

		expect(withoutAdditions).toEqual(v2Content);
		expect(Object.keys(v3Content.crops)).toEqual(["wheat", "corn", "strawberries"]);
		expect(v3Content.facilities[1].recipes.strawberryCake.tier).toBe(3);
		expect(v3Content.levels[3].crops).toEqual(["strawberries"]);
		expect(v3Content.levels.map(({ orderSlots }) => orderSlots)).toEqual([3, 1, 1, 2, 2]);
		expect(v3Content.barn.upgrades).toEqual([
			{ price: 60, capacity: 75 },
			{ price: 150, capacity: 100 },
		]);
	});

	it("gives version 1 no pen upgrades, as it was played (#856)", () => {
		expect(sliceContent.levels.some((row) => "penUpgrades" in row)).toBe(false);
		expect(sliceContent.pens.some((pen) => "upgrades" in pen)).toBe(false);
	});

	// ADR-0006, "Consequences": #89's content check runs on every version, not only the current one.
	it("holds every version's content to the content check", () => {
		for (const { content } of listVersions(registry)) expect(checkContent(content)).toEqual([]);
	});

	it("has the current version and content the package entry exports for the client (#667)", () => {
		expect(createVersions(registry).current).toBe(currentRulesVersion);
		expect(currentRulesVersion).toBe(13);
		expect(currentContent).toBe(v13Content);
		expect(listVersions(registry).at(-1)?.content).toBe(currentContent);
	});

	it("upgrades a version 2 farm to version 3 as it is: version 3 adds no plot, facility or pen (#861)", () => {
		const versions = createVersions(registry);
		const farm = applied(versions.getSim(2), versions.getSim(2).newFarm(farmId), plant, 1_000);

		expect(versions.upgradeTo({ state: farm, rulesVersion: 2 }, 3)).toEqual({
			state: farm,
			rulesVersion: 3,
		});
	});

	it("upgrades a version 1 farm to version 2 with the dairy and the cow pen unbought (#859)", () => {
		const versions = createVersions(registry);
		const farm = applied(versions.getSim(1), versions.getSim(1).newFarm(farmId), plant, 1_000);

		expect(versions.upgradeTo({ state: farm, rulesVersion: 1 }, 2)).toEqual({
			state: { ...farm, facilities: [...farm.facilities, null], pens: [...farm.pens, null] },
			rulesVersion: 2,
		});
	});
});

describe("fillFromContent", () => {
	const [feedMill] = sliceContent.facilities;
	const [chickenPen] = sliceContent.pens;
	const grown: Content = {
		...sliceContent,
		start: { ...sliceContent.start, plots: sliceContent.start.plots + 2 },
		facilities: [...sliceContent.facilities, { ...feedMill, id: "secondMill" }],
		pens: [...sliceContent.pens, { ...chickenPen, id: "secondPen" }],
	};
	const sim = createSim(sliceContent);
	const farm = applied(sim, sim.newFarm(farmId), plant, 1_000);

	it("adds the start plots a farm lacks, empty, and an unbought entry for each new facility and pen", () => {
		const upgraded = fillFromContent(grown)(farm);

		expect(upgraded).toEqual({
			...farm,
			plots: [...farm.plots, { status: "empty" }, { status: "empty" }],
			facilities: [...farm.facilities, null],
			pens: [...farm.pens, null],
		});
	});

	it("keeps every plot of a farm that has more than the start, and changes nothing else", () => {
		const bought = { ...farm, plots: [...farm.plots, ...farm.plots] };

		expect(fillFromContent(grown)(bought)).toEqual({
			...bought,
			facilities: [...farm.facilities, null],
			pens: [...farm.pens, null],
		});
	});

	it("returns an equal farm under the same content", () => {
		expect(fillFromContent(sliceContent)(farm)).toEqual(farm);
	});
});

describe("createVersions", () => {
	const versions = createVersions(twoVersions);

	it("makes the highest version the current one", () => {
		expect(versions.current).toBe(2);
	});

	it("gives each version its own content's sim", () => {
		const [v1, v2] = [1, 2].map((version) => versions.getSim(version).newFarm(farmId));

		expect(v1).toEqual(createSim(sliceContent).newFarm(farmId));
		expect(v2).toEqual(createSim(tunedContent).newFarm(farmId));
		expect(v2?.facilities).toHaveLength(3);
	});

	it.each([0, 3, 1.5, Number.NaN])(
		"throws for rules version %s, which it doesn't know",
		(version) => {
			expect(() => versions.getSim(version)).toThrow(`rules version ${String(version)} is unknown`);
		},
	);
});

describe("upgradeTo", () => {
	const versions = createVersions(twoVersions);
	const farm = { state: versions.getSim(1).newFarm(farmId), rulesVersion: 1 };

	it("runs each later version's upgrade on the way, unadvanced", () => {
		const upgraded = versions.upgradeTo(farm, 2);

		expect(upgraded.rulesVersion).toBe(2);
		expect(upgraded.state).toEqual({ ...farm.state, facilities: [null, null, null] });
	});

	it("leaves a farm already at the version as it is", () => {
		expect(versions.upgradeTo(farm, 1)).toEqual(farm);
	});

	it("throws rather than take a farm back a version, or to one it doesn't know", () => {
		const upgraded = versions.upgradeTo(farm, 2);

		expect(() => versions.upgradeTo(upgraded, 1)).toThrow("can't go back to version 1");
		expect(() => versions.upgradeTo(farm, 3)).toThrow("rules version 3 is unknown");
		expect(() => versions.upgradeTo({ ...farm, rulesVersion: 0 }, 2)).toThrow(
			"version 0 is unknown",
		);
	});
});

describe("replay", () => {
	const versions = createVersions(twoVersions);
	const sim1 = createSim(sliceContent);
	const sim2 = createSim(tunedContent);

	it("starts from newFarm under the first row's version, or the current one with no row", () => {
		expect(versions.replay(farmId, [], [])).toEqual({
			state: sim2.newFarm(farmId),
			rulesVersion: 2,
		});
		expect(versions.replay(farmId, [], [row(1, 1_000, plant)])).toEqual({
			state: applied(sim1, sim1.newFarm(farmId), plant, 1_000),
			rulesVersion: 1,
		});
	});

	it("gives the farm a version upgrade where a row's version steps up, then applies it under that version", () => {
		const log = [row(1, 1_000, plant), row(2, v1Ripe, harvest), row(3, 130_000, plant, 2)];

		const replayed = versions.replay(farmId, [], log);

		const before = applied(
			sim1,
			applied(sim1, sim1.newFarm(farmId), plant, 1_000),
			harvest,
			v1Ripe,
		);
		const upgraded = { ...before, facilities: [...before.facilities, null] };
		expect(replayed).toEqual({ state: applied(sim2, upgraded, plant, 130_000), rulesVersion: 2 });
	});

	it("replays a version 2 row under version 2's content: wheat planted under it isn't ripe at 120 s", () => {
		const log = [row(1, 1_000, plant, 2), row(2, v1Ripe, harvest, 2)];

		expect(() => versions.replay(farmId, [], log)).toThrow(
			"refused the logged action at seq 2. Plot 1 isn't ready to harvest.",
		);
	});

	it("throws a store error for a row whose version is lower than the farm's", () => {
		const log = [row(1, 1_000, plant, 2), row(2, 200_000, harvest, 1)];

		expect(() => versions.replay(farmId, [], log)).toThrow(
			"seq 2 has rules version 1, below the farm's 2",
		);
	});

	it("throws a store error for a row or a snapshot under a version it doesn't know", () => {
		const farm = sim1.newFarm(farmId);

		expect(() => versions.replay(farmId, [], [row(1, 1_000, plant, 3)])).toThrow(
			"rules version 3 is unknown",
		);
		expect(() => versions.replay(farmId, [{ seq: 1, rulesVersion: 3, state: farm }], [])).toThrow(
			"rules version 3 is unknown",
		);
	});

	it("throws on a gap or a step back in the seqs", () => {
		expect(() => versions.replay(farmId, [], [row(2, 1_000, plant)])).toThrow(
			"seq 2 where seq 1 belongs",
		);
		expect(() => versions.replay(farmId, [], [row(1, 1_000, plant), row(1, 2_000, plant)])).toThrow(
			"seq 1 where seq 2 belongs",
		);
	});

	it("starts from the newest snapshot, and skips the rows at or before it", () => {
		const after1 = applied(sim1, sim1.newFarm(farmId), plant, 1_000);
		const snapshots = [
			{ seq: 1, rulesVersion: 1, state: after1 },
			{ seq: 0, rulesVersion: 1, state: sim1.newFarm("another farm") },
		];
		const log = [row(1, 1_000, plant), row(2, v1Ripe, harvest)];

		const replayed = versions.replay(farmId, snapshots, log);

		expect(replayed).toEqual(versions.replay(farmId, [], log));
	});

	it("takes the higher version's snapshot at one seq: the base snapshot over the farm before its upgrade", () => {
		const after1 = applied(sim1, sim1.newFarm(farmId), plant, 1_000);
		const base = { seq: 1, ...versions.upgradeTo({ state: after1, rulesVersion: 1 }, 2) };
		// Marked, so the test sees which snapshot the replay started from.
		const marked = { ...base, state: { ...base.state, coins: base.state.coins + 7 } };

		const replayed = versions.replay(
			farmId,
			[marked, { seq: 1, rulesVersion: 1, state: after1 }],
			[],
		);

		expect(replayed).toEqual({ state: marked.state, rulesVersion: 2 });
		expect(stateHash(replayed.state)).not.toBe(stateHash(base.state));
	});
});

// #938: a farm whose snapshot was written under its version's content before that content grew (v2
// before #923, 2 facilities and 1 pen) gets the new entries, unbought, when it loads.
describe("replay, from a snapshot written before its version's content grew (#938)", () => {
	const versions = createVersions(registry);
	const sim = versions.getSim(2);
	const buyDairy = { type: "buyFacility", facility: 2 } as const;
	const buyCowPen = { type: "buyPen", pen: 1 } as const;
	/** A version 2 farm at Level 4 with 200 coins, in its shape before #923 added the dairy and the cow pen. */
	const level4 = { ...sim.newFarm(farmId), xp: 60, coins: 200 };
	const stale: FarmState = {
		...level4,
		facilities: level4.facilities.slice(0, 2),
		pens: level4.pens.slice(0, 1),
	};
	const snapshot = { seq: 1, rulesVersion: 2, state: stale };

	it("fills the facilities and pens its content added since, so the farm can buy the dairy and the cow pen", () => {
		const loaded = versions.replay(farmId, [snapshot], []);

		expect(loaded).toEqual({ state: level4, rulesVersion: 2 });
		expect(sim.apply(loaded.state, buyDairy, 0).ok).toBe(true);
		expect(sim.apply(loaded.state, buyCowPen, 0).ok).toBe(true);
	});

	it("replays a logged buy of the dairy and the cow pen after the snapshot", () => {
		const log = [row(2, 0, buyDairy, 2), row(3, 0, buyCowPen, 2)];

		const replayed = versions.replay(farmId, [snapshot], log);

		expect(replayed).toEqual({
			state: applied(sim, applied(sim, level4, buyDairy, 0), buyCowPen, 0),
			rulesVersion: 2,
		});
	});

	it("leaves a well-formed snapshot's farm as it is: the same stateHash, under either version", () => {
		const v2Farm = applied(sim, applied(sim, level4, plant, 1_000), buyDairy, 1_000);
		const sim1 = versions.getSim(1);
		const v1Farm = applied(sim1, sim1.newFarm(farmId), plant, 1_000);

		const v2Loaded = versions.replay(farmId, [{ seq: 2, rulesVersion: 2, state: v2Farm }], []);
		const v1Loaded = versions.replay(farmId, [{ seq: 1, rulesVersion: 1, state: v1Farm }], []);

		expect(stateHash(v2Loaded.state)).toBe(stateHash(v2Farm));
		expect(stateHash(v1Loaded.state)).toBe(stateHash(v1Farm));
	});
});

/** The farm after `action`, applied live; throws if the rules refuse it. */
function applied(
	sim: ReturnType<typeof createSim>,
	farm: FarmState,
	action: Action,
	at: number,
): FarmState {
	const result = sim.apply(farm, action, at);
	if (!result.ok) throw new Error(`The test action was refused: ${result.reason}`);

	return result.state;
}

describe("listFaults (MUST-16.2, #878)", () => {
	const versions = createVersions(registry);
	/** Version 3 added the barn's upgrades (#866), so only its content knows this capacity. */
	const [step] = v3Content.barn.upgrades;
	const upgraded: FarmState = {
		...createSim(v3Content).newFarm(farmId),
		barnCapacity: step.capacity,
	};

	it("checks a farm under its own version's content", () => {
		expect(versions.listFaults({ state: upgraded, rulesVersion: 3 })).toEqual([]);
		expect(versions.listFaults({ state: upgraded, rulesVersion: 2 })).toEqual([
			"the barn has a capacity no upgrade gives",
		]);
	});

	it("throws for a version the registry doesn't hold (ADR-0006, section 8)", () => {
		expect(() => versions.listFaults({ state: upgraded, rulesVersion: 99 })).toThrow(
			"rules version 99 is unknown here",
		);
	});
});
