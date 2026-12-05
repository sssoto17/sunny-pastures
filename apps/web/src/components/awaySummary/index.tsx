"use client";

import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import type { FarmStore } from "@/client/store";
import { Button, focusTargetClass, Panel } from "@/components/ui";

import { describeEntry, formatTime, listProduced } from "./lines";

/**
 * The away summary on return (MUST-07.3, #867): when the farm loads after something happened since
 * its last accepted action, a banner says what the farm made, with the timeline at its server
 * times behind a disclosure, until the player dismisses it. A banner, not a dialog: the return has
 * attention cues on the map and no pop-up (ADR-0010, "Return"; #613), so it never takes focus and
 * the map stays in reach. With nothing to say, it isn't in the page.
 */
export interface AwaySummaryBannerProps {
	readonly store: StoreApi<FarmStore>;
}

/**
 * Above the map controls and the reconnecting notice, at the toasts' width and centre (ui/styles),
 * so it covers neither the HUD's coins at 360 px nor a control; a long timeline scrolls inside it.
 * Below the toasts, which are short-lived and sit over it.
 */
const bannerClass =
	"fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+4.25rem)] left-1/2 z-50 max-h-[50dvh] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 overflow-y-auto overscroll-contain rounded-lg";

export function AwaySummaryBanner({ store }: AwaySummaryBannerProps) {
	const summary = useStore(store, (s) => s.awaySummary);
	if (summary === null) return null;

	const handleDismiss = () => {
		store.getState().dismissAwaySummary();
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
						{summary.timeline.map((entry) => {
							// A step runs once per time and key (MUST-10.6), and its sentence names the lot
							// and the good, so the time and the sentence tell the entries apart.
							const line = describeEntry(entry);
							return (
								<li key={`${String(entry.at)} ${line}`}>
									<time
										className="font-bold tabular-nums"
										dateTime={new Date(entry.at).toISOString()}
									>
										{formatTime(entry.at)}
									</time>{" "}
									{line}
								</li>
							);
						})}
					</ol>
				</details>
				<Button onPress={handleDismiss}>Dismiss</Button>
			</Panel>
		</div>
	);
}
