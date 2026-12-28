import { describe, expect, it } from "vitest";

import { currentContent, type FarmState, type Job, type OwnedFacility } from "@sunny-pastures/sim";

import { newEnvelope } from "@/client/store/tests/fakeApi";
import { deriveView } from "@/client/store/view";
import { findUnlockLevel } from "@/client/unlocks";

import {
	findHead,
	findLoopCard,
	findPanelLine,
	listAddOns,
	listRecipeCards,
	listSlots,
} from "../view";

const start = 1_000_000;
const bakery = 1;
/** Bread at tier 1: 300 s. */
const breadMs = 300_000;
const running = (recipe: string, readyAt: number): Job => ({ status: "running", recipe, readyAt });
const done = (recipe: string): Job => ({ status: "done", recipe });
const noAddOns = { loop: false, collector: false } as const;

function owned(jobs: readonly Job[], more: Partial<OwnedFacility> = {}): OwnedFacility {
	return { tier: 1, jobs, lastRecipe: null, addOns: noAddOns, ...more };
}

function farmWith(bake: OwnedFacility, changes: Partial<FarmState> = {}): FarmState {
	const farm = newEnvelope(start).state;
	return { ...farm, facilities: [null, bake, null], ...changes };
}

function storageOf(farm: FarmState) {
	return deriveView({ predicted: null, storage: null, levelProgress: null }, farm).storage;
}

describe("findHead", () => {
	it("says what the running job makes, its time left and how far it is", () => {
		const bake = owned([running("bread", start + breadMs / 4), running("bread", start + breadMs)]);

		expect(findHead(bake, bakery, start)).toEqual({
			good: "bread",
			line: "Making bread · 1 min 15 s",
			progress: 0.75,
		});
	});

	it("measures a mill's quick first job against its own time (#1439)", () => {
		const first = { status: "running", recipe: "chickenFeed", readyAt: start + 9_000 } as const;
		expect(findHead(owned([{ ...first, isFirst: true }]), 0, start).progress).toBeCloseTo(0.4);
	});

	it("says goods are ready when only done jobs wait, and idle with none", () => {
		expect(findHead(owned([done("bread")]), bakery, start).line).toBe("Goods ready to collect");
		expect(findHead(owned([]), bakery, start)).toEqual({ good: null, line: "Idle", progress: 0 });
	});
});

describe("findPanelLine", () => {
	it("says the tier of the highest and the slots it has, from content", () => {
		expect(findPanelLine(0, 1)).toBe("Tier 1 of 3 · 2 slots");
		expect(findPanelLine(0, 3)).toBe("Tier 3 of 3 · 3 slots");
	});
});

describe("listSlots", () => {
	it("lists the jobs in order, then a free slot for each slot the tier has left", () => {
		const bake = owned([done("bread"), running("bread", start + 60_000)]);

		expect(listSlots(bake, bakery, start).map(({ state, label }) => [state, label])).toEqual([
			["done", "Bread, done"],
			["running", "Bread, running, 1 min left"],
		]);
		expect(listSlots(bake, bakery, start).map(({ caption }) => caption)).toEqual([
			"Ready",
			"1 min",
		]);
		expect(listSlots(owned([]), bakery, start).map(({ state }) => state)).toEqual(["free", "free"]);
	});

	it("marks a job behind a running one as waiting", () => {
		const bake = owned([running("bread", start + 60_000), running("bread", start + 360_000)]);

		expect(listSlots(bake, bakery, start)[1]).toMatchObject({
			state: "waiting",
			progress: 0,
			caption: "Next",
		});
	});
});

