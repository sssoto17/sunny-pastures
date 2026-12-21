import { describe, expect, it } from "vitest";

import type { FarmState, OwnedFacility, OwnedPen } from "@sunny-pastures/sim";

import { newEnvelope } from "@/client/store/tests/fakeApi";

import { findFeedCue, findPenHead, listAnimals } from "../view";

const start = 1_000_000;
/** An egg takes 180 s. */
const eggMs = 180_000;
const hungry = { status: "idle" } as const;
const laying = (readyAt: number) => ({ status: "producing", readyAt }) as const;
const mill = (): OwnedFacility => ({
	tier: 1,
	jobs: [],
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

	it("shows nothing when every animal is fed, or before the pen is bought", () => {
		const fed = farmWith(penOf([laying(start + 1000)]), { barn: { chickenFeed: 4 } });
		expect(findFeedCue(fed, 0)).toEqual({ state: "none" });
		expect(findFeedCue(fed, 1)).toEqual({ state: "none" });
	});
});

describe("listAnimals", () => {
	it("names each animal for what a press does, and the fed ones by their time left", () => {
		const pen = penOf([laying(start + 80_000), hungry]);
		const feed = listAnimals(pen, 0, { state: "feed", inBarn: 2 }, start);
		expect(feed).toEqual([
			{ slot: 0, isHungry: false, label: "Chicken 1: laying, 1 min 20 s left" },
			{
				slot: 1,
				isHungry: true,
				label: "Chicken 2: hungry. Tap to feed, or drag across the chickens to feed each",
			},
		]);
		const short = listAnimals(pen, 0, { state: "short" }, start);
		expect(short[1]?.label).toBe("Chicken 2: hungry, no chicken feed left: go to the feed mill");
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
