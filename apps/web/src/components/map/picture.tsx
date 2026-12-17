import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useState,
	useSyncExternalStore,
	type CSSProperties,
} from "react";

import { readSpriteScale, useSprite, type SpriteId } from "@/client/sprites";

import {
	createHitBoard,
	readPicturePixels,
	type HitBoard,
	type PictureMask,
	type Size,
} from "./board";
import { findTileMask, placePicture, traceMask, type HitShape } from "./hits";
import { findFootprintBox, lots, type Lot } from "./lots";

// A lot's picture and its hit areas (#1207; ADR-0010, "Hit areas"): the picture's visible pixels
// and the lot's tile, each a box in the lot's button that takes pointer events through its
// `clip-path`, while the picture itself takes none. The tile comes last, over the picture, so a
// swipe's `elementFromPoint` on a plot's tile finds the tile (#1091).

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
 * A lot's sprite, loaded with `crossOrigin` as every sprite is, and the box over its visible
 * pixels once its mask is read. Until then, or if it can't be read, only the tile takes a press.
 */
export function LotPicture({ lot, order, sprite, name, board }: LotPictureProps) {
	const { src, isArt, onError } = useSprite(sprite);
	const { width, height } = findFootprintBox(lot);
	const picture = useMask(board, src, isArt ? sprite : width);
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
				draggable={false}
				onError={onError}
				// A placeholder keeps a fixed square, as wide as the footprint and centred on it; so does
				// art that failed to load and fell back to one (#1036).
				{...(isArt
					? { style: findArtStyle(sprite) }
					: { width, height: width, style: { position: "absolute", top: (height - width) / 2 } })}
			/>
			{placed !== null && (
				<span aria-hidden data-lot-picture="" style={findHitStyle(placed.box, placed.path)} />
			)}
		</>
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
 * How a picture is drawn: art (a sprite) at its natural size × its scale, a placeholder in a
 * square `drawnAs` px wide, the lot's width.
 */
function findFit(drawnAs: SpriteId | number): (natural: Size) => Size {
	if (typeof drawnAs === "number") return () => ({ width: drawnAs, height: drawnAs });

	const scale = readSpriteScale(drawnAs);
	return ({ width, height }) => ({ width: width * scale, height: height * scale });
}

/** `src`'s mask from the board, once it is read; null before, and if it can't be read. */
function useMask(board: HitBoard, src: string, drawnAs: SpriteId | number): PictureMask | null {
	const [read, setRead] = useState<{ src: string; mask: PictureMask | null } | null>(null);
	useEffect(() => {
		// A newer file, or the lot leaving the map, drops a read still under way.
		const live = { isLive: true };
		void (async () => {
			const mask = await board.readMask(src, findFit(drawnAs));
			if (live.isLive) setRead({ src, mask });
		})();
		return () => {
			live.isLive = false;
		};
	}, [board, src, drawnAs]);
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
): { box: HitShape & Size; shape: HitShape; path: string } {
	const footprint = findFootprintBox(lot);
	const x = (footprint.width - picture.width) / 2;
	const y = isArt ? footprint.height - picture.height : (footprint.height - picture.height) / 2;
	const shape = placePicture(
		lot,
		{ x: footprint.x + x, y: footprint.y + y, mask: picture.mask },
		lots.filter((each) => each.kind === "plot"),
	);
	const box = { x, y, width: picture.width, height: picture.height, mask: shape.mask };
	return { box, shape, path: traceMask(shape.mask) };
}

/** A box in the lot's button that takes pointer events only inside `path`, in its own px. */
function findHitStyle(
	box: { x: number; y: number; width: number; height: number },
	path: string | null,
): CSSProperties {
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
