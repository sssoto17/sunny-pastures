import { Package } from "lucide-react";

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
	const box = goodPictureSizes[size];
	if (!isSpriteId(id)) return <Package aria-hidden className={`${box} p-1.5 text-muted`} />;

	return <Sprite id={id} alt="" className={box} />;
}

const goodPictureSizes = { xs: "size-8", sm: "size-10", md: "size-12" } as const satisfies Record<
	NonNullable<GoodPictureProps["size"]>,
	string
>;

function isSpriteId(id: string): id is SpriteId {
	return Object.hasOwn(spriteManifest, id);
}
