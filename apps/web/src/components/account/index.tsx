"use client";

import { useEffect, useState, type ReactNode } from "react";

import type { AccountSession } from "@/client/session";
import { useFarm } from "@/client/store/context";
import { showToast } from "@/components/ui";

import { AccountDialog, ConflictDialog, NudgeDialog, SignedOutDialog } from "./dialogs";
import { GoogleButton } from "./googleButton";
import { markNudged, shouldNudge } from "./nudge";

export interface AccountProps {
	/**
	 * The browser's session; it throws when the game isn't configured (#684). Null for a game with
	 * no account (a test's own store): the game below gets no account.
	 */
	readonly getSession: (() => AccountSession) | null;
	/** The game, given what its features need of the account. */
	readonly children: (account: AccountView) => ReactNode;
}

/** What the game's features need of the account, which `Game` hands to each (#1249). */
export interface AccountView {
	/**
	 * For the HUD: whether the farm is linked, what opens the account dialog, and the save note's
	 * way to keep the farm. Null while the account is read or signed out; none with no session.
	 */
	readonly hud?: HudAccount | null;
	/** For a new browser's name screen: "Already playing?" and a way to sign in with Google. */
	readonly signIn: ReactNode;
	/** For the level-up dialog: it closed at `level`, which may bring the nudge (#1249). */
	readonly onLevelUpClose: (level: number) => void;
}

interface HudAccount {
	readonly isLinked: boolean;
	readonly onOpen: () => void;
	readonly keepFarm: ReactNode;
}

type Kind = "anonymous" | "linked" | "signedOut";
type Shown = "nothing" | "conflict" | "signedOut" | "account" | "nudge";

const signInFailed = "Google sign-in couldn't start. Check your connection, then try again.";
const signOutFailed = "Couldn't sign out. Check your connection, then try again.";

/**
 * The player's account (MUST-20; #1229, #1248, #1249): on load, after a link comes back from
 * Google, the toast or the conflict Dialog; after "Sign out of this browser", the signed-out card,
 * whose "Start a new farm" is the only way to a new anonymous farm. Over the game, the account
 * dialog the avatar opens, the nudge after the second level-up, and the Google buttons the save
 * note and the name screen show. Pattern: a render prop over the game, as `PlotField` is over the
 * map, so the account's pieces reach the HUD and the name screen through `Game` and no feature
 * imports another; an effect syncs with Auth once on load. Rejected: an account slice in the farm
 * store, which would make the store own Auth beside the farm, and a context, which would hide
 * from `Game` which features use the account.
 */
export function Account({ getSession, children }: AccountProps) {
	// Null while the effect reads it; "none" when the game isn't configured.
	const [session, setSession] = useState<AccountSession | "none" | null>(null);
	const [kind, setKind] = useState<Kind | null>(null);
	const [email, setEmail] = useState<string | null>(null);
	const [shown, setShown] = useState<Shown>("nothing");
	const retry = useFarm((s) => s.retry);

	useEffect(() => {
		if (getSession === null) return;

		const read = readSession(getSession);
		setSession(read ?? "none");
		if (read === null) return;

		// Read through an object, so the check sees the cleanup's write.
		const run = { isCurrent: true };
		void (async () => {
			const back = await read.finishGoogleReturn();
			const account = await read.readAccount();
			if (!run.isCurrent) return;

			if (back.kind === "linked") {
				showToast("Farm saved to your Google account.", { tone: "success" });
			}
			setKind(account.kind);
			if (account.kind === "linked") setEmail(account.email);
			if (back.kind === "conflict") setShown("conflict");
			if (account.kind === "signedOut") setShown("signedOut");
		})();
		return () => {
			run.isCurrent = false;
		};
	}, [getSession]);

	const isKnown = kind === "anonymous" || kind === "linked";
	const onLevelUpClose = (level: number) => {
		if (!shouldNudge(level, isKnown ? kind : null)) return;

		markNudged();
		setShown("nudge");
	};
	if (getSession === null || session === "none") return children({ signIn: null, onLevelUpClose });

	// Until the session is read, the game shows no account yet, so the ⓘ can't open itself early.
	if (session === null) return children({ hud: null, signIn: null, onLevelUpClose });

	const close = () => {
		setShown("nothing");
	};
	const handleSignIn = async () => {
		const { kind: result } = await session.signInWithGoogle();
		// On success the browser is leaving for Google; only a failure stays to be told.
		if (result === "failed") showToast(signInFailed, { tone: "danger" });
	};
	const handleLink = async () => {
		const { kind: result } = await session.linkGoogle();
		if (result === "conflict") setShown("conflict");
		if (result === "failed") showToast(signInFailed, { tone: "danger" });
	};
	const handleSignOut = async () => {
		const { kind: result } = await session.signOut();
		if (result === "failed") {
			showToast(signOutFailed, { tone: "danger" });
			return;
		}

		setKind("signedOut");
		setShown("signedOut");
	};
	const handleStartNewFarm = async () => {
		await session.startNewFarm();
		setKind("anonymous");
		close();
		await retry();
	};
	const signIn = () => {
		void handleSignIn();
	};
	const link = () => {
		void handleLink();
	};

	const view: AccountView = {
		hud: isKnown
			? {
					isLinked: kind === "linked",
					onOpen: () => {
						setShown("account");
					},
					keepFarm: (
						<div className="grid gap-2 pt-1">
							<p className="text-sm font-semibold">Keep your farm on any device.</p>
							<GoogleButton words="Continue with Google" onPress={link} />
						</div>
					),
				}
			: null,
		signIn:
			kind === "anonymous" ? (
				<div className="grid gap-2">
					<p className="text-sm text-muted">Already playing?</p>
					<GoogleButton words="Sign in with Google" onPress={signIn} />
				</div>
			) : null,
		onLevelUpClose,
	};

	return (
		<>
			{children(view)}
			<AccountDialog
				isOpen={shown === "account"}
				onClose={close}
				linked={kind === "linked" ? { email } : null}
				onLink={link}
				onSignOut={() => {
					void handleSignOut();
				}}
			/>
			<NudgeDialog isOpen={shown === "nudge"} onClose={close} onLink={link} />
			<ConflictDialog isOpen={shown === "conflict"} onOpenFarm={signIn} onKeep={close} />
			<SignedOutDialog
				isOpen={shown === "signedOut"}
				onSignIn={signIn}
				onStartNewFarm={() => {
					void handleStartNewFarm();
				}}
			/>
		</>
	);
}

/** The session, or `null` when the game isn't configured: the store already says so (#684). */
function readSession(getSession: () => AccountSession): AccountSession | null {
	try {
		return getSession();
	} catch (error) {
		if (!(error instanceof Error)) throw error;

		return null;
	}
}
