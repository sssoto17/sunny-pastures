"use client";

import { useEffect, useState } from "react";

import type { AccountSession } from "@/client/session";
import { selectLevel } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { Button, Dialog, showToast } from "@/components/ui";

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
			<Dialog
				title="You're signed out of this browser"
				isOpen={shown === "signedOut"}
				isDismissable={false}
			>
				<p>Sign in with Google to open your farm, or start a new one here.</p>
				<div className="grid gap-2">
					<Button
						variant="primary"
						onPress={() => {
							void handleSignIn();
						}}
					>
						Sign in with Google
					</Button>
					<Button
						onPress={() => {
							void handleStartNewFarm();
						}}
					>
						Start a new farm
					</Button>
				</div>
			</Dialog>
		</>
	);
}

interface ConflictDialogProps {
	readonly isOpen: boolean;
	readonly onOpenFarm: () => void;
	readonly onKeep: () => void;
}

/**
 * The Google account already has a farm (#1229, decision 2): farms are never merged, so opening it
 * gives up this browser's farm, which the warning names by its Level. A farm with no actions yet has
 * nothing to lose, so it gets no warning.
 */
function ConflictDialog({ isOpen, onOpenFarm, onKeep }: ConflictDialogProps) {
	const level = useFarm(selectLevel);
	const hasActions = useFarm((s) => (s.confirmed?.seq ?? 0) > 0 || s.pending.length > 0);

	return (
		<Dialog
			title="That Google account already has a farm"
			isOpen={isOpen}
			onOpenChange={(isOpen) => {
				if (!isOpen) onKeep();
			}}
		>
			<p>
				Open it?
				{hasActions && ` The farm in this browser (Level ${String(level ?? 1)}) will be lost.`}
			</p>
			<div className="grid gap-2">
				<Button variant="primary" onPress={onOpenFarm}>
					Open my farm
				</Button>
				<Button onPress={onKeep}>Keep this one</Button>
			</div>
		</Dialog>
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
