"use client";

import { useEffect, useState } from "react";

import type { AccountSession } from "@/client/session";
import { useFarm } from "@/client/store/context";
import { showToast } from "@/components/ui";

import { ConflictDialog, SignedOutDialog } from "./dialogs";

export interface AccountProps {
	/** The browser's session; it throws when the game isn't configured (#684). */
	readonly getSession: () => AccountSession;
}

type Shown = "nothing" | "conflict" | "signedOut";

const signInFailed = "Google sign-in couldn't start. Check your connection, then try again.";

/**
 * What the account needs on load (MUST-20, #1229 decisions 2 and 4): after a link comes back from
 * Google, the toast or the conflict Dialog; after "Sign out of this browser", the signed-out card,
 * whose "Start a new farm" is the only way to a new anonymous farm. `Game` shows it over the real
 * store. Pattern: an effect that syncs with Auth once on load; rejected: an account slice in the
 * farm store, which would make the store own Auth beside the farm.
 */
export function Account({ getSession }: AccountProps) {
	const [shown, setShown] = useState<Shown>("nothing");
	const [session, setSession] = useState<AccountSession | null>(null);
	const retry = useFarm((s) => s.retry);

	useEffect(() => {
		const read = readSession(getSession);
		if (read === null) return;

		setSession(read);
		// Read through an object, so the check sees the cleanup's write.
		const run = { isCurrent: true };
		void (async () => {
			const back = await read.finishGoogleReturn();
			const account = await read.readAccount();
			if (!run.isCurrent) return;

			if (back.kind === "linked") {
				showToast("Farm saved to your Google account.", { tone: "success" });
			}
			if (back.kind === "conflict") setShown("conflict");
			if (account.kind === "signedOut") setShown("signedOut");
		})();
		return () => {
			run.isCurrent = false;
		};
	}, [getSession]);

	if (session === null) return null;

	const handleSignIn = async () => {
		const { kind } = await session.signInWithGoogle();
		// On success the browser is leaving for Google; only a failure stays to be told.
		if (kind === "failed") showToast(signInFailed, { tone: "danger" });
	};
	const handleStartNewFarm = async () => {
		await session.startNewFarm();
		setShown("nothing");
		await retry();
	};

	return (
		<>
			<ConflictDialog
				isOpen={shown === "conflict"}
				onOpenFarm={() => {
					void handleSignIn();
				}}
				onKeep={() => {
					setShown("nothing");
				}}
			/>
			<SignedOutDialog
				isOpen={shown === "signedOut"}
				onSignIn={() => {
					void handleSignIn();
				}}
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
