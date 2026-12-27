import { selectLevel } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { Button, Dialog, TextLink } from "@/components/ui";

import { GoogleButton } from "./googleButton";

// The account's dialogs (MUST-20; #1229, #1248, #1249): each a `Dialog`, modal over the map.

export interface AccountDialogProps {
	readonly isOpen: boolean;
	readonly onClose: () => void;
	/** The linked Google account's email, or null while the farm is anonymous. */
	readonly linked: { readonly email: string | null } | null;
	readonly onLink: () => void;
	readonly onSignOut: () => void;
}

/**
 * The account dialog the avatar opens (#1249, decision 5 of #1229): for an anonymous farm, the way
 * to keep it on any device; for a linked one, where it is saved and how to leave this browser.
 * Either way it links the privacy policy, beside the choice (#1362). Settings may join it later.
 */
export function AccountDialog({ isOpen, onClose, linked, onLink, onSignOut }: AccountDialogProps) {
	return (
		<Dialog
			title="Your account"
			isOpen={isOpen}
			onOpenChange={(isNowOpen) => {
				if (!isNowOpen) onClose();
			}}
		>
			{linked === null ? (
				<>
					<p>Keep your farm on any device.</p>
					<GoogleButton words="Continue with Google" onPress={onLink} />
				</>
			) : (
				<>
					<p>
						{linked.email === null
							? "Saved to your Google account."
							: `Saved to your Google account (${linked.email}).`}{" "}
						Sign in with Google in any browser to open it.
					</p>
					<Button onPress={onSignOut}>Sign out of this browser</Button>
				</>
			)}
			<p className="text-sm text-muted">
				What the game stores, and why, is in the <TextLink href="/privacy">privacy policy</TextLink>
				.
			</p>
		</Dialog>
	);
}

export interface NudgeDialogProps {
	readonly isOpen: boolean;
	readonly onClose: () => void;
	readonly onLink: () => void;
}

/** The one nudge to keep the farm, after the second level-up (#1249). */
export function NudgeDialog({ isOpen, onClose, onLink }: NudgeDialogProps) {
	return (
		<Dialog
			title="Keep your farm?"
			isOpen={isOpen}
			onOpenChange={(isNowOpen) => {
				if (!isNowOpen) onClose();
			}}
		>
			<p>Save it to a Google account to play in any browser.</p>
			<div className="grid gap-2">
				<GoogleButton words="Continue with Google" onPress={onLink} />
				<Button variant="quiet" onPress={onClose}>
					Not now
				</Button>
			</div>
		</Dialog>
	);
}

export interface ConflictDialogProps {
	readonly isOpen: boolean;
	readonly onOpenFarm: () => void;
	readonly onKeep: () => void;
}

/**
 * The Google account already has a farm (#1229, decision 2): farms are never merged, so opening it
 * gives up this browser's farm, which the warning names by its Level. A farm with no actions yet has
 * nothing to lose, so it gets no warning.
 */
export function ConflictDialog({ isOpen, onOpenFarm, onKeep }: ConflictDialogProps) {
	const level = useFarm(selectLevel);
	const hasActions = useFarm((s) => (s.confirmed?.seq ?? 0) > 0 || s.pending.length > 0);

	return (
		<Dialog
			title="That Google account already has a farm"
			isOpen={isOpen}
			onOpenChange={(isNowOpen) => {
				if (!isNowOpen) onKeep();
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

export interface SignedOutDialogProps {
	readonly isOpen: boolean;
	readonly onSignIn: () => void;
	readonly onStartNewFarm: () => void;
}

/**
 * After "Sign out of this browser" (#1229, decision 4): the only way to a new anonymous farm is the
 * player's own "Start a new farm", so the card can't be dismissed.
 */
export function SignedOutDialog({ isOpen, onSignIn, onStartNewFarm }: SignedOutDialogProps) {
	return (
		<Dialog title="You're signed out of this browser" isOpen={isOpen} isDismissable={false}>
			<p>Sign in with Google to open your farm, or start a new one here.</p>
			<div className="grid gap-2">
				<GoogleButton words="Sign in with Google" onPress={onSignIn} />
				<Button onPress={onStartNewFarm}>Start a new farm</Button>
			</div>
		</Dialog>
	);
}
