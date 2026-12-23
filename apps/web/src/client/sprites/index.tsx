// The sprite manifest (ADR-0010, section 7): every picture the map and the panels draw has an id
// here, and the id maps to one file name and, where its pack's pixel scale differs, a map scale.
// The same name is the placeholder's file in git and the real sprite's file in the art bucket, so
// swapping the art needs no code change. The name carries no extension: the placeholders are SVG
// and the real art is WebP (#1035; PNG before, #943), so `spriteUrl` adds the one its source serves.

import { useEffect, useState, type ComponentProps } from "react";

import { decodePicture, preloadSprites, waitForVisiblePictures } from "./pictures";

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
	| "eggBasket"
	| "milkPail"
	| "bread"
	| "cookies"
	| "cream"
	| "butter"
	| "cheese"
	| "strawberryCake"
	| "chickenPen"
	| "chicken"
	| "cow"
	| "cowPen"
	| "feedMill"
	| "bakery"
	| "dairy"
	| "coins"
	| "xp"
	| "barn"
	| "silo"
	| "orderBoard"
	| "veggieCrate"
	| "grassTile"
	| "barnBuilding"
	| "orderStall"
	| "pitchfork"
	| "bell";

/**
 * One sprite: its file name without the extension, relative to the art base URL (as `<name>.webp`)
 * or to `/sprites/placeholder/` (as `<name>.svg`), and the factor the map draws its real art at.
 * `scale` is set only where a pack's pixel scale doesn't fit the default (#951). `isSheet` marks art
 * that is a row of 6 square cells: `Sprite` draws the first one.
 */
interface SpriteEntry {
	readonly name: string;
	readonly scale?: number;
	readonly isSheet?: true;
}

/** Every sprite's entry. */
export const spriteManifest = {
	plotEmpty: { name: "plot-empty" },
	wheat1: { name: "wheat-1" },
	wheat2: { name: "wheat-2" },
	wheat3: { name: "wheat-3" },
	corn1: { name: "corn-1" },
	corn2: { name: "corn-2" },
	corn3: { name: "corn-3" },
	strawberries1: { name: "strawberries-1" },
	strawberries2: { name: "strawberries-2" },
	strawberries3: { name: "strawberries-3" },
	wheat: { name: "wheat" },
	corn: { name: "corn" },
	strawberries: { name: "strawberries" },
	chickenFeed: { name: "chicken-feed" },
	cowFeed: { name: "cow-feed" },
	// The egg, the milk and the cheese are from the pen animals' pack, in the art export's folder of
	// icons; it has no cream or butter, so those keep their own pictures (admin, #1239).
	egg: { name: "icons/egg" },
	milk: { name: "icons/milk" },
	// A pen's eggs and milk waiting on the map, on its goods token only (#1365).
	eggBasket: { name: "icons/egg-basket" },
	milkPail: { name: "icons/milk-pail" },
	bread: { name: "bread" },
	cookies: { name: "cookies" },
	cream: { name: "cream" },
	butter: { name: "butter" },
	cheese: { name: "icons/cheese" },
	strawberryCake: { name: "strawberry-cake" },
	chickenPen: { name: "chicken-pen" },
	// The pens' own animals (#1238): the pack has no stills, so the first idle frame stands in.
	chicken: { name: "animals/chicken/chicken-idle-side", isSheet: true },
	cow: { name: "animals/cow/cow-idle-side", isSheet: true },
	cowPen: { name: "cow-pen" },
	feedMill: { name: "feed-mill" },
	bakery: { name: "bakery" },
	dairy: {
		name: "dairy",
		// From Arti's Miscellaneous Icons Pack, a sheet with its own pixel scale (#951): the admin's
		// crop is 404 px at its widest at the pack's size, a third of that in the v3 export (#1274),
		// drawn here at 205 px, a little inside the footprint-2 diamond's 256 px (#1040). That
		// widest part is centred at the crop's bottom, so the default anchor fits it.
		scale: (3 * 205) / 404,
	},
	coins: { name: "coins" },
	xp: { name: "xp" },
	barn: { name: "barn" },
	silo: { name: "silo" },
	orderBoard: { name: "order-board" },
	// The order board's crate (#1147): the HUD's Orders tile and the corner of the board's dialog.
	veggieCrate: { name: "veggie-crate" },
	grassTile: { name: "grass-tile" },
	barnBuilding: { name: "barn-building" },
	orderStall: { name: "order-stall" },
	// The harvest cursor (#1174, #1186), in the art export's folder of props.
	pitchfork: { name: "props/pitchfork" },
	// The order stall's bell (#1353), from the Farm Animals HD pack, in the art export's icons folder.
	bell: { name: "icons/bell" },
} as const satisfies Record<SpriteId, SpriteEntry>;

