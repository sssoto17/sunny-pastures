"use client";

import { LocateFixed, ZoomIn, ZoomOut } from "lucide-react";
import {
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type FocusEvent,
	type KeyboardEvent,
	type ReactElement,
	type ReactNode,
	type UIEvent,
} from "react";

import type { Action } from "@sunny-pastures/sim";

import { readSpriteScale, Sprite, useSprite, type SpriteId } from "@/client/sprites";
import { useFarmShallow } from "@/client/store/context";
import { useHudInset, type HudInset } from "@/components/layout";
import { Badge, Coin, focusFrameClass, IconButton, SpriteButton, Tray } from "@/components/ui";

import { LotGoodsToken, type GoodsFlight } from "./collect";
import { decorations, findDecorationReach } from "./decorations";
import { useGestures } from "./gestures";
import {
	findFootprintBox,
	findStartingFrame,
	lotDepth,
	lots,
	selectLotLook,
	tileSize,
	type Lot,
} from "./lots";
import { LotSale } from "./sale";
import { Scenery } from "./scenery";
import {
	bringIntoView,
	clampView,
	findBleed,
	findDoubleTapView,
	frameRect,
	fromScreen,
	panBy,
	panStep,
	startingFill,
	toTransform,
	zoomAt,
	zoomStep,
	type Point,
	type View,
	type Visible,
} from "./view";
import { findGroundStyle, findWorld, type Rect } from "./world";

export type { GoodsFlight } from "./collect";
export type { Lot } from "./lots";

/**
 * The farm map (ADR-0010, "Rendering: DOM map"): one container that fills the viewport, in any
 * orientation, holding every lot as a `Button` placed by its isometric coordinates, on a field of
 * grass that runs past the screen (#950). The content moves by one CSS transform, so panning and
 * zooming never reflow it, and every move is clamped to the field, so its edge never shows.
 * Pattern: a camera (`View`) over a fixed scene, with the keys, the buttons and the pointer all
 * producing the next `View`.
 * Rejected: a canvas, which would need its own hit-testing and accessibility tree.
 */
export interface FarmMapProps {
	/**
	 * Wraps a lot's `Button`, so a screen can open its own UI from it (a plot's popover, #601);
	 * by default the button stands alone.
	 */
	readonly renderLot?: (lot: Lot, button: ReactElement) => ReactNode;
	/** The farm's Level, from 1: what decides whether a lot for sale can be bought (#602). */
	readonly level: number;
	/** Called with the action a lot's "Buy" sends (`buyPen`, `buyFacility`). */
	readonly onBuy: (action: Action) => void;
	/** False while the game reconnects, which disables "Buy" (MUST-12.5); true by default. */
	readonly canAct?: boolean;
	/**
	 * Called when a bought lot is pressed, to open the building's own UI (F10, F11); left out
	 * until those exist.
	 */
	readonly onOpen?: (lot: Lot) => void;
	/** Called as a tap on a goods token sends its pieces flying to Storage (#1054). */
	readonly onCollect?: (flight: GoodsFlight) => void;
}

// The map handles every touch gesture itself (`touch-none`), so the browser doesn't scroll or zoom
// the page. It fills the screen, so its keyboard focus ring sits inside its edge (#612). It is
// grass behind the ground, so nothing but the field shows before the first clamp (#950).
// The grass is the scene's own colour (DESIGN.md, "Scene"); the ring is the atoms' (#1016).
const containerClass = `fixed inset-0 touch-none overflow-hidden bg-scene-grass data-dragging:cursor-grabbing data-dragging:**:cursor-grabbing ${focusFrameClass}`;

const contentStyle: CSSProperties = {
	position: "absolute",
	left: 0,
	top: 0,
	transformOrigin: "0 0",
};

/** The closed hand, only while a drag moves the map (#1132's Resolution; #1177). */
function draggingAttribute(isDragging: boolean) {
	return isDragging ? { "data-dragging": "" } : {};
}

// The world holds the decorations too, so its edge never cuts the outermost one off (#1179).
const world = findWorld(lots, decorations.map(findDecorationReach));
const startingFrame = findStartingFrame();

/**
 * The content moved by the camera, with the zoom as `--map-zoom`, by which the goods tokens grow
 * back so they keep a 44 px tap area at every zoom (#1054).
 */
