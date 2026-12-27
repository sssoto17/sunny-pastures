import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useState,
	useSyncExternalStore,
	type CSSProperties,
} from "react";

import { findArtUrl, isArtSet } from "@/client/art";
import { readSpriteScale, Sprite, useSprite, type SpriteId } from "@/client/sprites";
import { useFarmShallow } from "@/client/store/context";
import { spriteGhostClass } from "@/components/ui";

import {
	createHitBoard,
	readPicturePixels,
	type HitBoard,
	type PictureMask,
	type Size,
} from "./board";
import {
	findPicturePart,
	isComposed,
	listFirstParts,
	listShownParts,
	selectOwnerSizes,
	type Decoration,
} from "./decorations";
import { findTileMask, mirrorMask, placePicture, traceMask, type HitShape } from "./hits";
import { findFootprintBox, lots, type Lot } from "./lots";
import { DecorationPicture } from "./scenery";
import type { Rect } from "./world";

// A lot's picture and its hit areas (#1207; ADR-0010, "Hit areas"): the picture's visible pixels
// and the lot's tile, each a box in the lot's button that takes pointer events through its
// `clip-path`, while the picture itself takes none. The tile comes last, over the picture, so a
// swipe's `elementFromPoint` on a plot's tile finds the tile (#1091). A lot may also have parts,
// props that draw as decorations but hit-test as its picture (#952): a pen and the dairy (#1497),
// which the pack has no building for, are composed of them, and the order stall has a basket.

/** The map's one hit board, made with its first render and kept for its life. */
export function useHitBoard(): HitBoard {
	const [board] = useState(() => createHitBoard(readPicturePixels));
	return board;
}

export interface LotPictureProps {
	readonly lot: Lot;
	/** The lot's index in `lots`: its place in the stack among lots of the same depth. */
	readonly order: number;
	readonly sprite: SpriteId;
	readonly name: string;
	readonly board: HitBoard;
}

/**
 * What stands on a bought lot: its picture and the boxes over the parts it shows, so a prop that
 * waits for its trough upgrade takes no press before it is drawn (#1241). A composed lot with
 * the art set is its parts alone (#952, decision 4; the dairy, #1497): its button keeps its name,
 * and its placeholder is hidden. With the art unset, a part has nothing to draw, so the lot keeps
 * its picture or placeholder.
 */
export function LotPictures(props: LotPictureProps) {
	const { lot, order, name, board } = props;
	const sizes = useFarmShallow(selectOwnerSizes);
	const parts = isArtSet() ? listShownParts(lot, sizes) : [];
	return (
		<>
			{isArtSet() && isComposed(lot) ? (
				<span className="sr-only">{name}</span>
			) : (
				<LotPicture {...props} />
			)}
			{parts.map((part) => (
				<LotPart key={part.key} lot={lot} order={order} part={part} board={board} />
			))}
		</>
	);
}

/**
 * A lot's sprite, loaded with `crossOrigin` as every sprite is, and the box over its visible
 * pixels once its mask is read. Until then, or if it can't be read, only the tile takes a press.
 */
function LotPicture({ lot, order, sprite, name, board }: LotPictureProps) {
	const { src, isArt, onError } = useSprite(sprite);
	const { width } = findFootprintBox(lot);
	const fit = useMemo(() => findFit(isArt ? sprite : width), [isArt, sprite, width]);
	const picture = useMask(board, src, fit);
	const placed = useMemo(
		() => (picture === null ? null : placeOnLot(lot, picture, isArt)),
		[lot, picture, isArt],
	);
	// The board is the outside world here: the lots in front read it for their bare tiles.
	useLayoutEffect(() => {
		board.report(order, placed === null ? null : { lot, order, shape: placed.shape });
		return () => {
			board.report(order, null);
		};
	}, [board, lot, order, placed]);

	return (
		<>
			<img
				alt={name}
				src={src}
				crossOrigin="anonymous"
				// Buildings and lots before the decorations, which load lazily at low priority (#1256).
				fetchPriority="high"
				draggable={false}
				onError={onError}
				{...findPictureSize(lot, sprite, isArt)}
			/>
			{placed !== null && (
				<span aria-hidden data-lot-picture="" style={findHitStyle(placed.box, placed.path)} />
			)}
		</>
	);
}

export interface LotGhostProps {
	readonly lot: Lot;
}

