// What the tests over the installed auth-js share: its stored session and a response.

export const authUrl = "http://supabase.test";
export const storageKey = "sb-test-auth-token";

/** A session as auth-js stores it, for `player`, expiring at `expiresAt` (ms). */
export function buildStoredSession(player: string, expiresAt: number, user: object = {}) {
	return {
		access_token: `${player}-access`,
		refresh_token: `${player}-refresh`,
		token_type: "bearer",
		expires_in: 3600,
		expires_at: Math.floor(expiresAt / 1000),
		user: { id: player, aud: "authenticated", role: "authenticated", is_anonymous: true, ...user },
	};
}

export function respondJson(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}
