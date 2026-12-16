import { describe, expect, it } from "vitest";

import { createSim, sliceContent } from "../../index.js";
import type { Content, FarmState, Job, OwnedFacility, Refusal } from "../../index.js";
import { expectAccepted } from "./expectAccepted.js";
import { farmAt } from "./farmAt.js";
import { ownedFacility } from "./ownedFacility.js";
import { bakery, breadMs, feedMill, feedMs, startBread, startFeed } from "./sliceJobs.js";

// The add-on switches (#1144): content that sets `addOnSwitches` turns them on; the slice without
// it keeps the old rules (ADR-0006, section 8), which loop.test.ts and collector.test.ts cover.
const switched = { ...sliceContent, addOnSwitches: true } as const satisfies Content;
const sim = createSim(switched);
const oldSim = createSim(sliceContent);

const running = (recipe: string, readyAt: number): Job => ({ status: "running", recipe, readyAt });
const done = (recipe: string): Job => ({ status: "done", recipe });
const bought = { loop: true, collector: true } as const;
const allOn = { loop: true, collector: true } as const;
/** Bakery tier 2: 3 slots, at 800 per mille of the time. */
const tier2Bread = (breadMs * 800) / 1000;
const tier2Cookies = (500_000 * 800) / 1000;
const day = 24 * 60 * 60 * 1000;
const refused = (refusal: Refusal) => ({ ok: false, refusal });

/** A Level 5 farm with the feed mill and bakery as given, and `silo` and `barn`. */
function farmWith(
	mill: OwnedFacility | null,
	bake: OwnedFacility | null,
	silo: Record<string, number> = {},
	barn: Record<string, number> = {},
): FarmState {
	return { ...farmAt(5, 500), silo, barn, facilities: [mill, bake] };
}

describe("the add-on switches", () => {
	it("turn an add-on on when bought, and the Loop loops the recipe started last (#1144)", () => {
		const mill = ownedFacility([running("chickenFeed", feedMs)], { lastRecipe: "chickenFeed" });
		const farm = expectAccepted(
			sim.apply(
				farmWith(mill, null, { wheat: 4 }),
				{ type: "buyAddOn", facility: feedMill, addOn: "loop" },
				0,
			),
		);

		expect(farm.facilities[feedMill]).toMatchObject({
			enabled: { loop: true, collector: false },
			loopRecipe: "chickenFeed",
			jobs: [running("chickenFeed", feedMs), running("chickenFeed", 2 * feedMs)],
		});
	});

	it("stop the Loop's restart while it is off, and restart it when it is on again (#1144)", () => {
		const mill = ownedFacility([], {
			addOns: { loop: true, collector: true },
			enabled: { loop: false, collector: true },
			loopRecipe: "chickenFeed",
		});
		const setLoop = (isSwitchedOn: boolean) =>
			({ type: "setAddOn", facility: feedMill, addOn: "loop", on: isSwitchedOn }) as const;
		const off = sim.advance(farmWith(mill, null, { wheat: 8 }), 1_000);

		expect(off.facilities[feedMill]?.jobs).toEqual([]);

		const on = expectAccepted(sim.apply(off, setLoop(true), 1_000));

		expect(on.facilities[feedMill]?.enabled).toEqual({ loop: true, collector: true });
		expect(on.facilities[feedMill]?.jobs).toEqual([
			running("chickenFeed", 1_000 + feedMs),
			running("chickenFeed", 1_000 + 2 * feedMs),
		]);

		const offAgain = sim.advance(expectAccepted(sim.apply(on, setLoop(false), 1_000)), day);

		// Auto Collect moves the two jobs' goods, and the Loop, off, starts no more.
		expect(offAgain.facilities[feedMill]?.jobs).toEqual([]);
		expect(offAgain.silo).toEqual({ wheat: 4 });
	});

	it("leave Auto Collect's finished goods waiting while it is off, and move them once on (#1144)", () => {
		const mill = ownedFacility([running("chickenFeed", feedMs)], {
			addOns: { loop: false, collector: true },
			enabled: { loop: false, collector: false },
		});
		const waiting = sim.advance(farmWith(mill, null), 2 * feedMs);

		expect(waiting.facilities[feedMill]?.jobs).toEqual([done("chickenFeed")]);
		expect(waiting.barn).toEqual({});

		const on = { type: "setAddOn", facility: feedMill, addOn: "collector", on: true } as const;
		const moved = sim.advance(expectAccepted(sim.apply(waiting, on, 2 * feedMs)), 2 * feedMs + 1);

		expect(moved.facilities[feedMill]?.jobs).toEqual([]);
		expect(moved.barn).toEqual({ chickenFeed: 2 });
	});

	it("refuse a switch for an add-on the facility hasn't bought, or in content without switches", () => {
		const mill = ownedFacility();
		const action = { type: "setAddOn", facility: feedMill, addOn: "loop", on: false } as const;

		expect(sim.attempt(farmWith(mill, null), action, 0)).toMatchObject(
			refused({ kind: "notBought" }),
		);
		expect(oldSim.attempt(farmWith(mill, null), action, 0)).toMatchObject(
			refused({ kind: "unknown" }),
		);
	});
});

