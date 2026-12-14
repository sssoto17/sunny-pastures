import { type FarmStore } from "@/client/store";
import { useFarmListener } from "@/client/store/context";
import { showToast } from "@/components/ui";
import { phraseRefusal } from "@/components/words";

/**
 * Shows each `lastRefusal` as a danger toast (#847), then clears it, so the same refusal given
 * twice shows twice (#600). It listens to the store rather than to a render, so two refusals between
 * renders both show; one already set when the HUD mounts shows at once. Clearing makes this hook the
 * one reader of `lastRefusal`: mount it once.
 */
export function useRefusalToasts(): void {
	useFarmListener(showRefusal);
}

function showRefusal({ lastRefusal, clearRefusal }: FarmStore): void {
	if (lastRefusal === null) return;

	const message = typeof lastRefusal === "string" ? lastRefusal : phraseRefusal(lastRefusal);
	showToast(message, { tone: "danger" });
	clearRefusal();
}