/**
 * The building to come on a lot you can buy at your Level (#1240's Resolution): its own picture,
 * drawn where it will stand, which for the dairy is its storehouse's place (#1497), in the
 * SpriteButton's ghost look, which follows the lot's hover and its offer (#1345). It takes no press:
 * the lot's tile and its tag do. A pen has no picture of its own, so its ghost is its parts.
 */
export function LotGhost({ lot }: LotGhostProps) {
	if (lot.kind === "pen" && isArtSet()) return <PenGhost lot={lot} />;

	return (
		<Sprite
			id={lot.sprite}
			alt=""
			aria-hidden
			data-lot-ghost=""
			draggable={false}
			className={spriteGhostClass}
			sizeFor={(isArt) => findGhostSize(lot, isArt)}
		/>
	);
}

/**
 * A pen's ghost: the parts it shows once bought (#952), each where it will stand. The look is on
 * the group, not on each part, so parts that overlap fade as one picture. Its origin is the map's,
 * which the parts are placed from.
 */
function PenGhost({ lot }: LotGhostProps) {
	const { x, y } = findFootprintBox(lot);
	return (
		<span
			aria-hidden
			className={spriteGhostClass}
			style={{ position: "absolute", left: -x, top: -y }}
		>
			{listFirstParts(lot).map((part) => (
				<DecorationPicture key={part.key} decoration={part} data-lot-ghost="" />
			))}
		</span>
	);
}

interface LotPartProps {
	readonly lot: Lot;
	readonly order: number;
	readonly part: Decoration;
	readonly board: HitBoard;
}

/**
 * The box over one part's visible pixels, in its lot's button (#952): read as a picture's mask, at
 * the size the part is drawn, mirrored if it is flipped, and reported to the board under its own
 * key, so a lot in front leaves its bare tile to it as to a picture (#1207, rule 2). The part
 * itself draws among the decorations (`scenery.tsx`), at its own depth.
 */
function LotPart({ lot, order, part, board }: LotPartProps) {
	const fit = useMemo(() => scaleBy(part.scale), [part.scale]);
	const picture = useMask(board, findArtUrl(part.path) ?? "", fit, String(part.scale));
	const placed = useMemo(
		() => (picture === null ? null : placePart(lot, part, picture)),
		[lot, part, picture],
	);
	useLayoutEffect(() => {
		board.report(part.key, placed === null ? null : { lot, order, shape: placed.shape });
		return () => {
			board.report(part.key, null);
		};
	}, [board, lot, order, part.key, placed]);

	if (placed === null) return null;

	return (
		<span aria-hidden data-lot-part={part.key} style={findHitStyle(placed.box, placed.path)} />
	);
}

export interface LotTileProps {
	readonly lot: Lot;
	readonly order: number;
	readonly board: HitBoard;
}

/**
 * The lot's tile: its diamond, less where a piece behind it shows over it (#1207, rule 2). Named
 * by kind and index, so a swipe across the field finds the plot under the pointer (#1091).
 */
export function LotTile({ lot, order, board }: LotTileProps) {
	const shapes = useSyncExternalStore(board.subscribe, board.readShapes, board.readShapes);
	const mask = useMemo(() => findTileMask(lot, order, shapes), [lot, order, shapes]);
	const { width, height } = findFootprintBox(lot);
	return (
		<span
			aria-hidden
			data-lot-tile={lot.kind}
			data-lot-index={lot.index}
			style={{
				...findHitStyle({ x: 0, y: 0, width, height }, mask === null ? null : traceMask(mask)),
				...(mask === null ? { clipPath: diamond } : {}),
			}}
		/>
	);
}

/** The tile's diamond, which fills its box (#699). */
const diamond = "polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)";

/**
 * Real art (#950, decision 4): its natural size × its manifest scale (#951), with its bottom
 * centre on the footprint's bottom corner. No `width` or `height`, so the browser supplies the size
 * and no anchor file is needed; `maxWidth` undoes the reset that would shrink it to the button's
 * box.
 */
function findArtStyle(sprite: SpriteId): CSSProperties {
	return {
		position: "absolute",
		left: "50%",
		bottom: 0,
		maxWidth: "none",
		transform: `translateX(-50%) scale(${String(readSpriteScale(sprite))})`,
		transformOrigin: "bottom center",
	};
}

