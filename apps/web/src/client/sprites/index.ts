// The sprite manifest (ADR-0010, section 7): every picture the map and the panels draw has an id
// here, and the id maps to one file name. The same name is the placeholder's file in git and the
// real sprite's file in the art bucket, so swapping the art needs no code change.

/** A picture the game draws: the content ids the slice lists, plus the map's own pieces. */
export type SpriteId =
	| "plotEmpty"
	| "plotGrowing"
	| "plotReady"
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
	| "lotForSale"
	| "coins"
	| "xp"
	| "barn"
	| "silo"
	| "orderBoard";

/** Each sprite's file name, relative to the art base URL or to `/sprites/placeholder/`. */
export const spriteManifest = {
	plotEmpty: "plot-empty.svg",
	plotGrowing: "plot-growing.svg",
	plotReady: "plot-ready.svg",
	wheat: "wheat.svg",
	corn: "corn.svg",
	strawberries: "strawberries.svg",
	chickenFeed: "chicken-feed.svg",
	cowFeed: "cow-feed.svg",
	egg: "egg.svg",
	milk: "milk.svg",
	bread: "bread.svg",
	cookies: "cookies.svg",
	cream: "cream.svg",
	butter: "butter.svg",
	cheese: "cheese.svg",
	strawberryCake: "strawberry-cake.svg",
	chickenPen: "chicken-pen.svg",
	chicken: "chicken.svg",
	cowPen: "cow-pen.svg",
	feedMill: "feed-mill.svg",
	bakery: "bakery.svg",
	dairy: "dairy.svg",
	lotForSale: "lot-for-sale.svg",
	coins: "coins.svg",
	xp: "xp.svg",
	barn: "barn.svg",
	silo: "silo.svg",
	orderBoard: "order-board.svg",
} as const satisfies Record<SpriteId, `${string}.svg`>;

/**
 * Where a sprite's file is served from: `NEXT_PUBLIC_ART_BASE_URL/<file>` when that variable is set
 * and not empty, else the placeholder committed under `public/sprites/placeholder/`. A trailing
 * slash on the base URL is ignored. Next inlines the variable into the browser bundle at build time.
 */
export function spriteUrl(id: SpriteId): string {
	const file = spriteManifest[id];
	const base = process.env["NEXT_PUBLIC_ART_BASE_URL"];
	if (base === undefined || base === "") return `/sprites/placeholder/${file}`;

	return `${base.replace(/\/$/, "")}/${file}`;
}
