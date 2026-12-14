import { Package } from "lucide-react";
import { tv } from "tailwind-variants/lite";

import { Sprite, spriteManifest, type SpriteId } from "@/client/sprites";

export interface GoodPictureProps {
	readonly id: string;
	/** 32, 40 or 48 px. @default "md" */
	readonly size?: "xs" | "sm" | "md";
}

/**
 * A good's sprite, or a parcel for a good with no sprite yet, so new content still shows; a sprite
 * whose art file is missing shows its placeholder (#1036). Hidden from assistive tech: the good's
 * name is always text beside it. The storage and the order board show it (#914), so it is a shared
 * picture in `ui` (#1002, Q4).
 */
export function GoodPicture({ id, size = "md" }: GoodPictureProps) {
	const { sprite, parcel } = goodPicture({ size });
	if (!isSpriteId(id)) return <Package aria-hidden className={parcel()} />;

	return <Sprite id={id} alt="" className={sprite()} />;
}

/** One box per size for both pictures, so a good keeps its place when its sprite arrives (DESIGN.md). */
const goodPicture = tv({
	slots: {
		// Contained, so a sprite that isn't square (the wheat bundle) keeps its shape in the box (#1133).
		sprite: "object-contain",
		// The parcel is a line icon: inset so its strokes sit inside the sprite's box, in muted ink.
		parcel: "p-1.5 text-muted",
	},
	variants: {
		size: {
			xs: { sprite: "size-8", parcel: "size-8" },
			sm: { sprite: "size-10", parcel: "size-10" },
			md: { sprite: "size-12", parcel: "size-12" },
		} satisfies Record<NonNullable<GoodPictureProps["size"]>, object>,
	},
});

function isSpriteId(id: string): id is SpriteId {
	return Object.hasOwn(spriteManifest, id);
}
