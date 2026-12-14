import { describe, expect, it } from "vitest";

import { findCountStepMs } from "../meters";

describe("findCountStepMs", () => {
	it("counts a small rise in about 0.9 s, and never faster than 16 ms a number (#1054)", () => {
		expect(findCountStepMs(18)).toBe(50);
		expect(findCountStepMs(120)).toBe(16);
		expect(120 * findCountStepMs(120)).toBeLessThanOrEqual(2000);
	});
});
