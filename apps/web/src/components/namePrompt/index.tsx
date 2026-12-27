"use client";

import { useState, type ReactNode, type SyntheticEvent } from "react";

import { useFarm } from "@/client/store/context";
import { Button, Dialog, Reason, TextField } from "@/components/ui";

export interface NamePromptProps {
	/** Under the form: "Already playing? Sign in with Google" (MUST-20, #1249). */
	readonly signIn?: ReactNode;
}

/**
 * The first visit's one question (MUST-09.5, MUST-09.1; #872): the player's display name, before
 * the farm opens. One field and one button in a Dialog that can't be dismissed, since the game
 * waits on the answer. The server trims the name and decides whether it is fine (1 to 24
 * characters, counted as code points, which an input's UTF-16 `maxLength` can't do); the field only
 * stops a blank one, with a Reason beside the button (#1051), and shows the server's sentence when
 * it refuses. `Game` shows it while the loaded farm's player has no name, with the account's way
 * back to a farm linked elsewhere under the form (#1249).
 */
export function NamePrompt({ signIn }: NamePromptProps) {
	const setName = useFarm((s) => s.setName);
	const [draft, setDraft] = useState("");
	const [refusal, setRefusal] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const isBlank = draft.trim() === "";

	const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (isBlank || isSaving) return;

		setIsSaving(true);
		const reason = await setName(draft);
		// On success the store holds the name and `Game` unmounts this prompt.
		if (reason !== null) {
			setRefusal(reason);
			setIsSaving(false);
		}
	};

	return (
		<Dialog title="What should we call you?" isOpen isDismissable={false}>
			<form
				className="grid gap-4"
				onSubmit={(event) => {
					void handleSubmit(event);
				}}
			>
				<TextField
					label="Your name"
					value={draft}
					onChange={setDraft}
					autoComplete="nickname"
					autoFocus
				/>
				{refusal !== null && <p role="alert">{refusal}</p>}
				<div className="grid gap-2">
					<Button variant="primary" type="submit" isDisabled={isBlank || isSaving}>
						Start farming
					</Button>
					{isBlank && <Reason>Type a name to start.</Reason>}
				</div>
			</form>
			{signIn}
		</Dialog>
	);
}