describe("findLoopCard", () => {
	const looping = {
		addOns: { loop: true, collector: false },
		enabled: { loop: true, collector: false },
	};

	it("counts the barn's goods while the looped recipe is the one running (#1055)", () => {
		const bake = owned([running("bread", start + 60_000)], { ...looping, loopRecipe: "bread" });
		const farm = farmWith(bake, { silo: { wheat: 2 } });

		expect(findLoopCard(farm, storageOf(farm), bakery)).toEqual({
			recipe: "bread",
			good: "bread",
			name: "Bread",
			needs: [{ good: "wheat", amount: 3, have: 2 }],
			isStopped: false,
		});
	});

	it("counts a picked recipe's queued inputs as still in the barn until it runs (#1055)", () => {
		const jobs = [running("cookies", start + 60_000), running("bread", start + 360_000)];
		const bake = owned(jobs, { ...looping, tier: 2, loopRecipe: "bread" });
		const farm = farmWith(bake, { silo: { wheat: 1 } });

		expect(findLoopCard(farm, storageOf(farm), bakery)?.needs).toEqual([
			{ good: "wheat", amount: 3, have: 4 },
		]);
	});

	it("greys when an input is short and no job of the looped recipe is queued, and is null while off", () => {
		const bake = owned([], { ...looping, loopRecipe: "bread" });
		const farm = farmWith(bake);
		const off = farmWith({ ...bake, enabled: noAddOns });

		expect(findLoopCard(farm, storageOf(farm), bakery)?.isStopped).toBe(true);
		expect(findLoopCard(off, storageOf(off), bakery)).toBeNull();
	});
});

describe("listRecipeCards", () => {
	it("shows the tier's recipes, and a higher tier's within 3 Levels with the Level to reach (#1055)", () => {
		const farm = farmWith(owned([]), { silo: { wheat: 9 } });
		const cards = listRecipeCards(farm, storageOf(farm), bakery, 5);

		expect(cards.map(({ recipe, state, reason, time }) => [recipe, state, reason, time])).toEqual([
			["bread", "open", null, "5 min"],
			["cookies", "locked", "Reach Level 8 to unlock", "8 min 20 s"],
		]);
		expect(cards.map(({ lock }) => lock)).toEqual([null, "Level 8"]);
		expect(listRecipeCards(farm, storageOf(farm), bakery, 8)[1]?.lock).toBe("Tier 2");
		expect(listRecipeCards(farm, storageOf(farm), bakery, 9).map(({ recipe }) => recipe)).toEqual([
			"bread",
			"cookies",
			"strawberryCake",
		]);
	});

	it("says why a recipe can't start, and marks the looped one", () => {
		const bake = owned([], {
			addOns: { loop: true, collector: false },
			enabled: { loop: true, collector: false },
			loopRecipe: "bread",
		});
		const farm = farmWith(bake);
		const [bread] = listRecipeCards(farm, storageOf(farm), bakery, 5);

		expect(bread).toMatchObject({ isLooped: true, state: "open" });
		const plain = farmWith(owned([]));
		expect(listRecipeCards(plain, storageOf(plain), bakery, 5)[0]).toMatchObject({
			state: "short",
			reason: "Needs 3 wheat from a plot.",
		});
	});
});

describe("listAddOns", () => {
	it("shows each add-on within 3 Levels: locked, to buy, then its switch (#1055)", () => {
		const farm = farmWith(owned([]), { coins: 500 });

		expect(
			listAddOns(farm, bakery, 3).map(({ addOn, state, reason }) => [addOn, state, reason]),
		).toEqual([["collector", "locked", "Reach Level 6 to unlock"]]);
		const bought = farmWith(
			owned([], { addOns: { loop: false, collector: true }, enabled: noAddOns }),
			{ coins: 0, xp: 145 },
		);
		expect(listAddOns(bought, bakery, 7).map(({ addOn, state }) => [addOn, state])).toEqual([
			["collector", "off"],
			["loop", "locked"],
		]);
	});

	it("stands the add-ons in the order they unlock, not content's, Auto Collect first (#1173)", () => {
		const farm = farmWith(owned([]), { coins: 500 });
		const order = listAddOns(farm, bakery, 10).map(({ addOn }) => addOn);
		const unlocks = order.map((addOn) => findUnlockLevel((row) => row.addOns.includes(addOn)));

		expect(order).toEqual(["collector", "loop"]);
		expect(Object.keys(currentContent.addOns)).toEqual(["loop", "collector"]);
		expect(unlocks).toEqual([6, 10]);
	});
});
