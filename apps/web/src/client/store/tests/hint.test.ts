import { describe, expect, it } from "vitest";

import { currentContent, type FarmState } from "@sunny-pastures/sim";

import { clientSim } from "../../sim";
import { findHintStep } from "../hint";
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

	it("is over for good once a facility or a pen is bought, at any Level", () => {
		for (const bought of [withBought("buyFacility"), withBought("buyPen")]) {
			expect(findHintStep(bought, 1, 1)).toBeNull();
			expect(findHintStep(bought, 2, 0)).toBeNull();
		}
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