function findContentStyle(view: View): CSSProperties & Record<"--map-zoom", string> {
	return { ...contentStyle, transform: toTransform(view), "--map-zoom": String(view.scale) };
}

/** The view and how far the ground reaches past the world at it, set together by the clamp. */
interface Camera {
	readonly view: View;
	readonly bleed: number;
}

const initialCamera: Camera = { view: { x: 0, y: 0, scale: 1 }, bleed: 0 };

const noInset: HudInset = { top: 0, right: 0, bottom: 0, left: 0 };

export function FarmMap({
	level,
	onBuy,
	canAct = true,
	onOpen,
	onCollect,
	renderLot = showButton,
}: FarmMapProps) {
	const container = useRef<HTMLDivElement>(null);
	// The HUD's box, from `Game`'s layout context (#1017): null until the HUD first publishes it.
	const hudInset = useHudInset();
	// The inset the camera last framed or clamped in, read by the camera's callbacks.
	const inset = useRef(noInset);
	const [{ view, bleed }, setCamera] = useState<Camera>(initialCamera);
	// Every camera move goes through the clamp (#950, decision 2): the gestures, the keys, the
	// buttons, recentring, bringing a lot into view, a resize and a change to the HUD's box. The
	// ground's bleed is set with it, from the same visible part (#1038).
	const setView = useCallback((update: (view: View) => View) => {
		setCamera((camera) => {
			const visible = readVisible(container.current, inset.current);
			const next = clampView(update(camera.view), visible, world);
			const size = readSize(container.current);
			return { view: next, bleed: findBleed(next, visible, world, size) };
		});
	}, []);
	// A double tap brings the spot closer, or goes back to the starting view (#1177).
	const handleDoubleTap = (at: Point) => {
		const visible = readVisible(container.current, inset.current);
		const starting = frameRect(startingFrame, visible, startingFill);
		setView((v) => findDoubleTapView(v, at, visible, starting));
	};
	const { gestures, isDragging } = useGestures(container, setView, handleDoubleTap);

	const containerCenter = useCallback(() => {
		const rect = container.current?.getBoundingClientRect();
		return { x: (rect?.width ?? 0) / 2, y: (rect?.height ?? 0) / 2 };
	}, []);
	const handleRecentre = useCallback(() => {
		// The starting lots, framed in the part of the map the HUD leaves visible, not on the whole
		// screen (#612), at a zoom that follows its size (#1039).
		setView(() =>
			frameRect(startingFrame, readVisible(container.current, inset.current), startingFill),
		);
	}, [setView]);
	// Only keyboard focus pans to a lot: opening a plot never pans the map (#1091).
	const isKeyboard = useIsKeyboard();
	// A goods token stands above its lot's art (#1133), so its focus pans to the token's own middle,
	// read from its box on screen; the lot's own focus pans to its footprint's middle.
	const handleLotFocus = useCallback(
		(lot: Lot, token: Element | null) => {
			if (!isKeyboard.current) return;

			const { x, y, width, height } = findFootprintBox(lot);
			const tile = { x: x + width / 2, y: y + height / 2 };
			const visible = readVisible(container.current, inset.current);
			const middle = token === null ? null : findScreenMiddle(token, container.current);
			setView((v) => {
				const point = middle === null ? tile : fromScreen(v, middle);
				return bringIntoView(v, point, visible, (tileSize.width / 2) * v.scale);
			});
		},
		[setView],
	);
	// The container hides its overflow, but the browser still scrolls it to show a focused lot
	// past its edge; the camera alone moves the map, so that scroll is undone at once.
	const handleScroll = (event: UIEvent<HTMLElement>) => {
		event.currentTarget.scrollTop = 0;
		event.currentTarget.scrollLeft = 0;
	};
	const handleZoom = (factor: number) => {
		setView((v) => zoomAt(v, factor, containerCenter()));
	};

	// A new HUD box changes the part of the map that is visible, so the view is clamped again: the
	// HUD's box can grow and shrink, as its rows wrap (#950). First of the effects, so the recentre
	// below frames in the new box too.
	useLayoutEffect(() => {
		inset.current = hudInset ?? noInset;
		setView((v) => v);
	}, [hudInset, setView]);

	// Once, before the first paint, so the farm opens on the starting lots; and once more when the
	// HUD, mounted after the map, first publishes the box it covers (#612).
	const hasHudInset = hudInset !== null;
	useLayoutEffect(() => {
		handleRecentre();
	}, [handleRecentre, hasHudInset]);

	// A resize changes the part of the map that is visible too, so the view is clamped again.
	useLayoutEffect(() => {
		const handleResize = () => {
			setView((v) => v);
		};
		const element = container.current;
		const observer = typeof ResizeObserver === "function" ? new ResizeObserver(handleResize) : null;
		if (element !== null) observer?.observe(element);
		return () => {
			observer?.disconnect();
		};
	}, [setView]);

	const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		// Leave browser shortcuts (Ctrl/Cmd +, -, 0 zoom; Alt+arrows history) alone.
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const next = keyToView(event.key);
		if (next === null) return;

		event.preventDefault();
		if (next === "recentre") handleRecentre();
		else if (next.type === "zoom") handleZoom(next.factor);
		else setView((v) => panBy(v, next.dx, next.dy));
	};

	return (
		<div
			ref={container}
			role="group"
			aria-label="Farm map"
			// Focusable, so the keys work before the player has tabbed to a lot (ADR-0010, accessibility bar).
			tabIndex={0}
			className={containerClass}
			onKeyDown={handleKeyDown}
			onScroll={handleScroll}
			{...gestures}
			{...draggingAttribute(isDragging)}
		>
			<div style={findContentStyle(view)}>
				<Ground world={world} bleed={bleed} />
				{/* The roads lie on the grass under every lot; the props stack with the lots (#1179). */}
				<Scenery layer="roads" />
				{lots.map((lot) => (
					<LotButton
						key={`${lot.kind}-${String(lot.index)}`}
						lot={lot}
						level={level}
						onBuy={onBuy}
						canAct={canAct}
						onOpen={onOpen}
						onCollect={onCollect}
						onFocusVisible={handleLotFocus}
						renderLot={renderLot}
					/>
				))}
				<Scenery layer="props" />
			</div>
			{/* The zoom and recentre buttons, on a tray in the bottom corner, clear of the home bar; a
			    phone has none, and pinches (#1132's Resolution; `phone`, globals.css). Its presses are
			    its own: a drag from it doesn't pan (#1206). */}
			<div className="phone:hidden" data-keeps-press="">
				<Tray>
					<IconButton
						label="Zoom in"
						onPress={() => {
							handleZoom(zoomStep);
						}}
					>
						<ZoomIn aria-hidden />
					</IconButton>
					<IconButton
						label="Zoom out"
						onPress={() => {
							handleZoom(1 / zoomStep);
						}}
					>
						<ZoomOut aria-hidden />
					</IconButton>
					<IconButton label="Recentre" onPress={handleRecentre}>
						<LocateFixed aria-hidden />
					</IconButton>
				</Tray>
			</div>
		</div>
	);
}

