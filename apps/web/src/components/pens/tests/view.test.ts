import { describe, expect, it } from "vitest";

import type { FarmState, Job, OwnedFacility, OwnedPen } from "@sunny-pastures/sim";

import { newEnvelope } from "@/client/store/tests/fakeApi";

import {
	findAnimalSprite,
	findFedSlot,
	findFeedChain,
	findFeedCue,
	findPenHead,
	labelAnimal,
	listAnimals,
	placeFed,
	selectFeedCue,
} from "../view";

const start = 1_000_000;
/** An egg takes 180 s. */
const eggMs = 180_000;
const hungry = { status: "idle" } as const;
const laying = (readyAt: number) => ({ status: "producing", readyAt }) as const;
const mill = (jobs: readonly Job[] = []): OwnedFacility => ({
	tier: 1,
	jobs,
	lastRecipe: null,
	addOns: { loop: false, collector: false },
});

function penOf(animals: OwnedPen["animals"], more: Partial<OwnedPen> = {}): OwnedPen {
	return { trough: 0, animals, products: 0, ...more };
}

/** A farm with the chicken pen `pen` and the feed mill bought, `changes` over a new farm. */
function farmWith(pen: OwnedPen, changes: Partial<FarmState> = {}): FarmState {
	const farm = newEnvelope(start).state;
	return {
		...farm,
		pens: [pen, null],
		facilities: [mill(), null, null],
		silo: { wheat: 8 },
		...changes,
	};
}

describe("findFeedCue", () => {
	it("feeds while an animal is hungry and the barn holds feed, with the barn's count", () => {
		const farm = farmWith(penOf([hungry, hungry]), { barn: { chickenFeed: 4 } });
		expect(findFeedCue(farm, 0)).toEqual({ state: "feed", inBarn: 4 });
	});

	it("is short when an animal is hungry and the barn holds none", () => {
		expect(findFeedCue(farmWith(penOf([hungry])), 0)).toEqual({ state: "short" });
	});

	it("fills a larger trough once every animal has eaten, until it is full or the barn is empty", () => {
		const trough = (stored: number, barn = 4) =>
			farmWith(penOf([laying(start + 1000)], { trough: stored, troughCapacity: 2 }), {
				barn: { chickenFeed: barn },
			});
		expect(findFeedCue(trough(1), 0)).toEqual({ state: "fill", inBarn: 4 });
		expect(findFeedCue(trough(2), 0)).toEqual({ state: "none" });
		expect(findFeedCue(trough(1, 0), 0)).toEqual({ state: "none" });
	});

	it("shows nothing when every animal is fed, or before the pen is bought", () => {
		const fed = farmWith(penOf([laying(start + 1000)]), { barn: { chickenFeed: 4 } });
		expect(findFeedCue(fed, 0)).toEqual({ state: "none" });
		expect(findFeedCue(fed, 1)).toEqual({ state: "none" });
	});
});

describe("listAnimals", () => {
	it("names each animal for what a press does, and the fed ones by their time left", () => {
		const pen = penOf([laying(start + 80_000), hungry]);
		const feed = listAnimals(pen, 0, { state: "feed", inBarn: 2 });
		expect(feed).toEqual([
			{ slot: 0, isHungry: false, readyAt: start + 80_000, label: null },
			{
				slot: 1,
				isHungry: true,
				readyAt: null,
				label: "Chicken 2: hungry. Tap to feed, or drag across the chickens to feed each",
			},
		]);
		expect(feed.map((look) => labelAnimal(look, 0, start))[0]).toBe(
			"Chicken 1: laying, 1 min 20 s left",
		);
		const short = listAnimals(pen, 0, { state: "short" });
		expect(short[1]?.label).toBe("Chicken 2: hungry, no chicken feed left: open the chicken pen");
	});

	it("selects the same cue while the farm stays the same, and a new one when it changes", () => {
		const select = selectFeedCue(0);
		const farm = farmWith(penOf([hungry]), { barn: { chickenFeed: 2 } });
		const cue = select(farm);
		expect(cue).toEqual({ state: "feed", inBarn: 2 });
		expect(select(farm)).toBe(cue);
		expect(select({ ...farm, barn: {} })).toEqual({ state: "short" });
		expect(select(null)).toEqual({ state: "none" });
	});
});

