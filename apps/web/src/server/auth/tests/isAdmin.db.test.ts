import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

import { readStack } from "../../db/tests/stack";
import { createAuth } from "../index";

// Against the local stack's Auth (#877): which metadata a real token carries, and which of it a
// player can write. The unit tests sign their own claims, so they can't show either.
const stack = readStack();
const auth = createAuth(stack);

async function signUp(): Promise<{ client: SupabaseClient; id: string }> {
	const client = createClient(stack.supabaseUrl, stack.supabasePublishableKey, {
		auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
	});
	const { data } = await client.auth.signInAnonymously();
	if (data.user === null) throw new Error("Anonymous sign-up failed. Is the local stack running?");

	return { client, id: data.user.id };
}

/** Asks `isAdmin` about a new token, since metadata reaches a token when it is issued. */
async function isAdminAfterRefresh(client: SupabaseClient): Promise<boolean> {
	const { data } = await client.auth.refreshSession();
	if (data.session === null) throw new Error("The session did not refresh.");

	const headers = { authorization: `Bearer ${data.session.access_token}` };
	return await auth.isAdmin(new Request("http://app.test/api/audit", { headers }));
}

describe("isAdmin against the local stack", () => {
	it("refuses a player who gave themselves the role through Auth's own API", async () => {
		const { client } = await signUp();
		const { data, error } = await client.auth.updateUser({ data: { role: "admin" } });
		expect(error).toBeNull();
		expect(data.user?.user_metadata).toMatchObject({ role: "admin" });

		expect(await isAdminAfterRefresh(client)).toBe(false);
	});

	it("accepts a player whose app_metadata holds the role, once their token refreshes", async () => {
		const { client, id } = await signUp();
		const sql = postgres(stack.adminDatabaseUrl, { max: 1 });
		try {
			await sql`update auth.users set raw_app_meta_data = '{"role":"admin"}' where id = ${id}`;
		} finally {
			await sql.end();
		}

		expect(await isAdminAfterRefresh(client)).toBe(true);
	});
});
