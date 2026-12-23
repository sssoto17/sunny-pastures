import { describe, expect, it } from "vitest";

import { currentContent, type FarmState, type Job, type OwnedPen } from "@sunny-pastures/sim";

import { clientSim } from "../../sim";
import { findHintStep, hasFed } from "../hint";
import { createFarmStore, selectHintStep } from "../index";
import { createFakeApi, newEnvelope } from "./fakeApi";

const start = 1_000_000;
const farm = newEnvelope(start).state;

const empty = { status: "empty" } as const;
const growing = { status: "growing", crop: "wheat", readyAt: start + 60_000 } as const;
const ready = { status: "ready", crop: "wheat" } as const;

/** The farm with `first` as its first plots and `rest` on every other. */
function withPlots(first: readonly FarmState["plots"][number][], rest: FarmState["plots"][number]) {
	return { ...farm, plots: farm.plots.map((_, index) => first[index] ?? rest) };
}

/** The farm after buying building `type` 0, with the Level and coins that allow it. */
function withBought(type: "buyFacility" | "buyPen"): FarmState {
	const rich = { ...farm, xp: currentContent.levels[1].xp, coins: 1000 };
	const action =
		type === "buyFacility" ? ({ type, facility: 0 } as const) : ({ type, pen: 0 } as const);
	const result = clientSim.attempt(rich, action, start);
	if (!result.ok) throw new Error(result.reason);

	return result.state;
}

describe("findHintStep (#1294's Resolution)", () => {
	it("plants while a plot is empty and nothing grows", () => {
		expect(findHintStep(farm, 1, 0)).toBe("plant");
	});

	it("plants more while a plot is empty and another grows", () => {
		expect(findHintStep(withPlots([growing], empty), 1, 0)).toBe("more");
	});

	it("waits while every plot grows", () => {
		expect(findHintStep(withPlots([], growing), 1, 0)).toBe("wait");
	});

	it("harvests a ripe plot before planting or waiting", () => {
		expect(findHintStep(withPlots([ready, growing], empty), 1, 0)).toBe("harvest");
		expect(findHintStep(withPlots([ready], growing), 1, 0)).toBe("harvest");
	});

	it("delivers an order before anything on the field", () => {
		expect(findHintStep(withPlots([ready, growing], empty), 1, 1)).toBe("deliver");
	});

	it("buys the first building at Level 2, before an order that can go", () => {
		expect(findHintStep(farm, 2, 0)).toBe("buy");
		expect(findHintStep(withPlots([ready], growing), 2, 3)).toBe("buy");
	});

	it("leads from the mill to the first animal fed, by the farm alone (#1439)", () => {
		const pen = withBought("buyPen").pens;
		const mill = withBought("buyFacility");
		const at = (changes: Partial<FarmState>, jobs: readonly Job[] = []) =>
			findHintStep(
				{
					...mill,
					facilities: mill.facilities.map((owned) => (owned === null ? null : { ...owned, jobs })),
					...changes,
				},
				2,
				3,
			);
		const running = { status: "running", recipe: "chickenFeed", readyAt: start + 60_000 } as const;
		const done = { status: "done", recipe: "chickenFeed" } as const;

		expect(at({ silo: { wheat: 2 } })).toBe("make");
		// Short of wheat, it leads over the field first.
		expect(at({ silo: { wheat: 1 } })).toBe("plant");
		expect(at({ silo: {}, plots: withPlots([], ready).plots })).toBe("harvest");
		expect(at({}, [running])).toBe("buyPen");
		expect(at({ barn: { chickenFeed: 2 } })).toBe("buyPen");
		expect(at({ pens: pen }, [running])).toBe("cook");
		expect(at({ pens: pen }, [done, running])).toBe("collect");
		expect(at({ pens: pen, barn: { chickenFeed: 2 } })).toBe("feed");
	});

	it("still leads to the mill when the pen was bought first (#1439)", () => {
		expect(findHintStep(withBought("buyPen"), 2, 0)).toBe("buy");
	});

	it("is over once an animal has eaten, while the farm shows it (#1439)", () => {
		const farmWithPen = withBought("buyPen");
		const [pen] = farmWithPen.pens;
		if (pen === null || pen === undefined) throw new Error("The pen wasn't bought.");
		const producing = { status: "producing", readyAt: start + 1_000 } as const;
		const fed = (changes: Partial<OwnedPen>, barn = {}) =>
			hasFed({ ...farmWithPen, barn, pens: [{ ...pen, ...changes }, null] });

		expect(hasFed(farmWithPen)).toBe(false);
		expect(fed({ animals: [{ status: "idle" }, producing] })).toBe(true);
		expect(fed({ products: 1 })).toBe(true);
		expect(fed({}, { egg: 1 })).toBe(true);
		expect(findHintStep({ ...farmWithPen, barn: { egg: 1 } }, 2, 0)).toBeNull();
	});

	it("is over above Level 2, even with nothing bought", () => {
		expect(findHintStep(farm, 3, 1)).toBeNull();
	});
});

describe("selectHintStep (#1439)", () => {
	it("is null until the farm loads, then the loaded farm's step, so a reload keeps it", async () => {
		const fake = createFakeApi();
		const store = createFarmStore({ api: fake.api });
		expect(selectHintStep(store.getState())).toBeNull();

		const loading = store.getState().load();
		const later = { status: "growing", crop: "wheat", readyAt: Date.now() + 60_000 } as const;
		const envelope = newEnvelope(Date.now());
		const planted = { ...envelope.state, plots: envelope.state.plots.map(() => later) };
		await fake.loads[0]?.answer({ ok: true, farm: { ...envelope, state: planted } });
		await loading;

		expect(selectHintStep(store.getState())).toBe("wait");
		store.getState().stop();
	});
});