/**
 * Whether the last input was a key, not a pointer. A tap's popover hands focus back to its plot as
 * it closes, which a browser may count as focus-visible, so the map asks this before it pans to a
 * focused lot (#1091). Read on the whole page, so the Tab that moves focus from the HUD onto a lot
 * counts too. Pattern: a hook over two capture listeners, in a ref, so a key never re-renders.
 */
function useIsKeyboard(): { readonly current: boolean } {
	const isKeyboard = useRef(false);
	useLayoutEffect(() => {
		const handleKey = () => {
			isKeyboard.current = true;
		};
		const handlePointer = () => {
			isKeyboard.current = false;
		};
		document.addEventListener("keydown", handleKey, true);
		document.addEventListener("pointerdown", handlePointer, true);
		return () => {
			document.removeEventListener("keydown", handleKey, true);
			document.removeEventListener("pointerdown", handlePointer, true);
		};
	}, []);
	return isKeyboard;
}

/** The middle of `element`'s box on screen, in `container`'s px. */
function findScreenMiddle(element: Element, container: HTMLElement | null): Point | null {
	if (container === null) return null;

	const box = element.getBoundingClientRect();
	const origin = container.getBoundingClientRect();
	return { x: box.left + box.width / 2 - origin.left, y: box.top + box.height / 2 - origin.top };
}

