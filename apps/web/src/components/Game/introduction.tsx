import { useEffect, useRef, useState } from "react";

import { createMark } from "@/client/mark";
import { selectHasFed, selectHintStep } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { showToast } from "@/components/ui";
import { introductionDone } from "@/components/words";

// Whether this browser's player has fed their first animal (#1439), a mark in `localStorage`
// (#1318). The farm shows it too, until its last egg is sold; the mark keeps the hints from coming
// back then. A browser that blocks storage may see "Make chicken feed" once more on a later visit.
const finished = createMark("introduction-finished");

/**
 * Whether the onboarding hints are over in this browser, and the toast that ends them (admin, 22
 * Dec 2026, #1439): it shows once, as the first animal is fed. A farm that hasn't bought its first
 * building is a new one, played after another in this browser, so its hints start over. Pattern: an
 * effect over the store's step, since the toast and the mark are outside what React draws.
 */
export function useIntroduction(): boolean {
	const step = useFarm(selectHintStep);
	const hasFed = useFarm(selectHasFed);
	const [isFinished, setIsFinished] = useState(() => finished.read() !== null);
	const isNewFarm = useFarm(
		({ predicted }) =>
			predicted !== null &&
			[...predicted.facilities, ...predicted.pens].every((owned) => owned === null),
	);
	// Set during render, as React's docs have it for state that follows a prop, never in an effect.
	// It is kept once an animal has eaten, so the hints stay away when the last egg is sold.
	if (!isFinished && hasFed) setIsFinished(true);
	if (isFinished && isNewFarm) setIsFinished(false);
	useEffect(() => {
		if (isNewFarm) finished.clear();
	}, [isNewFarm]);

	const last = useRef(step);
	useEffect(() => {
		const isAfterFeeding = last.current === "feed";
		last.current = step;
		if (!isAfterFeeding || !hasFed || finished.read() !== null) return;

		finished.set();
		showToast(introductionDone, { tone: "success" });
	}, [step, hasFed]);
	return isFinished;
}
