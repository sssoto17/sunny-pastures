import { defineConfig } from "vitest/config";

import base from "./vitest.config.mts";

// The config Stryker runs (stryker.config.mjs; #587): the root config with one project, the
// packages/sim tests. Stryker's dry run starts every test in the config, and the root's `db` project
// needs the local Supabase stack, which `ci / mutation` doesn't have. The sim's tests are the ones
// that kill the sim's mutants, so nothing is lost. Alias, `provide` and coverage options are the root's.
export default defineConfig({
	...base,
	test: {
		...base.test,
		projects: [
			{
				test: {
					name: "sim",
					include: ["packages/sim/src/**/*.test.ts"],
					// As the root's `unit` project has it (#1448).
					globalSetup: [".github/scripts/base-versions.mjs"],
				},
			},
		],
	},
});
