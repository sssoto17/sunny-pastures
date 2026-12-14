import { describe, expect, it } from "vitest";

import { newEnvelope } from "@/client/store/tests/fakeApi";

import { checkAction } from "../index";

const farm = newEnvelope(1_000_000).state;

describe("checkAction", () => {
	it("says an action the sim takes can apply", () => {
		expect(checkAction(farm, { type: "plant", plot: 0, crop: "wheat" })).toEqual({ ok: true });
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
