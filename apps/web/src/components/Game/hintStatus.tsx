import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { selectHintStep } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { phraseHintStatus } from "@/components/words";

export interface HintStatusProps {
	/** Whether the onboarding tag may show now. */
	readonly isShown: boolean;
	/** Whether a plot's crop bubbles are open, which the tag then talks about. */
	readonly isPlanting: boolean;
}

/**
 * The onboarding hint for a screen reader (#1439): each step in words once, as its tag first shows,
 * without the countdown. What it said stays while the tag hides behind a dialog, so closing the
 * dialog doesn't say it again. On the body with React Aria's top-layer mark, so the open crop
 * bubbles don't hide it, and a live region, not a second `status`, as the field's is.
 * Pattern: an effect syncing the live region's text, which is outside what React draws.
 */
export function HintStatus({ isShown, isPlanting }: HintStatusProps) {
	const region = useRef<HTMLParagraphElement>(null);
	const step = useFarm(selectHintStep);
	const place = step !== null && isPlanting ? "bubbles" : step;
	useEffect(() => {
		if (region.current === null || (place !== null && !isShown)) return;

		const words = place === null ? "" : phraseHintStatus(place);
		if (region.current.textContent !== words) region.current.textContent = words;
	}, [place, isShown]);
	return createPortal(
		<p
			ref={region}
			data-hint-status=""
			aria-live="polite"
			data-react-aria-top-layer="true"
			className="sr-only"
		/>,
		document.body,
	);
}