/**
 * Where a sprite's file is served from: the real art, `NEXT_PUBLIC_ART_BASE_URL/<name>.webp`, when
 * that variable is set and not empty, else the placeholder SVG committed under
 * `public/sprites/placeholder/`. A trailing slash on the base URL is ignored. Next inlines the
 * variable into the browser bundle at build time; `pnpm dev` sets it for a local art folder (#943).
 */
export function spriteUrl(id: SpriteId): string {
	return findArtUrl(`${spriteManifest[id].name}.webp`) ?? placeholderUrl(id);
}

/**
 * Every sprite's art URL, from the manifest, once each: what the game can switch to, which the
 * background preload fetches (#1295). Empty while the art is unset.
 */
export function listSpriteUrls(): string[] {
	if (!isArtSet()) return [];

	return Object.keys(spriteManifest).filter(isSpriteId).map(spriteUrl);
}

/** The longest the loading screen waits for the first view's pictures, in ms (#1295). */
export const pictureWaitCap = 5_000;

/**
 * Waits until every picture the map's first view draws has loaded and decoded, a frame after the
 * call, at most `pictureWaitCap` (#1295). Call it once the farm is laid out under the loading
 * screen.
 */
export async function waitForFirstView(): Promise<void> {
	await waitForVisiblePictures(pictureWaitCap);
}

/**
 * Preloads every sprite in `listSpriteUrls` the page doesn't draw yet, once each, at low priority
 * in idle time, and holds it until the returned cancel (#1295). Nothing while the art is unset.
 */
export function preloadAllSprites(): () => void {
	return preloadSprites(listSpriteUrls());
}

/**
 * Where `path`, a file in the art bucket with its extension (`props/tree_3.webp`), is served from:
 * `NEXT_PUBLIC_ART_BASE_URL/<path>`; null while the art is unset. For pictures with no placeholder,
 * the map's decorations (#1179), which draw nothing without the art.
 */
export function findArtUrl(path: string): string | null {
	if (!isArtSet()) return null;

	return `${readArtBase().replace(/\/$/, "")}/${path}`;
}

/** The feeding trough's art; null while the art is unset, when its pen's feed stands in (#1263, #1486). */
export function findTroughArt(): string | null {
	return findArtUrl("props/feed_trough_1.webp");
}

/** What `useSprite` gives an `<img>`: the file to draw, whether it is the art, and its error handler. */
interface SpriteSource {
	readonly src: string;
	readonly isArt: boolean;
	readonly onError: () => void;
}

/**
 * `spriteUrl(id)`, falling back to the placeholder SVG once the art fails to load (a 404 or a
 * network error, #1036): pass `onError` to the `<img>` that loads `src`. The failed URL is
 * remembered, so the swap happens once, a failing placeholder changes nothing (no retry loop), and
 * another sprite (a crop's next stage) tries its own art again. When `id` turns to other art, the
 * old picture stays drawn until the new one has decoded, then the two swap in one frame, so the
 * map never shows grass where the picture was (#1295).
 * Pattern: a hook owning the fallback, so every drawing shares one rule. Rejected: an `onerror`
 * that rewrites `img.src` in the DOM, which React would undo on the next render and which can't
 * tell the map to lay the placeholder out as one.
 */
export function useSprite(id: SpriteId): SpriteSource {
	const [failedUrl, setFailedUrl] = useState<string | null>(null);
	const url = spriteUrl(id);
	const isArt = isArtSet() && url !== failedUrl;
	const shown = useDecodedSwap({ src: isArt ? url : placeholderUrl(id), isArt });
	function handleError() {
		if (shown.isArt) setFailedUrl(shown.src);
	}

	return { ...shown, onError: handleError };
}

export interface SpriteProps extends Omit<ComponentProps<"img">, "src" | "onError"> {
	readonly id: SpriteId;
	readonly alt: string;
	/** Props that depend on what is drawn: the map sizes real art and placeholders apart (#950). */
	readonly sizeFor?: (isArt: boolean) => ComponentProps<"img">;
}

/**
 * A sprite's `<img>`, through `useSprite`: every sprite the HUD draws is one (#1036); the map's
 * lots draw theirs with their hit areas (`map/picture.tsx`). Every sprite loads with `crossOrigin`,
 * as the map reads its pictures' pixels, so the browser never caches a copy a canvas would refuse
 * (#1207).
 */