/**
 * The part of the map the HUD leaves visible: the container less the inset the HUD publishes on
 * each side (#612, #1017, #1177).
 */
function readVisible(element: HTMLElement | null, inset: HudInset): Visible {
	const { width, height } = readSize(element);
	return {
		left: inset.left,
		top: inset.top,
		right: Math.max(inset.left, width - inset.right),
		bottom: Math.max(inset.top, height - inset.bottom),
	};
}

/** The container's size on screen, or none before it is laid out. */
function readSize(element: HTMLElement | null): {
	readonly width: number;
	readonly height: number;
} {
	const rect = element?.getBoundingClientRect();
	return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
}

/** Keyboard focus only: a tap already sees the lot, and panning would pull it from its popover. */
function isFocusVisible(element: Element): boolean {
	try {
		return element.matches(":focus-visible");
	} catch {
		return false;
	}
}

type KeyMove =
	| "recentre"
	| { readonly type: "zoom"; readonly factor: number }
	| { readonly type: "pan"; readonly dx: number; readonly dy: number };

/** What a key does to the view: `+`, `-`, `0` and the arrow keys; null for any other key. */
function keyToView(key: string): KeyMove | null {
	switch (key) {
		case "+":
		case "=":
			return { type: "zoom", factor: zoomStep };
		case "-":
			return { type: "zoom", factor: 1 / zoomStep };
		case "0":
			return "recentre";
		case "ArrowLeft":
			return { type: "pan", dx: panStep, dy: 0 };
		case "ArrowRight":
			return { type: "pan", dx: -panStep, dy: 0 };
		case "ArrowUp":
			return { type: "pan", dx: 0, dy: panStep };
		case "ArrowDown":
			return { type: "pan", dx: 0, dy: -panStep };
		default:
			return null;
	}
}

/**
 * A lot's hit area (#699; #950, decision 5): its footprint's diamond, which fills the button's box.
 * It sits inside the lot's button, so a press on it presses the button, while the rest of the lot,
 * its sprite included, lets presses through to the lot behind; tall art never takes a tap from the
 * lots behind it. Footprints don't overlap, so no point on the map belongs to two lots. Rejected:
 * `clip-path` on the button itself, which would also clip its focus ring.
 */
const footprintHitStyle: CSSProperties = {
	position: "absolute",
	left: 0,
	top: 0,
	clipPath: "polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)",
	pointerEvents: "auto",
};

interface GroundProps {
	readonly world: Rect;
	readonly bleed: number;
}

/**
 * The grass field, tiled as a CSS background. A background fires no error event, so a hidden
 * `<img>` inside it loads the same file and carries the event, to swap the field to the
 * placeholder tile (#1036).
 */
function Ground({ world, bleed }: GroundProps) {
	const { src, onError } = useSprite("grassTile");
	return (
		<div aria-hidden data-ground="" style={findGroundStyle(world, src, bleed)}>
			<img hidden alt="" src={src} onError={onError} />
		</div>
	);
}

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

interface LotButtonProps {
	readonly lot: Lot;
	readonly level: number;
	readonly onBuy: (action: Action) => void;
	readonly canAct: boolean;
	readonly onOpen: ((lot: Lot) => void) | undefined;
	readonly onCollect: ((flight: GoodsFlight) => void) | undefined;
	/** A lot's or its goods token's keyboard focus: `token` is the token's element, or null. */
	readonly onFocusVisible: (lot: Lot, token: Element | null) => void;
	readonly renderLot: NonNullable<FarmMapProps["renderLot"]>;
}

function showButton(_lot: Lot, button: ReactElement): ReactNode {
	return button;
}

/**
 * One lot: its sprite in a `Button` named for what stands there, stacked back to front. A lot for
 * sale opens its purchase popover; a bought one calls `onOpen`, wrapped by `renderLot`.
 */
