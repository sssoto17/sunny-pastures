import { selectLevel } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { Button, Dialog } from "@/components/ui";

import { GoogleButton } from "./googleButton";

// The account's dialogs (MUST-20; #1229, #1248, #1249): each a `Dialog`, modal over the map.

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
