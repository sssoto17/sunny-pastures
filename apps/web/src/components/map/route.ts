import { mulberry32 } from "@sunny-pastures/sim";

// A pen animal's route (#1321; ADR-0010, section 6c): a fixed loop of rests and walks inside its
// pen's walkable area, made from a seed, so it is data the tests read and CSS keyframes play. Pure:
// the same seed gives the same route. Cosmetic, so it is no part of the sim.

/** A point in px, in any one box. */
interface Point {
	readonly x: number;
	readonly y: number;
}

/** One rest or walk. It ends where and when the next leg starts, the last at the first's start. */
export interface RouteLeg extends Point {
	/** When it starts, in ms into the loop. */
	readonly at: number;
	readonly pose: "idle" | "eat" | "walk";
	/** Faces left. A rest keeps the way the walk before it faced. */
	readonly isFlipped: boolean;
}

export interface Route {
	/** The loop's length, in ms. */
	readonly duration: number;
	readonly legs: readonly RouteLeg[];
}

export interface RoutePlan {
	readonly seed: number;
	/** Where the loop starts and ends, inside one of `areas`. */
	readonly start: Point;
	/**
	 * Convex areas' corners, clockwise on screen, so a straight walk between two points in one never
	 * leaves it. The route keeps to the first that holds `start`; it throws when none does.
	 */
	readonly areas: readonly (readonly Point[])[];
	/** How far it walks while its walk sheet plays once, in px. */
	readonly stride: number;
	/** One play of a sheet, in ms. */
	readonly loopTime: number;
}

/** A loop is at least this long, so its repeat isn't noticed. */
const shortestLoop = 60_000;

/** The route of `plan`: a rest then a walk, until the loop is long enough and the last walk leads home. */
export function findRoute({ seed, start, areas, stride, loopTime }: RoutePlan): Route {
	const area = areas.find((each) => isInside(each, start));
	if (area === undefined) throw new Error("The route starts outside every walkable area.");

	const next = createRandom(seed);
	const legs: RouteLeg[] = [];
	let at = 0;
	let from = start;
	let isFlipped = false;
	do {
		const pose = next() < 0.35 ? "eat" : "idle";
		legs.push({ ...from, at, pose, isFlipped });
		// 2 to 5 whole plays, so it leaves its mouthful where it began it.
		at += loopTime * (2 + Math.floor(next() * 4));
		const to = at < shortestLoop ? pickFarPoint(area, from, next) : start;
		isFlipped = to.x < from.x;
		legs.push({ ...from, at, pose: "walk", isFlipped });
		at += Math.round((findDistance(from, to) / stride) * loopTime);
		from = to;
	} while (from !== start);
	// The first rest follows the walk home, as every loop but the first plays it.
	return { duration: at, legs: legs.map((leg, i) => (i === 0 ? { ...leg, isFlipped } : leg)) };
}

/** The farthest from `from` of three random points, so few walks are only a step or two. */
function pickFarPoint(area: readonly Point[], from: Point, next: () => number): Point {
	const points = [0, 1, 2].map(() => pickPoint(area, next));
	return points.reduce((far, each) =>
		findDistance(from, each) > findDistance(from, far) ? each : far,
	);
}

/** A random point in `area`: its corners' mean, each weighed at random, which is never outside it. */
function pickPoint(area: readonly Point[], next: () => number): Point {
	const weights = area.map(() => -Math.log(1 - next()));
	const total = weights.reduce((sum, each) => sum + each, 0);
	const mean = (axis: "x" | "y") =>
		area.reduce((sum, corner, i) => sum + (corner[axis] * (weights[i] ?? 0)) / total, 0);
	return { x: mean("x"), y: mean("y") };
}

/** On the inner side of every edge of a convex `area`, its corners clockwise on screen. */
function isInside(area: readonly Point[], { x, y }: Point): boolean {
	return area.every((a, i) => {
		const b = area[(i + 1) % area.length] ?? a;
		return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0;
	});
}

function findDistance(a: Point, b: Point): number {
	return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Numbers in [0, 1) from `seed`, by the sim's own generator but no stream of the farm's. */
function createRandom(seed: number): () => number {
	let state = seed;
	return () => {
		const { next, value } = mulberry32(state);
		state = next;
		return value / 2 ** 32;
	};
}
