import { describe, expect, it } from "vitest";

import { readConfig } from "../index";
import { makeEnv, testSupabase } from "./env";

describe("readConfig", () => {
	it("reads the database URL and the Supabase settings from the environment", () => {
		const config = readConfig(makeEnv("postgresql://db.test/farm"));

		expect(config).toEqual({
			databaseUrl: "postgresql://db.test/farm",
			supabaseUrl: "http://supabase.test",
			supabasePublishableKey: "publishable-key-for-tests",
			metricsEnabled: false,
			actionsPerSecond: 10,
		});
	});

	describe("the per-farm rate limit (T7, #871)", () => {
		it("is 10 actions per second when RATE_LIMIT_ACTIONS_PER_SECOND is unset or empty", () => {
			const base = makeEnv("postgresql://db.test/farm");

			expect(readConfig(base).actionsPerSecond).toBe(10);
			expect(readConfig(makeEnvWithLimit("")).actionsPerSecond).toBe(10);
		});

		it.each([
			["1", 1],
			["11", 11],
		])("reads RATE_LIMIT_ACTIONS_PER_SECOND=%j as %i", (value, limit) => {
			expect(readConfig(makeEnvWithLimit(value)).actionsPerSecond).toBe(limit);
		});

		it.each([["0"], ["-1"], ["10.5"], ["1e3"], [" 10"], ["ten"], ["9007199254740993"]])(
			"refuses RATE_LIMIT_ACTIONS_PER_SECOND=%j with a config error that names it",
			(value) => {
				expect(() => readConfig(makeEnvWithLimit(value))).toThrow(/RATE_LIMIT_ACTIONS_PER_SECOND/);
			},
		);
	});

	it.each([
		["true", true],
		["1", false],
	])("reads METRICS_ENABLED=%j as metrics %s (#966): on only for exactly true", (value, isOn) => {
		const env = { ...makeEnv("postgresql://db.test/farm"), ["METRICS_ENABLED"]: value };

		expect(readConfig(env).metricsEnabled).toBe(isOn);
	});

	it("throws a config error that names a missing variable", () => {
		expect(() => readConfig({})).toThrow(/DATABASE_URL/);
	});

	it("treats an empty variable as missing", () => {
		expect(() => readConfig(makeEnv(""))).toThrow(/DATABASE_URL/);
	});

	it.each([["SUPABASE_URL"], ["SUPABASE_PUBLISHABLE_KEY"]])("requires %s", (name) => {
		const env = { ...makeEnv("postgresql://db.test/farm"), [name]: "" };

		expect(() => readConfig(env)).toThrow(name);
	});

	it("drops a trailing slash from the Supabase URL, so the token issuer it implies matches", () => {
		const env = makeEnv("postgresql://db.test/farm", {
			...testSupabase,
			url: "http://supabase.test/",
		});

		expect(readConfig(env).supabaseUrl).toBe("http://supabase.test");
	});

	it("refuses a Supabase URL that isn't a URL, without echoing the value", () => {
		const env = makeEnv("postgresql://db.test/farm", {
			...testSupabase,
			url: "not a url secret-ish",
		});

		expect(() => readConfig(env)).toThrow(/SUPABASE_URL/);
		expect(() => readConfig(env)).not.toThrow(/secret-ish/);
	});
});

function makeEnvWithLimit(value: string) {
	return { ...makeEnv("postgresql://db.test/farm"), ["RATE_LIMIT_ACTIONS_PER_SECOND"]: value };
}
