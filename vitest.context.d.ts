// The values vitest.config.mts provides to tests through Vitest's provide/inject.
import "vitest";

declare module "vitest" {
	export interface ProvidedContext {
		/** fast-check's fixed seed and run count for property tests (D10, ADR-0003 section 9). */
		fastCheck: { seed: number; numRuns: number };
		/**
		 * The per-test timeout in ms for property test files, scaled with the run count (#200). Each
		 * file applies it with `vi.setConfig`, which Vitest resets after the file.
		 */
		propertyTimeout: number;
		/**
		 * The content hash of each rules version `main` has, version 1 first, or why they can't be
		 * read (.github/scripts/base-versions.mjs; ADR-0006, section 2; #1448).
		 */
		baseVersions: { hashes: string[] } | { error: string };
		/**
		 * The local stack's settings, provided only to the `db` project's `*.db.test.ts` files by its
		 * global setup (apps/web/src/server/db/tests/stackSetup.ts; ADR-0007 section 6): game_api's
		 * connection string, postgres's for setting up and acting as other roles, and the Supabase
		 * API's URL and publishable key. All four are secrets in output: never print them.
		 */
		stack?: {
			databaseUrl: string;
			adminDatabaseUrl: string;
			supabaseUrl: string;
			supabasePublishableKey: string;
		};
	}
}
