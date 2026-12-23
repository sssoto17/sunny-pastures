import { describe, expect, it } from "vitest";

import { withLimitedAuth } from "../harness/limitedAuth.mjs";

// T15, flooding the Auth endpoints (spec MUST-16; ADR-0007 section 4, "Account linking"; #1250):
// Auth's per-IP limits answer 429. The local stack's own Auth never applies them, since the Supabase
// CLI doesn't tell it which header holds the caller's IP, so this attacks a second copy of that
// Auth, with the same settings plus that header (../harness/limitedAuth.mjs).

// supabase/config.toml's [auth.rate_limit], requests per IP in 5 minutes, written out.
const signInSignUps = 30;
const tokenRefresh = 150;

const buildSignUp = () => ({
	email: `${crypto.randomUUID()}@example.com`,
	password: crypto.randomUUID(),
});

describe("T15: flooding Auth from one IP", () => {
	it.each([
		["sign-ups", "/signup", signInSignUps, 200, buildSignUp],
		[
			"sign-ins with a guessed password",
			"/token?grant_type=password",
			tokenRefresh,
			400,
			buildSignUp,
		],
		[
			"token refreshes with a guessed token",
			"/token?grant_type=refresh_token",
			tokenRefresh,
			400,
			() => ({ refresh_token: crypto.randomUUID() }),
		],
	])(
		"answers %s past the limit with 429, and still answers another IP",
		async (_what, path, limit, answered, buildBody) => {
			await withLimitedAuth(async (url) => {
				const send = async (ip: string) => {
					const response = await fetch(`${url}${path}`, {
						method: "POST",
						headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
						body: JSON.stringify(buildBody()),
					});
					return response.status;
				};

				// One more than the limit, all at once. Auth lets fewer token requests than that through in
				// one burst, so the count answered is a ceiling, not an exact number.
				const flood = await Promise.all(
					Array.from({ length: limit + 1 }, () => send("203.0.113.1")),
				);

				expect(new Set(flood)).toStrictEqual(new Set([answered, 429]));
				expect(flood.filter((status) => status === answered).length).toBeLessThanOrEqual(limit);
				expect(await send("203.0.113.2")).toBe(answered);
			});
		},
		60_000,
	);
});