describe("picking the Loop's recipe", () => {
	const loopingBakery = (jobs: readonly Job[], recipe: string) =>
		ownedFacility(jobs, { tier: 2, addOns: bought, enabled: allOn, loopRecipe: recipe });
	const breadQueue = [
		running("bread", tier2Bread),
		running("bread", 2 * tier2Bread),
		running("bread", 3 * tier2Bread),
	];

	it("refunds the jobs not started, lets the running job finish, and loops the pick after it (#1144)", () => {
		const farm = farmWith(null, loopingBakery(breadQueue, "bread"), { wheat: 2 }, { egg: 2 });
		const picked = expectAccepted(
			sim.apply(farm, { type: "setLoop", facility: bakery, recipe: "cookies" }, 1_000),
		);

		// Two bread jobs refund 6 wheat; cookies takes 2 wheat and both eggs once, so one job follows.
		expect(picked.facilities[bakery]).toMatchObject({
			loopRecipe: "cookies",
			jobs: [running("bread", tier2Bread), running("cookies", tier2Bread + tier2Cookies)],
		});
		expect(picked.silo).toEqual({ wheat: 6 });
		expect(picked.barn).toEqual({});
	});

	it("takes a hand start while the Loop is on as a pick (#1144)", () => {
		const farm = farmWith(null, loopingBakery(breadQueue, "bread"), {}, { egg: 4 });
		const started = expectAccepted(
			sim.apply(farm, { type: "startJob", facility: bakery, recipe: "cookies" }, 0),
		);

		expect(started.facilities[bakery]).toMatchObject({
			loopRecipe: "cookies",
			jobs: [
				running("bread", tier2Bread),
				running("cookies", tier2Bread + tier2Cookies),
				running("cookies", tier2Bread + 2 * tier2Cookies),
			],
		});
		expect(started.silo).toEqual({ wheat: 2 });
	});

	it("starts a job by hand as before while the Loop is off (#1144)", () => {
		const bake = ownedFacility([], {
			tier: 2,
			addOns: bought,
			enabled: { loop: false, collector: true },
			loopRecipe: "bread",
		});
		const farm = expectAccepted(sim.apply(farmWith(null, bake, { wheat: 6 }), startBread, 0));

		expect(farm.facilities[bakery]?.jobs).toEqual([running("bread", tier2Bread)]);
		expect(farm.facilities[bakery]?.loopRecipe).toBe("bread");
	});

	it("is refused while the Loop is off, for a recipe above the tier, and when the refund doesn't fit", () => {
		const off = ownedFacility([], { addOns: bought, enabled: { loop: false, collector: true } });
		const pick = (recipe: string) => ({ type: "setLoop", facility: bakery, recipe }) as const;

		expect(sim.attempt(farmWith(null, off), pick("bread"), 0)).toMatchObject(
			refused({ kind: "off" }),
		);
		const tier1 = ownedFacility([], { addOns: bought, enabled: allOn });
		expect(sim.attempt(farmWith(null, tier1), pick("cookies"), 0)).toMatchObject(
			refused({ kind: "tier", tier: 2 }),
		);
		const fullSilo = farmWith(null, loopingBakery(breadQueue, "bread"), { wheat: 48 });
		expect(sim.attempt(fullSilo, pick("cookies"), 0)).toMatchObject(
			refused({ kind: "room", store: "silo", short: 1 }),
		);
	});

	it("is refused for a facility with no Loop, and in content without switches", () => {
		const pick = { type: "setLoop", facility: bakery, recipe: "bread" } as const;
		const noLoop = farmWith(null, ownedFacility([], { addOns: { loop: false, collector: true } }));
		const withLoop = farmWith(null, ownedFacility([], { addOns: bought }));

		expect(sim.attempt(noLoop, pick, 0)).toMatchObject(refused({ kind: "notBought" }));
		expect(oldSim.attempt(withLoop, pick, 0)).toMatchObject(refused({ kind: "unknown" }));
	});

	it("throws for a queued job whose recipe isn't in content, a broken farm (D15)", () => {
		const broken = [running("bread", tier2Bread), running("pie", 2 * tier2Bread)];
		const farm = farmWith(null, loopingBakery(broken, "bread"));
		const pick = { type: "setLoop", facility: bakery, recipe: "cookies" } as const;

		expect(() => sim.apply(farm, pick, 0)).toThrow(
			"The bakery has a job of pie, which isn't in content.",
		);
	});

	it("keeps the old rules in content without switches: a hand start queues behind the Loop", () => {
		const mill = ownedFacility([], { addOns: { loop: true, collector: false } });
		const farm = expectAccepted(oldSim.apply(farmWith(mill, null, { wheat: 4 }), startFeed, 0));

		expect(farm.facilities[feedMill]).not.toHaveProperty("loopRecipe");
		expect(farm.facilities[feedMill]?.jobs).toHaveLength(2);
	});
});
