import { expect } from "vitest";

import { callAuth, readSession, refreshSession, type Player } from ".";

// A linked player (MUST-20; ADR-0007 section 4, "Account linking"; #1250). CI has no Google provider,
// so an email and a password stand in for the Google account: Auth adds them to the anonymous user as
// it adds a Google identity, `is_anonymous` turns false and the `sub` stays. It's Auth's own API with
// the player's token, so the suite needs no secret key. The Google round trip is #1251's, by hand.

/** A player with an account to sign in with. The password is a secret: never print it. */
export interface LinkedPlayer extends Player {
	readonly email: string;
	readonly password: string;
}

/**
 * Links an account to an anonymous player, in the browser they play in, and refreshes their session
 * as the app does, so the token no longer says anonymous.
 */
export async function linkPlayer(player: Player): Promise<LinkedPlayer> {
	const account = {
		email: `${crypto.randomUUID()}@example.com`,
		password: crypto.randomUUID(),
	};
	const linked = await callAuth("/user", { player, method: "PUT", body: account });
	expect(linked.status, "Auth's answer to the link").toBe(200);
	expect(readUser(linked.body)).toStrictEqual({ id: player.id, isAnonymous: false });

	return { ...(await refreshSession(player)), ...account };
}

/** Signs in to the player's account in another browser: a session of its own. */
export async function signInElsewhere({ email, password }: LinkedPlayer): Promise<Player> {
	const response = await callAuth("/token?grant_type=password", { body: { email, password } });
	return readSession(response, "A sign-in in another browser");
}

/** Signs this browser out as the app does, `scope: "local"`: its session ends, no other one. */
export async function signOut(player: Player): Promise<void> {
	const response = await callAuth("/logout?scope=local", { player, body: {} });
	expect(response.status, "Auth's answer to the sign-out").toBe(204);
}

// Only what the link may change, so a failed check never prints the email.
function readUser(body: unknown): { id: unknown; isAnonymous: unknown } {
	const { id, is_anonymous } = body as Record<string, unknown>;
	return { id, isAnonymous: is_anonymous };
}
