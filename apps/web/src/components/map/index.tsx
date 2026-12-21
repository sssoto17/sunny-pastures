"use client";

import { LocateFixed, ZoomIn, ZoomOut } from "lucide-react";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type FocusEvent,
	type KeyboardEvent,
	type ReactElement,
	type ReactNode,
	type RefObject,
	type UIEvent,
} from "react";

import type { Action } from "@sunny-pastures/sim";

import { useSprite } from "@/client/sprites";
import { useFarmShallow } from "@/client/store/context";
import { useHudInset, type HudInset } from "@/components/layout";
import { Badge, Coin, focusFrameClass, IconButton, SpriteButton, Tray } from "@/components/ui";

import { StallBell } from "./bell";
import type { HitBoard } from "./board";
import { LotGoodsToken, type GoodsFlight } from "./collect";
import { decorations, findDecorationReach, findPenStage, type PenStage } from "./decorations";
import { useGestures } from "./gestures";
import { changeLight, unlit, type Light, type LightCause } from "./light";
import {
	findFootprintBox,
	findOutlinePath,
	findStartingFrame,
	lotDepth,
	lots,
	selectLotLook,
	tileSize,
	type Lot,
	type LotLook,
} from "./lots";
import { LotGhost, LotPictures, LotTile, useHitBoard } from "./picture";
import { LotSale } from "./sale";
import { Scenery } from "./scenery";
import {
	bringIntoView,
	centreOn,
	clampView,
	findBleed,
	findDoubleTapView,
	findGlideTarget,
	findOpenBleed,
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
/** A lot to glide to, as `FarmMap`'s `glideTo` takes it. */
export type GlideTo = Pick<Lot, "kind" | "index"> & { readonly isPhoneOnly?: boolean };

export interface FarmMapProps {
	/**
	 * Wraps a lot's `Button`, so a screen can open its own UI from it (a plot's popover, #601);
	 * by default the button stands alone. A pen's lot gets its stage: where its animals stand and
	 * its feed bubble waits, in the lot's own box (#1263); every other lot gets null.
	 */
	readonly renderLot?: (lot: Lot, button: ReactElement, stage: PenStage | null) => ReactNode;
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
	/**
	 * A lot the map glides to bring clear of the docked panel (#1263): set, it glides there; back
	 * to null, it glides back to where it was. `isPhoneOnly` glides only on a phone, where the
	 * panel's sheet covers the lower map: a pen's panel brings its pen to the top middle.
	 */
	readonly glideTo?: GlideTo | null;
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
	glideTo = null,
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
	// A glide alone goes unclamped (`isFree`): it brings a lot at the world's edge clear of the
	// panel, as the prototype does, and the ground reaches as far as the screen shows (#1263).
	const setView = useCallback((update: (view: View) => View, isFree = false) => {
		setCamera((camera) => {
			const visible = readVisible(container.current, inset.current);
			const size = readSize(container.current);
			const wanted = update(camera.view);
			const next = isFree ? wanted : clampView(wanted, visible, world);
			const bleed = findBleed(next, visible, world, size);
			return {
				view: next,
				bleed: isFree ? Math.max(bleed, findOpenBleed(next, world, size)) : bleed,
			};
		});
	}, []);
	// A double tap brings the spot closer, or goes back to the starting view (#1177).
	const handleDoubleTap = (at: Point) => {
		const visible = readVisible(container.current, inset.current);
		const starting = frameRect(startingFrame, visible, startingFill);
		setView((v) => findDoubleTapView(v, at, visible, starting));
	};
	const { gestures, isDragging } = useGestures(container, setView, handleDoubleTap);
	const isGliding = useGlide(glideTo, container, setView);

	const containerCenter = () => {
		const rect = container.current?.getBoundingClientRect();
		return { x: (rect?.width ?? 0) / 2, y: (rect?.height ?? 0) / 2 };
	};
	const handleRecentre = useCallback(() => {
		// The starting lots, framed in the part of the map the HUD leaves visible, not on the whole
		// screen (#612), at a zoom that follows its size (#1039).
		setView(() =>
			frameRect(startingFrame, readVisible(container.current, inset.current), startingFill),
		);
	}, [setView]);
	const handleLotFocus = useLotFocus(container, inset, setView);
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
			<div style={findContentStyle(view)} {...glidingAttribute(isGliding)}>
				<Ground world={world} bleed={bleed} />
				{/* The roads lie on the grass under every lot; the props stack with the lots (#1179). */}
				<Scenery layer="roads" />
				<LotOutlines level={level} />
				<Lots
					level={level}
					onBuy={onBuy}
					canAct={canAct}
					onOpen={onOpen}
					onCollect={onCollect}
					onFocusVisible={handleLotFocus}
					renderLot={renderLot}
				/>
			</div>
			{/* The zoom and recentre buttons, on a tray in the bottom corner, clear of the home bar; a
			    phone has none, and pinches (#1132's Resolution; `phone`, globals.css). */}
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
 * What a lot's keyboard focus does: it pans the lot into view. Only keyboard focus pans to a lot:
 * opening a plot never pans the map (#1091). A goods token stands above its lot's art (#1133), so
 * its focus pans to the token's own middle, read from its box on screen; the lot's own focus pans
 * to its footprint's middle.
 */
function useLotFocus(
	container: RefObject<HTMLDivElement | null>,
	inset: RefObject<HudInset>,
	setView: (update: (view: View) => View) => void,
) {
	const isKeyboard = useIsKeyboard();
	return useCallback(
		(lot: Lot, token: Element | null) => {
			if (!isKeyboard.current) return;

			const visible = readVisible(container.current, inset.current);
			const middle = token === null ? null : findScreenMiddle(token, container.current);
			setView((v) => {
				const point = middle === null ? findLotMiddle(lot) : fromScreen(v, middle);
				return bringIntoView(v, point, visible, (tileSize.width / 2) * v.scale);
			});
		},
		[container, inset, isKeyboard, setView],
	);
}

/** The content's transition, only while a glide moves it. */
function glidingAttribute(isGliding: boolean) {
	return isGliding ? { className: glideClass } : {};
}

/** A glide's straight 400 ms move, which jumps under reduced motion (motion.json, "map-pan"). */
const glideClass =
	"transition-transform duration-(--duration-slow) ease-in-out motion-reduce:transition-none";
/** The game's phone, as globals.css's `phone` variant has it. */
const phoneQuery =
	"(pointer: coarse) and (max-width: 699px), (pointer: coarse) and (max-height: 499px)";

/**
 * The glide to a lot and back (#1263): as `lot` is set, the camera moves so the lot's middle
 * stands in the free part of the map, remembering where it was; as it goes back to null, the camera
 * goes back. Returns whether a glide is moving, which the content's transition follows. Pattern: an
 * effect, since the glide reads the container's size on screen and the device's pointer.
 */
function useGlide(
	lot: GlideTo | null,
	container: RefObject<HTMLDivElement | null>,
	setView: (update: (view: View) => View, isFree: boolean) => void,
): boolean {
	const [isGliding, setIsGliding] = useState(false);
	const before = useRef<View | null>(null);
	const kind = lot?.kind ?? null;
	const index = lot?.index ?? null;
	const isPhoneOnly = lot?.isPhoneOnly ?? false;
	useEffect(() => {
		const isPhone =
			typeof window.matchMedia === "function" && window.matchMedia(phoneQuery).matches;
		const wanted = isPhoneOnly && !isPhone ? null : { kind, index };
		const found = lots.find((each) => each.kind === wanted?.kind && each.index === index) ?? null;
		const back = before.current;
		if (found === null && back === null) return;

		const target = findGlideTarget(readSize(container.current), isPhone);
		setIsGliding(true);
		setView((view) => {
			if (found === null) return back ?? view;

			before.current ??= view;
			return centreOn(view, findLotMiddle(found), target);
		}, true);
		if (found === null) before.current = null;
		const timer = setTimeout(() => {
			setIsGliding(false);
		}, glideMs);
		return () => {
			clearTimeout(timer);
		};
	}, [kind, index, isPhoneOnly, container, setView]);
	return isGliding;
}

/** The middle of a lot's footprint box, in content px. */
function findLotMiddle(lot: Lot): Point {
	const { x, y, width, height } = findFootprintBox(lot);
	return { x: x + width / 2, y: y + height / 2 };
}

/** `--duration-slow`, the glide's time, after which the camera moves at once again. */
const glideMs = 400;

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

/** The pen the pointer is over or keyboard focus is on, whose parts light with it (#1291). */
function useLight() {
	const [light, setLight] = useState<Light>(unlit);
	const handleLight = useCallback((cause: LightCause, lot: Lot, isOn: boolean) => {
		setLight((current) => changeLight(current, cause, lot, isOn));
	}, []);
	return { light, handleLight };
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

type LotsProps = Omit<LotButtonProps, "lot" | "order" | "board" | "onLight">;

/**
 * Every lot, stacked back to front, sharing one hit board: each picture's mask, read once, and the
 * shapes the lots' pictures take (#1207). The props stand among them, each at its depth (#1179),
 * and a pen's parts light with its button (#1291).
 */
function Lots(props: LotsProps) {
	const board = useHitBoard();
	const { light, handleLight } = useLight();
	return (
		<>
			{lots.map((lot, order) => (
				<LotButton
					key={`${lot.kind}-${String(lot.index)}`}
					lot={lot}
					order={order}
					board={board}
					onLight={handleLight}
					{...props}
				/>
			))}
			<Scenery layer="props" light={light} />
		</>
	);
}

interface LotButtonProps {
	readonly lot: Lot;
	/** The lot's index in `lots`. */
	readonly order: number;
	readonly board: HitBoard;
	readonly level: number;
	readonly onBuy: (action: Action) => void;
	readonly canAct: boolean;
	readonly onOpen: ((lot: Lot) => void) | undefined;
	readonly onCollect: ((flight: GoodsFlight) => void) | undefined;
	/** A lot's or its goods token's keyboard focus: `token` is the token's element, or null. */
	readonly onFocusVisible: (lot: Lot, token: Element | null) => void;
	/** Lights or puts out a lot's parts, for its hover or its keyboard focus (#1291). */
	readonly onLight: (cause: LightCause, lot: Lot, isOn: boolean) => void;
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
	order,
	board,
	level,
	onBuy,
	canAct,
	onOpen,
	onCollect,
	onFocusVisible,
	onLight,
	renderLot,
}: LotButtonProps) {
	// Each lot reads its own look from the store, the clock included, for a growing crop's stage
	// (#950, decision 6); the map itself reads neither the farm nor the clock (#1002, decision 3).
	const look = useFarmShallow(selectLotLook(lot, level));
	const { isForSale, isRipe } = look;
	const handleOpen = () => {
		onOpen?.(lot);
	};
	const isLightable = lot.kind === "pen" && !isForSale;
	const handleFocus = (event: FocusEvent) => {
		const isVisible = isFocusVisible(event.target);
		if (isVisible) onFocusVisible(lot, null);
		if (isLightable) onLight("focused", lot, isVisible);
	};
	// The token is a sibling of the lot's button, so its focus reaches the lot's box instead.
	const handleTokenFocus = (event: FocusEvent<HTMLDivElement>) => {
		const isToken = event.target.closest("[data-goods-place]") !== null;
		if (isToken && isFocusVisible(event.target)) onFocusVisible(lot, event.target);
	};
	const { x, y, width } = findFootprintBox(lot);
	const button = (
		<SpriteButton
			{...(isForSale ? {} : { onPress: handleOpen })}
			onFocus={handleFocus}
			{...(isLightable ? findLightHandlers(lot, onLight) : {})}
			{...findPlotLook(lot, isRipe)}
		>
			<LotFace lot={lot} order={order} board={board} look={look} />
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
				// The sprite reaches over the lots behind it, so only its hit areas take a press (#1207).
				pointerEvents: "none",
			}}
			onFocus={handleTokenFocus}
		>
			{isForSale ? (
				<LotSale lot={lot} level={level} trigger={button} onBuy={onBuy} canAct={canAct} />
			) : (
				<>
					{renderLot(lot, button, findPenStage(lot))}
					{/* A bought building's or pen's finished goods, in a token over it (#1054). */}
					<LotGoodsToken lot={lot} onCollect={onCollect} />
					{/* The stall's bell while an order can be delivered (#1275). */}
					{lot.kind === "orderStall" && <StallBell onOpen={handleOpen} />}
				</>
			)}
		</div>
	);
}

interface LotFaceProps {
	readonly lot: Lot;
	readonly order: number;
	readonly board: HitBoard;
	readonly look: LotLook;
}

/**
 * What a lot's button holds, in its footprint's box: what stands there, or its name alone while it
 * is for sale (its outline is drawn in `LotOutlines`, under the lots and props, #952); its tile;
 * and, on a lot you can buy, its ghost and its price tag.
 */
function LotFace({ lot, order, board, look: { name, sprite, price } }: LotFaceProps) {
	const { width, height } = findFootprintBox(lot);
	return (
		<span style={{ position: "relative", display: "block", width, height }}>
			{sprite === null ? (
				<span className="sr-only">{name}</span>
			) : (
				<LotPictures lot={lot} order={order} sprite={sprite} name={name} board={board} />
			)}
			{price !== null && <LotGhost lot={lot} />}
			<LotTile lot={lot} order={order} board={board} />
			{price !== null && <PriceTag price={price} />}
		</span>
	);
}

/**
 * A lot for sale's coin and price over the footprint's top corner, like a flag on the piece; its
 * name says the price, and it's neutral, since a price waits on nothing (#950, decision 8). It is
 * in the lot's button, so a press on it opens the lot too (#1207, rule 4). A ripe plot carries no
 * label: its picture and its hop say it (#1178).
 */
interface PriceTagProps {
	readonly price: number;
}

/**
 * Centred 24% down the footprint's box: near its top corner, yet inside the dashed diamond, where
 * the diamond is wide enough for the tag (#952, admin 17 Dec 2026).
 */
function PriceTag({ price }: PriceTagProps) {
	return (
		<span
			aria-hidden
			data-price-tag=""
			className="absolute left-1/2 -translate-1/2 whitespace-nowrap"
			style={{ top: "24%", pointerEvents: "auto" }}
		>
			<Badge isLifted>
				<span className="inline-flex items-center gap-1">
					<Coin size="sm" />
					{price.toLocaleString("en")}
				</span>
			</Badge>
		</span>
	);
}

/**
 * A bought pen's hover and blur, which light and put out its parts (#1291): a pen with the art set
 * is only its parts, drawn as scenery, so its button's own brightening shows nothing. A lot for
 * sale keeps the look of a lot for sale (#1288).
 */
function findLightHandlers(lot: Lot, onLight: LotButtonProps["onLight"]) {
	return {
		onHoverChange: (isHovering: boolean) => {
			onLight("hovered", lot, isHovering);
		},
		onBlur: () => {
			onLight("focused", lot, false);
		},
	};
}

/** A plot's own look (#1091): it brightens rather than lifts, and its ripe crop hops. */
function findPlotLook(lot: Lot, isRipe: boolean): { variant?: "plot"; motion?: "rest" | "hop" } {
	if (lot.kind !== "plot") return {};

	return { variant: "plot", motion: isRipe ? "hop" : "rest" };
}

/**
 * The dashed outline of each lot for sale (#950, decision 8), in a layer of its own over the roads
 * and under every lot and prop (#952, admin 17 Dec 2026): in the lot's button it stacked at the
 * lot's depth, over the props behind the lot. It has no z-index, so all that has one stacks over
 * it. Scenery: the lot's button keeps its name, its press and its price tag.
 */
function LotOutlines({ level }: { readonly level: number }) {
	return lots.map((lot) => (
		<LotOutline key={`${lot.kind}-${String(lot.index)}`} lot={lot} level={level} />
	));
}

interface LotOutlineProps {
	readonly lot: Lot;
	readonly level: number;
}

/**
 * A lot's outline while nothing stands on it: its footprint's diamond, dashed, with its corners
 * rounded (#1240's Resolution). A locked lot's is faint and sparse, with no fill; one you can buy
 * at your Level has a firmer line over a linen wash.
 */
function LotOutline({ lot, level }: LotOutlineProps) {
	const { isOutlined, isLocked } = useFarmShallow((store) => {
		const look = selectLotLook(lot, level)(store);
		return { isOutlined: look.sprite === null, isLocked: look.price === null };
	});
	if (!isOutlined) return null;

	const { x, y, width, height } = findFootprintBox(lot);
	return (
		<svg
			aria-hidden
			data-lot-outline={`${lot.kind}-${String(lot.index)}`}
			width={width}
			height={height}
			className="absolute overflow-visible"
			style={{ left: x, top: y, pointerEvents: "none" }}
		>
			<path
				d={findOutlinePath(width, height)}
				strokeLinejoin="round"
				{...(isLocked
					? {
							className: "fill-none stroke-scene-soil-2/45",
							strokeWidth: 2,
							strokeDasharray: "4 8",
						}
					: {
							className: "fill-card/45 stroke-scene-soil-2",
							strokeWidth: 2.5,
							strokeDasharray: "8 6",
						})}
			/>
		</svg>
	);
}
