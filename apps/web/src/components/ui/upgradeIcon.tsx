import { ArrowUp, ChevronUp } from "lucide-react";

import { ArtPicture } from "@/client/sprites";

export interface UpgradeIconProps {
	/** The arrow it draws without the art: a facility's tier takes the chevron, a store the arrow. */
	readonly arrow: "chevron" | "arrow";
}

/**
 * The picture on a building's or a store's wide Upgrade button (#1580): the art's once its file has
 * decoded, 32 px, and until then the arrow it had before. Decoration only: the button says Upgrade.
 * Pattern: a presentational atom over `ArtPicture`, so both buttons change together.
 */
export function UpgradeIcon({ arrow }: UpgradeIconProps) {
	return (
		<ArtPicture
			name="upgrade.webp"
			// Its margins keep the line, and so the button, as tall as with an arrow.
			className="-my-1.5 size-8 max-w-none shrink-0 object-contain"
			fallback={
				arrow === "chevron" ? (
					<ChevronUp aria-hidden size={18} />
				) : (
					<ArrowUp aria-hidden className="size-5" />
				)
			}
		/>
	);
}
