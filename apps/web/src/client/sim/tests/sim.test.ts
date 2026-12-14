import { describe, expect, it } from "vitest";

import { newEnvelope } from "@/client/store/tests/fakeApi";

import { checkAction } from "../index";

const farm = newEnvelope(1_000_000).state;

describe("checkAction", () => {
	it("says an action the sim takes can apply", () => {
		const tried = checkAction(farm, { type: "plant", plot: 0, crop: "wheat" });
		expect(tried.ok).toBe(true);
	});

	it("gives the farm the action would leave, so a run of them chains (#1091)", () => {
		const tried = checkAction(farm, { type: "plant", plot: 0, crop: "wheat" });
		if (!tried.ok) throw new Error("Planting wheat should apply.");

		expect(tried.state.plots[0]?.status).toBe("growing");
		expect(tried.state.coins).toBe(farm.coins - 2);
	});

	it("gives the sim's own refusal for an action it refuses", () => {
		expect(checkAction(farm, { type: "harvest", plot: 0 })).toEqual({
			ok: false,
			refusal: { kind: "notReady" },
		});
		expect(checkAction({ ...farm, coins: 0 }, { type: "plant", plot: 1, crop: "wheat" })).toEqual({
			ok: false,
			refusal: { kind: "coins", short: 2 },
		});
	});

	it("leaves the farm it checks unchanged", () => {
		const before = JSON.stringify(farm);
		checkAction(farm, { type: "plant", plot: 0, crop: "wheat" });
		expect(JSON.stringify(farm)).toBe(before);
	});
});
