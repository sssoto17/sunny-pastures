import { describe, expect, it } from "vitest";

import { createSim, sliceContent } from "../../index.js";
import type { Content, FarmState, Job, OwnedFacility, Refusal } from "../../index.js";
import { expectAccepted } from "./expectAccepted.js";
import { farmAt } from "./farmAt.js";
import { ownedFacility } from "./ownedFacility.js";
import { feedMill, feedMs } from "./sliceJobs.js";

// The add-on switches (#1144): content that sets `addOnSwitches` turns them on; the slice without
// it keeps the old rules (ADR-0006, section 8), which loop.test.ts and collector.test.ts cover.
const switched = { ...sliceContent, addOnSwitches: true } as const satisfies Content;
const sim = createSim(switched);
const oldSim = createSim(sliceContent);

const running = (recipe: string, readyAt: number): Job => ({ status: "running", recipe, readyAt });
const done = (recipe: string): Job => ({ status: "done", recipe });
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
	it("turn an add-on on when bought (#1144)", () => {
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
			jobs: [running("chickenFeed", feedMs), running("chickenFeed", 2 * feedMs)],
		});
	});

	it("stop the Loop's restart while it is off, and restart it when it is on again (#1144)", () => {
		const mill = ownedFacility([], {
			addOns: { loop: true, collector: true },
			enabled: { loop: false, collector: true },
			lastRecipe: "chickenFeed",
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
