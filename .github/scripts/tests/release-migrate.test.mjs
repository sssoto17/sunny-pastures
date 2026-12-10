// release-migrate.yml is staging-migrate.yml for production (#984; ADR-0002, "Release gate", D5):
// the same steps, CLI action and masking, with only the trigger, the environment, the concurrency
// group and the words that name the target changed. A fix to one that misses the other fails here.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { yamlValue } from "./gh-expr.mjs";
import { stripComments } from "./workflow-step.mjs";

const read = (f) => readFileSync(new URL(`../../workflows/${f}`, import.meta.url), "utf8");
const STAGING = read("staging-migrate.yml");
const RELEASE = read("release-migrate.yml");

// Every difference allowed, as [staging's text, production's text], applied in this order.
const CHANGES = [
	["name: staging\n", "name: release\n"],
	["branches: [main]", "branches: [release]"],
	["group: staging-migrate", "group: release-migrate"],
	["name: staging / migrate", "name: release / migrate"],
	["environment: staging", "environment: production"],
	[/\bstaging\b/g, "production"],
	[/\bStaging\b/g, "Production"],
];

describe("release-migrate.yml", () => {
	it("is staging-migrate.yml with only the trigger, environment, group and target's name changed", () => {
		const expected = CHANGES.reduce((text, [from, to]) => text.replaceAll(from, to), STAGING);
		expect(stripComments(RELEASE)).toBe(stripComments(expected));
	});

	it("runs on a push to release, in the production environment", () => {
		expect(yamlValue(RELEASE, "branches", { indent: 4 })).toBe("[release]");
		expect(yamlValue(RELEASE, "environment", { indent: 4 })).toBe("production");
		expect(yamlValue(RELEASE, "name", { indent: 4 })).toBe("release / migrate");
	});

	it("is never cancelled, in a group of its own", () => {
		expect(yamlValue(RELEASE, "group", { indent: 2 })).toBe("release-migrate");
		expect(yamlValue(RELEASE, "cancel-in-progress", { indent: 2 })).toBe("false");
	});

	// Production holds only SUPABASE_DB_URL (D5): the account-wide token never reaches CI (#64).
	it("reads no SUPABASE_ACCESS_TOKEN and no other secret", () => {
		const code = stripComments(RELEASE);
		expect(code).not.toContain("SUPABASE_ACCESS_TOKEN");
		expect([...new Set(code.match(/secrets\.\w+/g))]).toEqual(["secrets.SUPABASE_DB_URL"]);
	});
});
