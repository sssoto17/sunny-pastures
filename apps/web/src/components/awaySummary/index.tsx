"use client";

import { useFarm } from "@/client/store/context";
import { Button, focusTargetClass, Panel } from "@/components/ui";

import { describeEntry, formatTime, listProduced } from "./lines";

/**
 * The away summary on return (MUST-07.3, #867): what the farm made since its last accepted action,
 * with the timeline at server times behind a disclosure, until dismissed. A banner, not a dialog:
 * the return shows no pop-up (ADR-0010, "Return"; #613), so it never takes focus.
 */
/** Under the HUD's card, in its box (hud/); a long timeline scrolls inside it. */
const bannerClass = "mt-3 max-h-[40dvh] overflow-y-auto overscroll-contain rounded-lg";

export function AwaySummaryBanner() {
	const summary = useFarm((s) => s.awaySummary);
	const dismiss = useFarm((s) => s.dismissAwaySummary);
	if (summary === null) return null;

	const handleDismiss = () => {
		dismiss();
	};
	const made = listProduced(summary.produced);

	return (
		<div className={bannerClass}>
			<Panel label="While you were away">
				<h2 className="font-display text-lg font-semibold">While you were away</h2>
				{made !== "" && <p>Your farm made {made}.</p>}
				<details>
					<summary className={`cursor-pointer font-bold ${focusTargetClass}`}>
						What happened when
					</summary>
					<ol className="mt-2 grid gap-1">
						{/* Keyed by position: the timeline never changes once read, and two refills at one
						    time read the same. */}
						{summary.timeline.map((entry, i) => (
							<li key={i}>
								<time
									className="font-bold tabular-nums"
									dateTime={new Date(entry.at).toISOString()}
								>
									{formatTime(entry.at)}
								</time>{" "}
								{describeEntry(entry)}
							</li>
						))}
					</ol>
				</details>
				<Button onPress={handleDismiss}>Dismiss</Button>
			</Panel>
		</div>
	);
}