function LotButton({
	lot,
	level,
	onBuy,
	canAct,
	onOpen,
	onCollect,
	onFocusVisible,
	renderLot,
}: LotButtonProps) {
	// Each lot reads its own look from the store, the clock included, for a growing crop's stage
	// (#950, decision 6); the map itself reads neither the farm nor the clock (#1002, decision 3).
	const { name, sprite, isForSale, price, isRipe } = useFarmShallow(selectLotLook(lot));
	const handleOpen = () => {
		onOpen?.(lot);
	};
	const handleFocus = (event: FocusEvent) => {
		if (isFocusVisible(event.target)) onFocusVisible(lot, null);
	};
	// The token is a sibling of the lot's button, so its focus reaches the lot's box instead.
	const handleTokenFocus = (event: FocusEvent<HTMLDivElement>) => {
		const isToken = event.target.closest("[data-goods-place]") !== null;
		if (isToken && isFocusVisible(event.target)) onFocusVisible(lot, event.target);
	};
	const { x, y, width, height } = findFootprintBox(lot);
	const button = (
		<SpriteButton
			{...(isForSale ? {} : { onPress: handleOpen })}
			onFocus={handleFocus}
			{...findPlotLook(lot, isRipe)}
		>
			<span style={{ position: "relative", display: "block", width, height }}>
				{sprite === null ? (
					<LotOutline name={name} width={width} height={height} />
				) : (
					<Sprite
						id={sprite}
						alt={name}
						draggable={false}
						// A placeholder keeps a fixed square, as wide as the footprint and centred on it;
						// so does art that failed to load and fell back to one (#1036).
						sizeFor={(isArt) =>
							isArt
								? { style: findArtStyle(sprite) }
								: {
										width,
										height: width,
										style: { position: "absolute", top: (height - width) / 2 },
									}
						}
					/>
				)}
				{/* Named by kind and index, so a swipe across the field finds the plot under the
				    pointer (#1091). */}
				<span
					aria-hidden
					data-lot-tile={lot.kind}
					data-lot-index={lot.index}
					style={{ ...footprintHitStyle, width, height }}
				/>
			</span>
		</SpriteButton>
	);
	return (
		<div
			style={{
				position: "absolute",
				left: x,
				top: y,
				width,
				zIndex: lotDepth(lot),
				// The sprite reaches over the lots behind it, so only the footprint takes a press (#699).
				pointerEvents: "none",
			}}
			onFocus={handleTokenFocus}
		>
			{isForSale ? (
				<LotSale lot={lot} level={level} trigger={button} onBuy={onBuy} canAct={canAct} />
			) : (
				renderLot(lot, button)
			)}
			{/* A bought building's or pen's finished goods, in a token over it (#1054). */}
			{!isForSale && <LotGoodsToken lot={lot} onCollect={onCollect} />}
			{price !== null && (
				// A lot for sale's coin and price over the footprint's top corner, like a flag on the
				// piece; its name says the price, and it's neutral, since a price waits on nothing (#950,
				// decision 8). A ripe plot carries no label: its picture and its hop say it (#1178).
				<span
					aria-hidden
					className="pointer-events-none absolute top-0 left-1/2 -translate-1/2 whitespace-nowrap"
				>
					<Badge isLifted>
						<span className="inline-flex items-center gap-1">
							<Coin size="sm" />
							{price.toLocaleString("en")}
						</span>
					</Badge>
				</span>
			)}
		</div>
	);
}

/** A plot's own look (#1091): it brightens rather than lifts, and its ripe crop hops. */
function findPlotLook(lot: Lot, isRipe: boolean): { variant?: "plot"; motion?: "rest" | "hop" } {
	if (lot.kind !== "plot") return {};

	return { variant: "plot", motion: isRipe ? "hop" : "rest" };
}

interface LotOutlineProps {
	readonly name: string;
	readonly width: number;
	readonly height: number;
}

/** A lot for sale (#950, decision 8): no sprite, only its footprint's diamond, dashed, and its name. */
function LotOutline({ name, width, height }: LotOutlineProps) {
	const points = [
		[width / 2, 1],
		[width - 1, height / 2],
		[width / 2, height - 1],
		[1, height / 2],
	].join(" ");
	return (
		<>
			<svg aria-hidden width={width} height={height} className="absolute inset-0 overflow-visible">
				<polygon
					points={points}
					className="fill-none stroke-scene-soil"
					strokeWidth={2}
					strokeDasharray="8 6"
				/>
			</svg>
			<span className="sr-only">{name}</span>
		</>
	);
}
