import { expect } from "vitest";

import { editDatabase, refreshSession, signUpPlayer, type Player } from "./index";

// A player whose farm was last played under an earlier rules version (MUST-16.3, #879). The API
// only writes the current version, so the earlier actions are a recorded log, inserted as the server
// stored them; the player then plays on over HTTP, and the server itself makes the version upgrade.

/** A farm's log under rules version 3: wheat planted on the first two plots, on 14 Dec 2026. */
export interface RecordedFarm {
	readonly farmId: string;
	readonly rows: readonly { readonly at: number; readonly hash: string }[];
}

// Version 3 is released, so its content is frozen (ADR-0006, section 2) and these hashes never
// change. A farm's id seeds its orders, so each hash holds for its own id only. One farm per test,
// since tests run side by side. Recorded with the sim's own rules (#879).
export const recordedFarms = {
	untouched: {
		farmId: "0879a000-0000-4000-8000-000000000001",
		rows: [
			{
				at: 1797206400000,
				hash: "01decb6591670937a347144aa7b518c365ee6f908d91e8f183c2e8928d95bdf3",
			},
			{
				at: 1797206460000,
				hash: "571ed6ba3f59baf5171a2e6db477dc9756c08f1a738aff455737fa59c6988a2a",
			},
		],
	},
	snapshotEdited: {
		farmId: "0879a000-0000-4000-8000-000000000002",
		rows: [
			{
				at: 1797206400000,
				hash: "d5f1eae31da337688a53b7f0f60654e721745fd1c5827ffc33ded2d471c91728",
			},
			{
				at: 1797206460000,
				hash: "60f45502814ed5c02eb10f0937c9cf7c25c2ae57cb2af1a9c2a95fbe9905e7fc",
			},
		],
	},
} as const satisfies Record<string, RecordedFarm>;

/**
 * Signs in the player `farm` belongs to, with its log stored: a new account under the farm's id,
 * replacing one an earlier run left, which takes over a fresh anonymous player's session.
 */
export async function signInReturningPlayer({ farmId, rows }: RecordedFarm): Promise<Player> {
	const visitor = await signUpPlayer();
	const moved = await editDatabase(async (sql) => {
		await sql`delete from auth.users where id = ${farmId}`;
		await sql`
			insert into auth.users (id, instance_id, aud, role, is_anonymous, created_at, updated_at,
				raw_app_meta_data, raw_user_meta_data,
				confirmation_token, recovery_token, email_change_token_new, email_change)
			select ${farmId}, instance_id, aud, role, is_anonymous, created_at, updated_at,
				raw_app_meta_data, raw_user_meta_data,
				confirmation_token, recovery_token, email_change_token_new, email_change
			from auth.users where id = ${visitor.id}`;
		for (const [plot, { at, hash }] of rows.entries()) {
			const seq = plot + 1;
			await sql`
				insert into game.actions
					(farm_id, seq, at, action, idempotency_key, answer, rules_version)
				values (${farmId}, ${seq}, ${at},
					jsonb_build_object('type', 'plant', 'plot', ${plot}::int, 'crop', 'wheat'),
					gen_random_uuid(),
					jsonb_build_object('seq', ${seq}::int, 'hash', ${hash}::text, 'rebased', false,
						'retries', 0),
					3)`;
		}
		await sql`update auth.refresh_tokens set user_id = ${farmId} where user_id = ${visitor.id}`;
		return await sql`update auth.sessions set user_id = ${farmId} where user_id = ${visitor.id}`;
	});
	expect(moved.count, "sessions moved to the returning player").toBe(1);

	const player = await refreshSession(visitor);
	expect(player.id).toBe(farmId);
	return player;
}
