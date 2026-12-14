import { CircleAlert } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";

import type { Refusal } from "@sunny-pastures/sim";

import { GoodPicture, RisingWords } from "@/components/ui";
import { capitalise, nameGood, phraseRefusal, shortenRefusal } from "@/components/words";

/** What the panel's last press did, shown by the building: a recipe queued, or why it wasn't. */
type Cue =
	| { readonly key: number; readonly kind: "queued"; readonly good: string }
	| { readonly key: number; readonly kind: "refused"; readonly words: string };

/**
 * The lot's cue state (#1144, decided in #1055): a press in the panel answers beside the building,
 * "+1 [bread] queued" or a refusal's few words ("Full!"), so the panel never moves under the
 * pointer. Each cue takes a new key, so the same words rise again.
 */
export function useLotCue() {
	const [cue, setCue] = useState<Cue | null>(null);
	const [announcement, setAnnouncement] = useState("");
	return {
		cue,
		announcement,
		queued: (good: string) => {
			setCue({ key: (cue?.key ?? 0) + 1, kind: "queued", good });
			setAnnouncement(`${capitalise(nameGood(good, 2))} queued.`);
		},
		refused: (refusal: Refusal) => {
			setCue({ key: (cue?.key ?? 0) + 1, kind: "refused", words: shortenRefusal(refusal) });
			setAnnouncement(phraseRefusal(refusal));
		},
	};
}

/**
 * The cue's words over the building's right, and a live region with the sentence (BASE-03): the
 * rising words are decoration. On the body with React Aria's top-layer mark, so the open panel
 * doesn't hide it from assistive tech.
 */
export function LotCue({
	cue,
	announcement,
}: Pick<ReturnType<typeof useLotCue>, "cue" | "announcement">) {
	return (
		<>
			{cue !== null && (
				<span
					key={cue.key}
					className="pointer-events-none absolute bottom-3/4 left-full z-30 -ml-4"
				>
					{cue.kind === "queued" ? (
						<RisingWords>
							+1 <GoodPicture id={cue.good} size="xs" /> queued
						</RisingWords>
					) : (
						<RisingWords tone="danger" icon={<CircleAlert aria-hidden size={16} />}>
							{cue.words}
						</RisingWords>
					)}
				</span>
			)}
			{createPortal(
				<p aria-live="polite" data-react-aria-top-layer="true" className="sr-only">
					{announcement}
				</p>,
				document.body,
			)}
		</>
	);
}
