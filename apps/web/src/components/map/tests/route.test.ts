import { describe, expect, it } from "vitest";

import { findRoute, type RouteLeg } from "../route";

const area = [
	{ x: 0, y: 0 },
	{ x: 100, y: 0 },
	{ x: 80, y: 40 },
	{ x: 20, y: 40 },
];
/** Holds the start too, so the route must keep to the first. */
const wide = [
	{ x: -500, y: -500 },
	{ x: 500, y: -500 },
	{ x: 500, y: 500 },
	{ x: -500, y: 500 },
];
/** Doesn't hold the start, so the route must pass it over. */
const elsewhere = wide.map(({ x, y }) => ({ x: x + 1000, y }));
const start = { x: 50, y: 20 };
const plan = { start, areas: [elsewhere, area, wide], stride: 12, loopTime: 1500 };
const seeds = Array.from({ length: 50 }, (_, seed) => seed);
const routeOf = (seed: number) => findRoute({ seed, ...plan });

/** Each leg with where and when it ends: at the next leg's start, the last at the loop's. */
function readLegs(seed: number) {
	const { legs, duration } = routeOf(seed);
	return legs.map((leg, i) => {
		const next: RouteLeg | undefined = legs[i + 1] ?? legs[0];
		if (next === undefined) throw new Error("The route is empty.");

		return { ...leg, to: next, ms: (legs[i + 1]?.at ?? duration) - leg.at };
	});
}

describe("findRoute (#1321)", () => {
	it("keeps every point inside the first walkable area that holds its start", () => {
		for (const { x, y } of seeds.flatMap((seed) => routeOf(seed).legs)) {
			// The trapezium's four sides; a straight walk between two points inside it stays inside.
			expect(y).toBeGreaterThanOrEqual(0);
			expect(y).toBeLessThanOrEqual(40);
			expect(x).toBeGreaterThanOrEqual(y / 2);
			expect(x).toBeLessThanOrEqual(100 - y / 2);
		}
	});

	it("starts and ends a loop of a minute or more on its start, resting and walking by turns", () => {
		for (const seed of seeds) {
			const legs = readLegs(seed);
			expect(routeOf(seed).duration).toBeGreaterThanOrEqual(60_000);
			expect(legs[0]).toMatchObject({ ...start, at: 0 });
			// Its last leg walks home: a leg ends where the next one, or the loop, starts.
			expect(legs.length % 2).toBe(0);
			for (const [i, leg] of legs.entries()) expect(leg.pose === "walk").toBe(i % 2 === 1);
		}
	});

	it("walks a stride a sheet loop facing where it goes, and rests in place for whole sheet loops", () => {
		for (const { pose, x, y, to, ms, isFlipped } of seeds.flatMap(readLegs)) {
			const distance = Math.hypot(to.x - x, to.y - y);
			if (pose === "walk") {
				expect(Math.abs(ms - (distance / 12) * 1500)).toBeLessThanOrEqual(1);
				expect(isFlipped).toBe(to.x < x);
			} else {
				expect([distance, ms % 1500]).toEqual([0, 0]);
			}
		}
	});

	it("refuses a start outside every area", () => {
		expect(() => findRoute({ seed: 1, ...plan, areas: [elsewhere] })).toThrow("outside every");
	});

	it("gives the same route for the same seed, and another for another", () => {
		expect(routeOf(7)).toEqual(routeOf(7));
		expect(routeOf(7)).not.toEqual(routeOf(8));
	});

	it("both idles and eats as it rests", () => {
		const poses = new Set(seeds.flatMap((seed) => routeOf(seed).legs.map((leg) => leg.pose)));
		expect(poses).toEqual(new Set(["idle", "eat", "walk"]));
	});
});
