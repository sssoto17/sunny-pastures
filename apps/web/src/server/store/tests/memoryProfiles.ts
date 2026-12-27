import type { ProfileStore } from "../index";

/**
 * A `ProfileStore` in memory (#872): a Fake keyed by player, so the routes' tests see what a
 * request read and wrote. The database's part (the check, the grants) is `profiles.db.test.ts`'s.
 */
export function createMemoryProfiles(): ProfileStore & { readonly names: Map<string, string> } {
	const names = new Map<string, string>();
	return {
		names,
		readName: (playerId) => Promise.resolve(names.get(playerId) ?? null),
		writeName: (playerId, name) => {
			names.set(playerId, name);
			return Promise.resolve();
		},
	};
}
