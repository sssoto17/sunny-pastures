import { currentContent, type OwnedPen } from "@sunny-pastures/sim";

import { GoodPicture } from "@/components/ui";
import { phraseStoredFeed, phraseStoredShort } from "@/components/words";

import { findStoredFeed } from "./view";

interface StoredFeedProps {
	/** The pen's index, in content order. */
	readonly index: number;
	readonly pen: OwnedPen;
}

/**
 * What a larger trough stores (#1527), in the pen's hover card and its panel: the feed's picture
 * and "Trough 2/5", read aloud as a sentence; nothing for the first trough, which stores nothing.
 * Pattern: a presentational component over the pen's `view.ts`. Rejected: the count on the map's
 * trough, one label too many there (admin, 27 Dec).
 */
export function StoredFeed({ index, pen }: StoredFeedProps) {
	const stored = findStoredFeed(pen, index);
	const rule = currentContent.pens[index];
	if (stored === null || rule === undefined) return null;

	return (
		<p className="flex items-center gap-1.5 text-sm font-bold text-ink tabular-nums">
			<GoodPicture id={rule.feed} size="xs" />
			<span aria-hidden>{phraseStoredShort(stored)}</span>
			<span className="sr-only">{phraseStoredFeed(rule.id, stored)}</span>
		</p>
	);
}
