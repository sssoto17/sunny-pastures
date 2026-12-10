// The sprite manifest (ADR-0010, section 7): every picture the map and the panels draw has an id
// here, and the id maps to one file name. The same name is the placeholder's file in git and the
// real sprite's file in the art bucket, so swapping the art needs no code change. The name carries
// no extension: the placeholders are SVG and the real art is PNG (#943), so `spriteUrl` adds the
// one its source serves.

/** A picture the game draws: the content ids the slice lists, plus the map's own pieces. */
export type SpriteId =
	| "plotEmpty"
	| "wheat1"
	| "wheat2"
	| "wheat3"
	| "corn1"
	| "corn2"
	| "corn3"
	| "strawberries1"
	| "strawberries2"
	| "strawberries3"
	| "wheat"
	| "corn"
	| "strawberries"
	| "chickenFeed"
	| "cowFeed"
	| "egg"
	| "milk"
	| "bread"
	| "cookies"
	| "cream"
	| "butter"
	| "cheese"
	| "strawberryCake"
	| "chickenPen"
	| "chicken"
	| "cowPen"
	| "feedMill"
	| "bakery"
	| "dairy"
	| "coins"
	| "xp"
	| "barn"
	| "silo"
	| "orderBoard"
	| "grassTile"
	| "barnBuilding"
	| "orderStall";

/**
 * Each sprite's file name without its extension, relative to the art base URL (as `<name>.png`) or
 * to `/sprites/placeholder/` (as `<name>.svg`).
 */
export const spriteManifest = {
	plotEmpty: "plot-empty",
	wheat1: "wheat-1",
	wheat2: "wheat-2",
	wheat3: "wheat-3",
	corn1: "corn-1",
	corn2: "corn-2",
	corn3: "corn-3",
	strawberries1: "strawberries-1",
	strawberries2: "strawberries-2",
	strawberries3: "strawberries-3",
	wheat: "wheat",
	corn: "corn",
	strawberries: "strawberries",
	chickenFeed: "chicken-feed",
	cowFeed: "cow-feed",
	egg: "egg",
	milk: "milk",
	bread: "bread",
	cookies: "cookies",
	cream: "cream",
	butter: "butter",
	cheese: "cheese",
	strawberryCake: "strawberry-cake",
	chickenPen: "chicken-pen",
	chicken: "chicken",
	cowPen: "cow-pen",
	feedMill: "feed-mill",
	bakery: "bakery",
	dairy: "dairy",
	coins: "coins",
	xp: "xp",
	barn: "barn",
	silo: "silo",
	orderBoard: "order-board",
	grassTile: "grass-tile",
	barnBuilding: "barn-building",
	orderStall: "order-stall",
} as const satisfies Record<SpriteId, string>;

/**
 * Where a sprite's file is served from: the real art, `NEXT_PUBLIC_ART_BASE_URL/<name>.png`, when
 * that variable is set and not empty, else the placeholder SVG committed under
 * `public/sprites/placeholder/`. A trailing slash on the base URL is ignored. Next inlines the
 * variable into the browser bundle at build time; `pnpm dev` sets it for a local art folder (#943).
 */
export function spriteUrl(id: SpriteId): string {
	const name = spriteManifest[id];
	if (!isArtSet()) return `/sprites/placeholder/${name}.svg`;

	return `${readArtBase().replace(/\/$/, "")}/${name}.png`;
}

/**
 * Whether the real art is served: `NEXT_PUBLIC_ART_BASE_URL` is set and not empty. The map draws
 * real sprites at their natural size × 1/6 and placeholders in a fixed box, so it asks this (#950).
 */
export function isArtSet(): boolean {
	return readArtBase() !== "";
}

/** Whether `id` names a sprite: a crop's stage is looked up by a name built from its id. */
export function isSpriteId(id: string): id is SpriteId {
	return Object.hasOwn(spriteManifest, id);
}

function readArtBase(): string {
	return process.env["NEXT_PUBLIC_ART_BASE_URL"] ?? "";
}