/**
 * Where a lot's picture is drawn in its box: art at its natural size × its scale, bottom centre on
 * the footprint's bottom corner; a placeholder in a fixed square, as wide as the footprint and
 * centred on it, as is art that failed to load and fell back to one (#1036).
 */
function findPictureSize(
	lot: Lot,
	sprite: SpriteId,
	isArt: boolean,
): { width?: number; height?: number; style: CSSProperties } {
	if (isArt) return { style: findArtStyle(sprite) };

	const { width, height } = findFootprintBox(lot);
	return { width, height: width, style: { position: "absolute", top: (height - width) / 2 } };
}

/** A ghost's place: its lot's picture's, or where the part that is the picture stands (#1497). */
function findGhostSize(lot: Lot, isArt: boolean): ReturnType<typeof findPictureSize> {
	const size = findPictureSize(lot, lot.sprite, isArt);
	const part = isArt ? findPicturePart(lot) : null;
	if (part === null) return size;

	const { x, y, height } = findFootprintBox(lot);
	return { style: { ...size.style, left: part.x - x, bottom: y + height - part.y } };
}

/**
 * How a picture is drawn: art (a sprite) at its natural size × its scale, a placeholder in a
 * square `drawnAs` px wide, the lot's width.
 */
function findFit(drawnAs: SpriteId | number): (natural: Size) => Size {
	if (typeof drawnAs === "number") return () => ({ width: drawnAs, height: drawnAs });

	return scaleBy(readSpriteScale(drawnAs));
}

/** A picture's size on the map: its natural size × the scale it is drawn at. */
function scaleBy(scale: number): (natural: Size) => Size {
	return ({ width, height }) => ({ width: width * scale, height: height * scale });
}

/**
 * `src`'s mask from the board, read at the size `fit` gives, once per `size` (`board.ts`); null
 * before it is read, and if it can't be. `fit` must be stable, as a memo gives it.
 */
function useMask(
	board: HitBoard,
	src: string,
	fit: (natural: Size) => Size,
	size?: string,
): PictureMask | null {
	const [read, setRead] = useState<{ src: string; mask: PictureMask | null } | null>(null);
	useEffect(() => {
		// A newer file, or the lot leaving the map, drops a read still under way.
		const live = { isLive: true };
		void (async () => {
			const mask = await board.readMask(src, fit, size);
			if (live.isLive) setRead({ src, mask });
		})();
		return () => {
			live.isLive = false;
		};
	}, [board, src, fit, size]);
	return read?.src === src ? read.mask : null;
}

/**
 * The picture's box in the lot's button and its shape on the map: art stands bottom centre on the
 * footprint's bottom corner, a placeholder's square is centred on the footprint (#950).
 */
function placeOnLot(
	lot: Lot,
	picture: PictureMask,
	isArt: boolean,
): { box: Rect; shape: HitShape; path: string } {
	const footprint = findFootprintBox(lot);
	const x = (footprint.width - picture.width) / 2;
	const y = isArt ? footprint.height - picture.height : (footprint.height - picture.height) / 2;
	const shape = placePicture(
		lot,
		{ x: footprint.x + x, y: footprint.y + y, mask: picture.mask },
		lots.filter((each) => each.kind === "plot"),
	);
	const box = { x, y, width: picture.width, height: picture.height };
	return { box, shape, path: traceMask(shape.mask) };
}

/**
 * A part's box in its lot's button and its shape on the map: it stands bottom centre on its
 * position, as it is drawn (`decorations.ts`).
 */
function placePart(
	lot: Lot,
	part: Decoration,
	picture: PictureMask,
): { box: Rect; shape: HitShape; path: string } {
	const footprint = findFootprintBox(lot);
	const mask = part.isFlipped ? mirrorMask(picture.mask) : picture.mask;
	const x = part.x - picture.width / 2;
	const y = part.y - picture.height;
	const box = {
		x: x - footprint.x,
		y: y - footprint.y,
		width: picture.width,
		height: picture.height,
	};
	return { box, shape: { x, y, mask }, path: traceMask(mask) };
}

/** A box in the lot's button that takes pointer events only inside `path`, in its own px. */
function findHitStyle(box: Rect, path: string | null): CSSProperties {
	return {
		position: "absolute",
		left: box.x,
		top: box.y,
		width: box.width,
		height: box.height,
		pointerEvents: "auto",
		...(path === null ? {} : { clipPath: `path("${path}")` }),
	};
}