describe("findPenHead", () => {
	it("shows the soonest egg with its ring and time left", () => {
		const pen = penOf([laying(start + eggMs), laying(start + eggMs / 4), hungry]);
		expect(findPenHead(pen, 0, start)).toEqual({
			good: "egg",
			line: "Laying · next in 45 s",
			progress: 0.75,
		});
	});

	it("says no eggs are on the way, or that eggs wait, with no badge", () => {
		expect(findPenHead(penOf([hungry]), 0, start)).toEqual({
			good: null,
			line: "No eggs on the way",
			progress: 0,
		});
		expect(findPenHead(penOf([hungry], { products: 2 }), 0, start).line).toBe(
			"Eggs ready to collect",
		);
	});

	it("says what the cows do", () => {
		const cows = penOf([laying(start + 30_000)]);
		expect(findPenHead(cows, 1, start).line).toBe("Making milk · next in 30 s");
	});
});

describe("the animals' places (#1263)", () => {
	it("finds the slot a feed fed: idle before, producing after", () => {
		const before = penOf([laying(start + 1), hungry, hungry]);
		expect(findFedSlot(before, penOf([laying(start + 1), laying(start + eggMs), hungry]))).toBe(1);
		// The trough filled and no one ate.
		expect(findFedSlot(penOf([laying(start + 1)]), penOf([laying(start + 1)], { trough: 1 }))).toBe(
			null,
		);
	});

	it("swaps the pressed animal's spot with the one the sim fed", () => {
		expect(placeFed([0, 1, 2], 2, 0)).toEqual([2, 1, 0]);
		expect(placeFed([2, 1, 0], 1, 1)).toEqual([2, 1, 0]);
		expect(placeFed([0, 1], 5, 0)).toEqual([0, 1]);
	});

	it("draws each pen's own animal", () => {
		expect(findAnimalSprite(0)).toBe("chicken");
		expect(findAnimalSprite(1)).toBe("cow");
	});
});

describe("findFeedChain", () => {
	const labels = (farm: FarmState) =>
		findFeedChain(farm, 0, start)?.stops.map((stop) => [stop.label, stop.isHeld, stop.count]);

	it("rings the feed, Feed!, while it waits in the barn for a hungry chicken", () => {
		const farm = farmWith(penOf([laying(start + 1000), hungry]), { barn: { chickenFeed: 3 } });
		expect(labels(farm)).toEqual([
			["Wheat", false, 8],
			["Feed mill", false, null],
			["Feed!", true, 3],
		]);
		expect(findFeedChain(farm, 0, start)).toMatchObject({ facility: 0, call: null });
	});

	it("rings nothing while every chicken is fed", () => {
		const farm = farmWith(penOf([laying(start + 1000)]), { barn: { chickenFeed: 3 } });
		expect(labels(farm)?.map(([label, isHeld]) => [label, isHeld])).toEqual([
			["Wheat", false],
			["Feed mill", false],
			["Chicken feed", false],
		]);
	});

	it("rings the mill and calls for feed when the barn holds none", () => {
		const farm = farmWith(penOf([hungry]));
		expect(labels(farm)?.[1]).toEqual(["Make feed", true, null]);
		expect(findFeedChain(farm, 0, start)?.call).toBe("Make chicken feed");
	});

	it("rings the wheat when the mill can't start for want of it", () => {
		const farm = farmWith(penOf([hungry]), { silo: { wheat: 1 } });
		expect(labels(farm)?.[0]).toEqual(["Need 2", true, 1]);
		expect(findFeedChain(farm, 0, start)?.call).toBe("Make chicken feed");
	});

	it("names the feed on its way, and the feed ready at the mill", () => {
		const coming = farmWith(penOf([hungry]), {
			facilities: [mill([{ status: "running", recipe: "chickenFeed", readyAt: start + 46_000 }])],
		});
		expect(labels(coming)?.map(([label, isHeld]) => [label, isHeld])).toEqual([
			["Wheat", false],
			["Ready in 46 s", false],
			["Chicken feed", false],
		]);
		expect(findFeedChain(coming, 0, start)?.call).toBe("2 ready in 46 s");
		const ready = farmWith(penOf([hungry]), {
			facilities: [mill([{ status: "done", recipe: "chickenFeed" }])],
		});
		expect(findFeedChain(ready, 0, start)?.call).toBe("2 ready at the feed mill");
	});

	it("asks to buy the mill before it is bought", () => {
		const farm = farmWith(penOf([hungry]), { facilities: [null, null, null] });
		expect(labels(farm)?.[1]).toEqual(["Buy the mill", true, null]);
		expect(findFeedChain(farm, 0, start)?.call).toBe("Buy the feed mill");
	});

	it("has no chain before the pen is bought", () => {
		expect(findFeedChain(farmWith(penOf([hungry])), 1, start)).toBeNull();
	});
});
