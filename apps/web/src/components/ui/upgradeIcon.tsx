import type { ReactNode } from "react";

import { ArtPicture } from "@/client/sprites";

export interface UpgradeIconProps {
	/** The button's own arrow, which it shows without the art. */
	readonly arrow: ReactNode;
}

/**
 * The picture on a building's or a store's wide Upgrade button (#1580): the art's, 32 px, once its
 * file has decoded. Decoration only: the button says Upgrade. Pattern: a presentational atom over
 * `ArtPicture`, so both buttons change together.
 */
export function UpgradeIcon({ arrow }: UpgradeIconProps) {
	// Its margins keep the line, and so the button, as tall as with an arrow.
	const art = "-my-1.5 size-8 max-w-none shrink-0 object-contain";
	return <ArtPicture name="upgrade.webp" className={art} fallback={arrow} />;
}
