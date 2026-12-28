// The sprite manifest (ADR-0010, section 7): every picture the map and the panels draw has an id
// here, and the id maps to one file name and, where its pack's pixel scale differs, a map scale.
// The same name is the placeholder's file in git and the real sprite's file in the art bucket, so
// swapping the art needs no code change. The name carries no extension: the placeholders are SVG
// and the real art is WebP (#1035; PNG before, #943), so `spriteUrl` adds the one its source serves.

import { useEffect, useState, useSyncExternalStore } from "react";
import type { ComponentProps, ReactNode } from "react";

import { findArtUrl, isArtSet } from "@/client/art";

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
	// The storehouse the map builds the dairy from (#1497), so its ghost and its pictures match it.
	dairy: { name: "props/hay_storehouse_2" },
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

	// Two sprites can share a file: the barn's icon and its building (#1037).
	return [...new Set(Object.keys(spriteManifest).filter(isSpriteId).map(spriteUrl))];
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
 * in idle time, and holds it until the returned cancel (#1295). The pictures that replace another
 * are asked for too, so a dialog that shows one draws it from its first frame. Nothing while the art
 * is unset.
 */
export function preloadAllSprites(): () => void {
	for (const name of artPictureNames) {
		const url = findArtUrl(name);
		if (url !== null) void requestArt(url, "low");
	}
	return preloadSprites(listSpriteUrls());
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

/** Art that is ready to draw: its file, and the handler for an `<img>` that still fails to load it. */
export interface DecodedArt {
	readonly src: string;
	readonly onError: () => void;
}

/**
 * `id`'s art once it has decoded; null before that, when it failed to load and while the art is
 * unset, so the caller keeps its own drawing until the art can replace it in one frame. For a
 * picture whose fallback isn't a placeholder file: the coin (#1037). Each file is asked for once per
 * page, however many pictures show it, and a failed one isn't retried until the page loads again.
 * Pattern: an external store that every picture of the file subscribes to, so they all swap
 * together and one that mounts later draws the art at once. Rejected: `useSprite`, which draws the
 * art's `<img>` before it knows that the file is there, so a missing file shows as a gap first.
 */
export function useDecodedArt(id: SpriteId): DecodedArt | null {
	return useDecodedFile(`${spriteManifest[id].name}.webp`);
}

/**
 * The art's pictures for one place each, which stand in for what the place shows without them: no
 * placeholder, so they are no sprites. The order list (the Orders heading, the XP card), the level-up's
 * crate shut and open, and the upgrade picture.
 */
export const artPictureNames = [
	"order-list.webp",
	"level-crate.webp",
	"level-crate-open.webp",
	"upgrade.webp",
] as const;

export interface ArtPictureProps {
	readonly name: (typeof artPictureNames)[number];
	/** What the place shows until the file has decoded, and when there is no such file. */
	readonly fallback: ReactNode;
	readonly className?: string;
}

/** One of `artPictureNames` in place of `fallback`, as `useDecodedArt` swaps it. Decoration only. */
export function ArtPicture({ name, fallback, className }: ArtPictureProps) {
	const art = useDecodedFile(name);
	if (art === null) return fallback;

	return (
		<img
			src={art.src}
			alt=""
			aria-hidden
			className={className}
			crossOrigin="anonymous"
			// Drawn in the frame it mounts in, so the swap leaves no gap.
			decoding="sync"
			onError={art.onError}
		/>
	);
}

/** `useDecodedArt` by the name the game calls the file. */
function useDecodedFile(name: string): DecodedArt | null {
	const url = findArtUrl(name);
	const isReady = useSyncExternalStore(
		subscribeToArt,
		() => url !== null && readyArt.has(url),
		() => false,
	);
	useEffect(() => {
		if (url !== null) void requestArt(url);
	}, [url]);
	if (url === null || !isReady) return null;

	return {
		src: url,
		onError() {
			readyArt.delete(url);
			notifyArtListeners();
		},
	};
}

/** The art files `useDecodedArt` has asked for, and those of them that can be drawn. */
const requestedArt = new Set<string>();
const readyArt = new Set<string>();
const artListeners = new Set<() => void>();

function subscribeToArt(listener: () => void): () => void {
	artListeners.add(listener);
	return () => {
		artListeners.delete(listener);
	};
}

function notifyArtListeners(): void {
	for (const listener of artListeners) listener();
}

async function requestArt(url: string, priority: "high" | "low" = "high"): Promise<void> {
	if (requestedArt.has(url)) return;

	requestedArt.add(url);
	if (!(await decodePicture(url, priority))) return;

	readyArt.add(url);
	notifyArtListeners();
}

function placeholderUrl(id: SpriteId): string {
	return `/sprites/placeholder/${spriteManifest[id].name}.svg`;
}
