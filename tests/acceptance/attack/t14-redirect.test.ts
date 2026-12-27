import { describe, expect, inject, it } from "vitest";

// The local stack's settings as text: the suite has no TOML parser, and needs two lines of it.
import config from "../../../supabase/config.toml?raw";

// T14, a sign-in that returns to an attacker's URL (spec MUST-16; ADR-0007 section 4, "Account
// linking"; #1250): the Site URL and the redirect allow-list are exact URLs, and any other
// `redirect_to` falls back to the Site URL. CI has no Google provider, so the redirect is Auth's
// answer to an email link that isn't valid, which goes through the same allow-list. The hosted
// projects' settings, and Google's own redirect, are checked by hand (#1251).

const siteUrl = "http://127.0.0.1:3000";

describe("T14: redirect abuse", () => {
	it("has a Site URL and redirect allow-list of exact URLs, with no wildcard", () => {
		const urls = [readSetting("site_url"), readSetting("additional_redirect_urls")].flat();

		expect(urls).toContain(siteUrl);
		for (const url of urls) {
			expect(url).not.toMatch(/[*?]/);
			// Exact: an origin as a URL parser writes it, so no other pattern syntax either.
			expect(new URL(url).origin).toBe(url);
		}
	});

	it.each([
		["another site", "https://evil.example"],
		["a host that starts as the game's does", `${siteUrl}.evil.example`],
		["the game's host as a user name", "http://127.0.0.1:3000@evil.example"],
		["a path on another site", "https://evil.example/127.0.0.1:3000"],
	])("sends a player asked to return to %s back to the game", async (_what, redirectTo) => {
		const location = await followBadLink(redirectTo);

		expect(new URL(location).origin).toBe(siteUrl);
		expect(location).not.toContain("evil.example");
	});

	it("returns a player to an allowed URL that isn't the Site URL", async () => {
		expect(new URL(await followBadLink("https://127.0.0.1:3000")).origin).toBe(
			"https://127.0.0.1:3000",
		);
	});
});

/** Where Auth sends a browser that opens an email link with a made-up token. */
async function followBadLink(redirectTo: string): Promise<string> {
	const query = new URLSearchParams({ type: "signup", token: "none", redirect_to: redirectTo });
	const { supabaseUrl, supabasePublishableKey } = inject("target");
	const response = await fetch(`${supabaseUrl}/auth/v1/verify?${query.toString()}`, {
		headers: { apikey: supabasePublishableKey },
		redirect: "manual",
	});
	expect(response.status).toBe(303);

	return response.headers.get("Location") ?? "";
}

/** The strings a setting under `[auth]` holds, one or a list; a missing setting fails the test. */
function readSetting(name: string): string[] {
	const pattern = new RegExp(`^${name} = (\\[[^\\]]*\\]|"[^"]*")`, "m");
	const value = pattern.exec(config)?.[1];
	expect(value, `${name} in supabase/config.toml`).toBeDefined();

	return [...(value ?? "").matchAll(/"([^"]*)"/g)].map(([, url]) => url ?? "");
}