export function Sprite({ id, sizeFor, ...props }: SpriteProps) {
	const { src, isArt, onError } = useSprite(id);
	const entry: SpriteEntry = spriteManifest[id];
	if (isArt && entry.isSheet) {
		return <FirstCell src={src} alt={props.alt} className={props.className} onError={onError} />;
	}

	return (
		<img {...props} {...sizeFor?.(isArt)} src={src} crossOrigin="anonymous" onError={onError} />
	);
}

interface FirstCellProps {
	readonly src: string;
	readonly alt: string;
	readonly className: string | undefined;
	readonly onError: () => void;
}

/**
 * A sheet's first cell as a still picture, whatever the cell's size. Pattern: an SVG that clips the
 * sheet to one cell, since it keeps its shape in any box as a contained `<img>` does. Rejected:
 * `object-fit: cover` on the `<img>`, which shows part of the next cell in a box that isn't square.
 */
function FirstCell({ src, alt, className, onError }: FirstCellProps) {
	const name = alt === "" ? { "aria-hidden": true } : { role: "img", "aria-label": alt };
	return (
		<svg viewBox="0 0 1 1" className={className} {...name}>
			<image
				href={src}
				width={6}
				height={1}
				preserveAspectRatio="none"
				crossOrigin="anonymous"
				onError={onError}
			/>
		</svg>
	);
}

/**
 * Whether the real art is served: `NEXT_PUBLIC_ART_BASE_URL` is set and not empty. The map draws
 * real sprites at their natural size × `readSpriteScale` and placeholders in a fixed box, so it asks
 * this (#950).
 */
export function isArtSet(): boolean {
	return readArtBase() !== "";
}

/**
 * The factor the map draws `id`'s real art at, from its natural size: its entry's `scale`, else
 * `defaultArtScale`, which fits LeviArt's art to the 128 × 74 px grid (ADR-0010, "Mood"; #950,
 * decision 4). The WebP exports are a third of the pack exports' pixel size (#1067, #1274).
 * Placeholders ignore it: they are drawn in a fixed box.
 */
export function readSpriteScale(id: SpriteId): number {
	const entry: SpriteEntry = spriteManifest[id];
	return entry.scale ?? defaultArtScale;
}

/**
 * The map's default factor on a sprite's natural size: the v3 export, a third of the pack's size,
 * fits the grid at 1/2 (#1274), so the map draws the same px from a ninth of the pixels.
 */
export const defaultArtScale = 1 / 2;

const penAnimals: Readonly<Record<string, SpriteId>> = { chickenPen: "chicken", cowPen: "cow" };

/**
 * The animal that stands for pen `id` in the HUD and the panels, since the art has no picture of a
 * whole pen (its parts are drawn apart on the map, #952); null for any other id.
 */
export function findPenAnimal(id: string): SpriteId | null {
	return penAnimals[id] ?? null;
}

/** Whether `id` names a sprite: a crop's stage is looked up by a name built from its id. */
export function isSpriteId(id: string): id is SpriteId {
	return Object.hasOwn(spriteManifest, id);
}

/** What an `<img>` draws: its file and whether it is the art. */
interface Shown {
	readonly src: string;
	readonly isArt: boolean;
}

/**
 * `next`, except while `next` is art not yet decoded: then the picture drawn before it (#1295). A
 * placeholder, or the fallback to one, is drawn at once, as before. A failed decode swaps too, so
 * the `<img>`'s own error falls back.
 */
function useDecodedSwap(next: Shown): Shown {
	const [shown, setShown] = useState(next);
	const isHeld = next.isArt && shown.src !== next.src;
	// Set while rendering, React's pattern for state that follows a prop: no extra frame.
	if (!isHeld && (shown.src !== next.src || shown.isArt !== next.isArt)) setShown(next);
	const { src } = next;
	useEffect(() => {
		if (!isHeld) return;

		const live = { isLive: true };
		void (async () => {
			await decodePicture(src);
			if (live.isLive) setShown({ src, isArt: true });
		})();
		return () => {
			live.isLive = false;
		};
	}, [isHeld, src]);
	return isHeld ? shown : next;
}

function placeholderUrl(id: SpriteId): string {
	return `/sprites/placeholder/${spriteManifest[id].name}.svg`;
}

function readArtBase(): string {
	return process.env["NEXT_PUBLIC_ART_BASE_URL"] ?? "";
}
