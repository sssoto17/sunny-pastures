"use client";

import { LocateFixed, Lock, ZoomIn, ZoomOut } from "lucide-react";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type FocusEvent,
	type KeyboardEvent,
	type MouseEvent,
	type PointerEvent,
	type ReactElement,
	type ReactNode,
	type RefObject,
	type UIEvent,
} from "react";
import type { PressEvent } from "react-aria-components";
import { createPortal } from "react-dom";

import type { Action } from "@sunny-pastures/sim";

import { useSprite } from "@/client/sprites";
import { selectHintStep } from "@/client/store";
import { useFarm, useFarmShallow } from "@/client/store/context";
import { useHudInset, type HudInset } from "@/components/layout";
import {
	Badge,
	Coin,
	focusFrameClass,
	IconButton,
	popIn,
	SpriteButton,
	Tray,
} from "@/components/ui";
import { phraseLotOpens } from "@/components/words";

import { StallBell } from "./bell";
import type { HitBoard } from "./board";
import { LotGoodsToken, type GoodsFlight } from "./collect";
import { decorations, findDecorationReach, findPenStage, type PenStage } from "./decorations";
import { useGestures } from "./gestures";
import { findBuildingView, MapHints, type MapHint } from "./hint";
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
	dragThreshold,
	findBleed,
	findDoubleTapView,
	findGlideTarget,
	findOpenBleed,
	frameRect,
	fromScreen,
	offerDown,
	panBy,
	panStep,
	placeAt,
	startingFill,
	toTransform,
	zoomAt,
	zoomStep,
	type Point,
	type View,
	type Visible,
} from "./view";
import { findGroundStyle, findWorld, overLotsStyle, type Rect } from "./world";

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
	 * A lot the map glides to bring into view with its panel beside it (#1263, #1359): set, it
	 * glides there; back to null, it glides back to where it was. `isPhoneOnly` glides only on a
	 * phone, where the panel's sheet covers the lower map: a pen's panel brings its pen to the top
	 * middle.
	 */
	readonly glideTo?: GlideTo | null;
	/**
	 * Called when the player turns to the map itself, by a tap on the grass or by opening a lot's
	 * offer, so an open panel closes. A drag, or a press on anything else, isn't one.
	 */
	readonly onTurnTo?: () => void;
	/**
	 * Shows the onboarding tag at the piece to press next, or under `openPlot` while its crop
	 * bubbles are open (#1439); null hides it, as while a dialog is open.
	 */
	readonly hint?: MapHint | null;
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
	onBuy,
	canAct = true,
	onOpen,
	onCollect,
	renderLot = showButton,
	glideTo = null,
	onTurnTo,
	hint,
}: FarmMapProps) {
	const container = useRef<HTMLDivElement>(null);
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
	const { isGliding, stay, hold, moveView, glide } = useGlide(glideTo, container, setView);
	// A double tap brings the spot closer, or goes back to the starting view (#1177).
	const handleDoubleTap = (at: Point) => {
		const visible = readVisible(container.current, inset.current);
		const starting = frameRect(startingFrame, visible, startingFill);
		moveView((v) => findDoubleTapView(v, at, visible, starting));
	};
	const { gestures, isDragging } = useGestures(container, moveView, {
		onTap: (isOnGrass) => {
			answerTap(isOnGrass, onTurnTo, hold);
		},
		onDoubleTap: handleDoubleTap,
	});

	const handleRecentre = useCallback(() => {
		// The starting lots, framed in the part of the map the HUD leaves visible, not on the whole
		// screen (#612), at a zoom that follows its size (#1039).
		setView(() =>
			frameRect(startingFrame, readVisible(container.current, inset.current), startingFill),
		);
	}, [setView]);
	const lotPans = useLotPans(container, inset, { moveView, glide }, onTurnTo);
	// A lot's open offer hides the onboarding tag; the map alone knows of it (#1439).
	const shownHint = lotPans.offerLot === null ? hint : null;
	useGlideToBuilding(shownHint, container, inset, glide);
	// The container hides its overflow, but the browser still scrolls it to show a focused lot
	// past its edge; the camera alone moves the map, so that scroll is undone at once.
	const handleScroll = (event: UIEvent<HTMLElement>) => {
		event.currentTarget.scrollTop = 0;
		event.currentTarget.scrollLeft = 0;
	};
	const handlePlayerRecentre = () => {
		stay();
		handleRecentre();
	};
	const handleZoom = (factor: number) => {
		moveView((v) => zoomAt(v, factor, readCentre(container.current)));
	};

	useFraming(container, inset, setView, handleRecentre);

	const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		// Leave browser shortcuts (Ctrl/Cmd +, -, 0 zoom; Alt+arrows history) alone.
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const next = keyToView(event.key);
		if (next === null) return;

		event.preventDefault();
		if (next === "recentre") handlePlayerRecentre();
		else if (next.type === "zoom") handleZoom(next.factor);
		else moveView((v) => panBy(v, next.dx, next.dy));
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
				<LotOutlines />
				<Lots
					onBuy={onBuy}
					canAct={canAct}
					onOpen={onOpen}
					onCollect={onCollect}
					pans={lotPans}
					renderLot={renderLot}
				/>
				{/* After the lots' labels and as deep, so it lies over a Buy tag. */}
				<MapHints view={view} hint={shownHint} />
			</div>
			<OfferAnchor ref={lotPans.offerAnchor} lot={lotPans.offerLot} view={view} />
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
					<IconButton label="Recentre" onPress={handlePlayerRecentre}>
						<LocateFixed aria-hidden />
					</IconButton>
				</Tray>
			</div>
		</div>
	);
}

/**
 * A tap on the grass turns to the map; on anything else the player goes on from there, to another
 * building's panel say, so the map stays under the pointer.
 */
function answerTap(isOnGrass: boolean, onTurnTo: (() => void) | undefined, hold: () => void): void {
	if (isOnGrass) onTurnTo?.();
	else hold();
}

/** What a lot does to the camera, as `useLotPans` returns it. */
interface LotPans {
	/** A lot's or its goods token's keyboard focus: `token` is the token's element, or null. */
	readonly focus: (lot: Lot, token: Element | null) => void;
	/** A lot's offer opening, which glides the lot up so the offer has room under it. */
	readonly openOffer: (lot: Lot) => void;
	/** Called as a lot's offer opens or closes, however it does. */
	readonly changeOffer: (lot: Lot, isOpen: boolean) => void;
	/** The lot whose offer is open, or null. */
	readonly offerLot: Lot | null;
	/** Where the lot whose offer is open ends up, which the offer stands under (`OfferAnchor`). */
	readonly offerAnchor: RefObject<HTMLSpanElement | null>;
}

/**
 * What a lot does to the camera. Its keyboard focus pans it into view: only keyboard focus pans to
 * a lot, opening a plot never pans the map (#1091). A goods token stands above its lot's art
 * (#1133), so its focus pans to the token's own middle, read from its box on screen; the lot's own
 * focus pans to its footprint's middle.
 *
 * Its offer glides its middle centred across and `offerDown` of the way down the visible part. The
 * Popover places itself as it opens and doesn't follow a moving lot (#1288), so it stands under
 * `OfferAnchor`, where the lot ends up. That glide goes unclamped (`isFree`), as #1263's does:
 * a lot near the world's front edge, the chicken pen on a phone, would stay low, and its offer would
 * flip above it instead of opening downward. The ground reaches as far as the screen shows, and the
 * next move clamps again.
 */
function useLotPans(
	container: RefObject<HTMLDivElement | null>,
	inset: RefObject<HudInset>,
	{ moveView, glide }: Pick<Glide, "moveView" | "glide">,
	onTurnTo: (() => void) | undefined,
): LotPans {
	const isKeyboard = useIsKeyboard();
	const focus = useCallback(
		(lot: Lot, token: Element | null) => {
			if (!isKeyboard.current) return;

			const visible = readVisible(container.current, inset.current);
			const middle = token === null ? null : findScreenMiddle(token, container.current);
			moveView((v) => {
				const point = middle === null ? findLotMiddle(lot) : fromScreen(v, middle);
				return bringIntoView(v, point, visible, (tileSize.width / 2) * v.scale);
			});
		},
		[container, inset, isKeyboard, moveView],
	);
	const openOffer = useCallback(
		(lot: Lot) => {
			onTurnTo?.();
			const visible = readVisible(container.current, inset.current);
			glide((view) => placeAt(view, findLotMiddle(lot), visible, offerDown), true);
		},
		[container, inset, glide, onTurnTo],
	);
	const [offerLot, setOfferLot] = useState<Lot | null>(null);
	const changeOffer = useCallback((lot: Lot, isOpen: boolean) => {
		// One offer may close after the next one's opened.
		if (isOpen) setOfferLot(lot);
		else setOfferLot((current) => (current === lot ? null : current));
	}, []);
	const offerAnchor = useRef<HTMLSpanElement>(null);
	return { focus, openOffer, changeOffer, offerLot, offerAnchor };
}

interface OfferAnchorProps {
	readonly ref: RefObject<HTMLSpanElement | null>;
	readonly lot: Lot | null;
	readonly view: View;
}

/**
 * The box on screen of the lot whose offer is open, where the glide leaves it: outside the moving
 * content, so it's there at once. Always in the page, since the offer reads it as it opens.
 */
function OfferAnchor({ ref, lot, view }: OfferAnchorProps) {
	return <span ref={ref} aria-hidden data-offer-anchor="" style={findAnchorStyle(lot, view)} />;
}

function findAnchorStyle(lot: Lot | null, view: View): CSSProperties {
	const box = lot === null ? { x: 0, y: 0, width: 0, height: 0 } : findFootprintBox(lot);
	return {
		position: "absolute",
		left: view.x + box.x * view.scale,
		top: view.y + box.y * view.scale,
		width: box.width * view.scale,
		height: box.height * view.scale,
		pointerEvents: "none",
	};
}

/** The content's transition, only while a glide moves it. */
function glidingAttribute(isGliding: boolean) {
	return isGliding ? { className: glideClass } : {};
}

/**
 * A glide's straight 400 ms move (motion.json, "map-pan"). It is the map's own motion, so it runs
 * for every player, under reduced motion too (admin, 22 Dec 2026, #1439).
 */
const glideClass = "transition-transform duration-(--duration-slow) ease-in-out";
/** The game's phone, as globals.css's `phone` variant has it. */
const phoneQuery =
	"(pointer: coarse) and (max-width: 699px), (pointer: coarse) and (max-height: 499px)";

/**
 * Keeps the camera to the part of the map that is visible: framed on the starting lots as the farm
 * opens, and clamped again whenever that part changes, by the HUD's box or a resize. Pattern: a
 * hook of layout effects, so every one of them runs before the paint.
 */
function useFraming(
	container: RefObject<HTMLDivElement | null>,
	inset: RefObject<HudInset>,
	setView: (update: (view: View) => View) => void,
	handleRecentre: () => void,
): void {
	// The HUD's box, from `Game`'s layout context (#1017): null until the HUD first publishes it.
	const hudInset = useHudInset();
	// A new HUD box changes the part of the map that is visible, so the view is clamped again: the
	// HUD's box can grow and shrink, as its rows wrap (#950). First of the effects, so the recentre
	// below frames in the new box too.
	useLayoutEffect(() => {
		inset.current = hudInset ?? noInset;
		setView((v) => v);
	}, [inset, hudInset, setView]);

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
	}, [container, setView]);
}

/** What `useGlide` returns. */
interface Glide {
	/** Whether a glide is moving the map, which the content's transition follows. */
	readonly isGliding: boolean;
	/** Forgets the way back, once the player has moved the map, so closing a panel never undoes it (#1412). */
	readonly stay: () => void;
	/**
	 * Keeps the map where it is as the glide ends, once the player has pressed something on it. A
	 * press that glides on, to the next pen on a phone, keeps the way back to where they started.
	 */
	readonly hold: () => void;
	/** The player's own move of the camera: it stays. */
	readonly moveView: (update: (view: View) => View, isFree?: boolean) => void;
	/** Glides once to the view `update` gives, which stays: nothing takes the map back. */
	readonly glide: (update: (view: View) => View, isFree?: boolean) => void;
}

/**
 * The glide to a lot and back (#1263): as `lot` is set, the camera moves so the lot's middle
 * stands in the free part of the map, remembering where it was; as it goes back to null, the camera
 * goes back, unless the player has moved it since. Pattern: an effect, since the glide reads the
 * container's size on screen and the device's pointer.
 */
function useGlide(
	lot: GlideTo | null,
	container: RefObject<HTMLDivElement | null>,
	setView: (update: (view: View) => View, isFree: boolean) => void,
): Glide {
	const [isGliding, setIsGliding] = useState(false);
	const before = useRef<View | null>(null);
	const isHeld = useRef(false);
	const kind = lot?.kind ?? null;
	const index = lot?.index ?? null;
	const isPhoneOnly = lot?.isPhoneOnly ?? false;
	useEffect(() => {
		const isPhone =
			typeof window.matchMedia === "function" && window.matchMedia(phoneQuery).matches;
		const wanted = isPhoneOnly && !isPhone ? null : { kind, index };
		const found = lots.find((each) => each.kind === wanted?.kind && each.index === index) ?? null;
		const back = isHeld.current ? null : before.current;
		isHeld.current = false;
		if (found === null) before.current = null;
		if (found === null && back === null) return;

		const target = findGlideTarget(readSize(container.current), isPhone);
		setIsGliding(true);
		setView((view) => {
			if (found === null) return back ?? view;

			before.current ??= view;
			return centreOn(view, findLotMiddle(found), target);
		}, true);
		const timer = setTimeout(() => {
			setIsGliding(false);
		}, glideMs);
		return () => {
			clearTimeout(timer);
		};
	}, [kind, index, isPhoneOnly, container, setView]);
	const stay = useCallback(() => {
		before.current = null;
		setIsGliding(false);
	}, []);
	const hold = useCallback(() => {
		isHeld.current = true;
	}, []);
	const moveView = useCallback(
		(update: (view: View) => View, isFree = false) => {
			stay();
			setView(update, isFree);
		},
		[setView, stay],
	);
	const [once, setOnce] = useState(0);
	const glide = useCallback(
		(update: (view: View) => View, isFree = false) => {
			before.current = null;
			setIsGliding(true);
			// Clamped by default, unlike the glide beside a panel: the map stays here, so a later drag
			// mustn't jump.
			setView(update, isFree);
			setOnce((count) => count + 1);
		},
		[setView],
	);
	// The one glide ends after its time, as the glide to a lot above does.
	useEffect(() => {
		if (once === 0) return;

		const timer = setTimeout(() => {
			setIsGliding(false);
		}, glideMs);
		return () => {
			clearTimeout(timer);
		};
	}, [once]);
	return { isGliding, stay, hold, moveView, glide };
}

/**
 * The one glide to the first building (#1439): as its step's tag first shows, the map brings the
 * lot into view, unless it is already comfortably there. Once per visit, so a player who then moves
 * the map or opens the order board is left where they are.
 */
function useGlideToBuilding(
	hint: MapHint | null | undefined,
	container: RefObject<HTMLDivElement | null>,
	inset: RefObject<HudInset>,
	glide: Glide["glide"],
): void {
	const isShown = hint !== null && hint !== undefined;
	const isBuying = useFarm((store) => selectHintStep(store) === "buy") && isShown;
	const hasShown = useRef(false);
	useEffect(() => {
		if (!isBuying || hasShown.current) return;

		hasShown.current = true;
		const visible = readVisible(container.current, inset.current);
		glide((view) => findBuildingView(view, visible) ?? view);
	}, [isBuying, container, inset, glide]);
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

/** The middle of the container's box, in its own px: where the zoom buttons zoom about. */
function readCentre(element: HTMLElement | null): Point {
	const { width, height } = readSize(element);
	return { x: width / 2, y: height / 2 };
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

type LotsProps = Omit<LotButtonProps, "lot" | "order" | "board" | "labels" | "onLight">;

/**
 * Every lot, stacked back to front, sharing one hit board: each picture's mask, read once, and the
 * shapes the lots' pictures take (#1207). The props stand among them, each at its depth (#1179),
 * and a pen's parts light with its button (#1291).
 */
function Lots(props: LotsProps) {
	const board = useHitBoard();
	const [labels, setLabels] = useState<HTMLDivElement | null>(null);
	const { light, handleLight } = useLight();
	return (
		<>
			{lots.map((lot, order) => (
				<LotButton
					key={`${lot.kind}-${String(lot.index)}`}
					lot={lot}
					order={order}
					board={board}
					labels={labels}
					onLight={handleLight}
					{...props}
				/>
			))}
			<Scenery layer="props" light={light} />
			{/* What hangs under a lot for sale, its Buy tag or its locked tip, over every lot and
			    prop, whose depths are small sums of tiles (#1288). */}
			<div ref={setLabels} data-lot-labels="" style={overLotsStyle} />
		</>
	);
}

interface LotButtonProps {
	readonly lot: Lot;
	/** The lot's index in `lots`. */
	readonly order: number;
	readonly board: HitBoard;
	readonly onBuy: (action: Action) => void;
	readonly canAct: boolean;
	readonly onOpen: ((lot: Lot) => void) | undefined;
	readonly onCollect: ((flight: GoodsFlight) => void) | undefined;
	/** What a lot's keyboard focus and its offer's opening do to the camera. */
	readonly pans: LotPans;
	/** Lights or puts out a lot's parts, for its hover or its keyboard focus (#1291). */
	readonly onLight: (cause: LightCause, lot: Lot, isOn: boolean) => void;
	readonly renderLot: NonNullable<FarmMapProps["renderLot"]>;
	/** The layer over every lot that its Buy tag or locked tip hangs in; null until it mounts. */
	readonly labels: HTMLElement | null;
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
	onBuy,
	canAct,
	onOpen,
	onCollect,
	pans,
	onLight,
	renderLot,
	labels,
}: LotButtonProps) {
	// Each lot reads its own look from the store, the clock included, for a growing crop's stage
	// (#950, decision 6); the map itself reads neither the farm nor the clock (#1002, decision 3).
	const look = useFarmShallow(useMemo(() => selectLotLook(lot), [lot]));
	const { isForSale, isRipe } = look;
	const tip = useLockedTip();
	const handleOpen = () => {
		onOpen?.(lot);
	};
	const offer = useOfferOpen(look.price !== null);
	const handlePress = findPress(look, {
		showTip: tip.show,
		openOffer: (event) => {
			offer.isByKey.current = event.pointerType === "keyboard";
			pans.openOffer(lot);
		},
		open: handleOpen,
	});
	const lotBox = useBought(isForSale);
	const isLightable = lot.kind === "pen" && !isForSale;
	const handleFocus = (event: FocusEvent) => {
		const isVisible = isFocusVisible(event.target);
		if (isVisible) pans.focus(lot, null);
		if (isLightable) onLight("focused", lot, isVisible);
	};
	// The token is a sibling of the lot's button, so its focus reaches the lot's box instead.
	const handleTokenFocus = (event: FocusEvent<HTMLDivElement>) => {
		const isToken = event.target.closest("[data-goods-place]") !== null;
		if (isToken && isFocusVisible(event.target)) pans.focus(lot, event.target);
	};
	const { x, y, width } = findFootprintBox(lot);
	const button = (
		<SpriteButton
			onPress={handlePress}
			onFocus={handleFocus}
			{...(isLightable ? findLightHandlers(lot, onLight) : {})}
			{...findPlotLook(lot, isRipe)}
		>
			<LotFace lot={lot} order={order} board={board} look={look} />
		</SpriteButton>
	);
	return (
		<div
			ref={lotBox}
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
			{placeButton(look, button, {
				renderBought: () => renderLot(lot, button, findPenStage(lot)),
				renderSale: () => (
					<LotSale
						lot={lot}
						trigger={button}
						onBuy={onBuy}
						canAct={canAct}
						isOpen={offer.isOpen}
						onOpenChange={(isOpen) => {
							offer.onOpenChange(isOpen);
							pans.changeOffer(lot, isOpen);
						}}
						anchor={pans.offerAnchor}
						isByKey={offer.isByKey}
					/>
				),
			})}
			<LotLabel
				layer={labels}
				lot={lot}
				look={look}
				isTipShown={tip.isShown}
				isOfferShown={offer.isOpen}
				onPress={() => lotBox.current?.querySelector("button")?.click()}
			/>
			{!isForSale && (
				<>
					{/* A bought building's or pen's finished goods, in a token over it (#1054). */}
					<LotGoodsToken lot={lot} onCollect={onCollect} />
					{/* The stall's bell while an order can be delivered (#1275). */}
					{lot.kind === "orderStall" && <StallBell onOpen={handleOpen} />}
				</>
			)}
		</div>
	);
}

/**
 * Where a lot's button goes: a lot you can buy opens its offer from it; a locked one stands alone;
 * a bought one is wrapped by `renderLot`, so a screen can open its own UI from it.
 */
function placeButton(
	look: LotLook,
	button: ReactElement,
	render: { readonly renderBought: () => ReactNode; readonly renderSale: () => ReactNode },
): ReactNode {
	if (look.price !== null) return render.renderSale();

	return look.isForSale ? button : render.renderBought();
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
 * and, on a lot you can buy, its ghost and its Buy tag.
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
		</span>
	);
}

interface LotPresses {
	readonly showTip: () => void;
	readonly openOffer: (event: PressEvent) => void;
	readonly open: () => void;
}

/**
 * What a press on a lot does: a bought lot opens its building; a locked one says which Level opens
 * it (#1240's Resolution); one you can buy pans up as the popover around it opens its offer.
 */
function findPress(look: LotLook, presses: LotPresses): (event: PressEvent) => void {
	if (!look.isForSale) return presses.open;

	return look.opensAt === null ? presses.openOffer : presses.showTip;
}

/**
 * Whether a lot's offer shows, held here because the Buy tag goes while it does (#1345). A lot that
 * can't be bought has no offer, so one bought with its offer open and then for sale again (a buy
 * the server refused) starts closed. Pattern: a controlled Popover, its state lifted to the lot.
 * Rejected: the popover's own state, reported up through an effect.
 * `isByKey` is how the last press came, in a ref as `useIsKeyboard`'s is, so it never re-renders.
 * Rejected: reading the lot's visible focus as the offer mounts, which a screen reader's press on a
 * focused lot has too, though it belongs on the dialog.
 */
function useOfferOpen(canBuy: boolean) {
	const [isOpen, setIsOpen] = useState(false);
	// Set during render, as React's docs have it for state that follows a prop, never in an effect.
	if (isOpen && !canBuy) setIsOpen(false);
	const isByKey = useRef(false);
	return { isOpen, onOpenChange: setIsOpen, isByKey };
}

/**
 * The lot's box, which settles the lot as it turns from for sale to bought while the map shows it,
 * and never as the farm loads. Pattern: a hook syncing the DOM with the look in an effect.
 */
function useBought(isForSale: boolean): RefObject<HTMLDivElement | null> {
	const box = useRef<HTMLDivElement>(null);
	const wasForSale = useRef(isForSale);
	useEffect(() => {
		const isBought = wasForSale.current && !isForSale;
		wasForSale.current = isForSale;
		if (isBought && box.current !== null) settleBought(box.current);
	}, [isForSale]);
	return box;
}

/**
 * A bought lot's button takes the focus the offer's Buy had (#1288): it moves out of the offer's
 * popover as the lot turns bought, so the focus would fall to the page, and a keyboard player would
 * start again from the top. A pointer's focus shows no ring, so this moves only the focus. Then the
 * building pops in. That plays under reduced motion too: it is the map's own motion (DESIGN.md, "The
 * Still Stall Rule").
 */
function settleBought(box: HTMLElement) {
	const active = document.activeElement;
	if (active === null || active === document.body) box.querySelector("button")?.focus();
	popIn(box);
}

/**
 * Under the footprint's front corner (#1240's Resolution): the top centre of what hangs there, the
 * Buy tag or the locked tip, stands 4 map px below that corner, and it grows back to its real size
 * when the map is zoomed out, as the goods token does (#1054).
 */
function findUnderLotStyle(lot: Lot): CSSProperties {
	const { x, y, width, height } = findFootprintBox(lot);
	return {
		position: "absolute",
		left: x + width / 2,
		top: y + height + underLotGap,
		translate: "-50% 0",
		transformOrigin: "50% 0",
		scale: "max(1, calc(1 / var(--map-zoom, 1)))",
	};
}

/** How far under the footprint's front corner the tag's or tip's top stands, in map px. */
const underLotGap = 4;

interface LotLabelProps {
	/** The layer over every lot; null until it mounts. */
	readonly layer: HTMLElement | null;
	readonly lot: Lot;
	readonly look: LotLook;
	readonly isTipShown: boolean;
	readonly isOfferShown: boolean;
	/** A press on the Buy tag: it presses the lot's own button. */
	readonly onPress: () => void;
}

/**
 * What hangs under a lot for sale, in the layer over every lot, so no lot in front covers it
 * (#1288): its Buy tag while its Level is reached and its offer is closed, or its tip while it is
 * locked and was tapped.
 */
function LotLabel({ layer, lot, look, isTipShown, isOfferShown, onPress }: LotLabelProps) {
	if (layer === null) return null;

	const tag =
		look.price === null || isOfferShown ? null : (
			<BuyTag lot={lot} price={look.price} onPress={onPress} />
		);
	return createPortal(
		tag ?? <LockedTip lot={lot} level={look.opensAt} isShown={isTipShown} />,
		layer,
	);
}

interface BuyTagProps {
	readonly lot: Lot;
	readonly price: number;
	readonly onPress: () => void;
}

/**
 * A lot you can buy at your Level: "Buy", the coin and the price on a lifted Badge, under the
 * footprint's front corner, whether or not you have the coins (#1240's Resolution). A press on it
 * presses the lot's button, so it opens the offer as the lot does (#1207, rule 4): hidden from
 * assistive tech, which has the lot's button and its name. Its box reaches 44 px down and across
 * (WCAG 2.5.8).
 */
function BuyTag({ lot, price, onPress }: BuyTagProps) {
	// Where the press began: a click that ends a drag of the map, past its 4 px, opens nothing, as
	// on a piece (#1206). The map cancels a piece's press when the drag starts, but this tag takes
	// a plain click.
	const start = useRef<Point | null>(null);
	const handlePointerDown = (event: PointerEvent<HTMLSpanElement>) => {
		start.current = { x: event.clientX, y: event.clientY };
	};
	const handleClick = (event: MouseEvent<HTMLSpanElement>) => {
		const from = start.current;
		start.current = null;
		const isDrag =
			from !== null && Math.hypot(event.clientX - from.x, event.clientY - from.y) >= dragThreshold;
		if (!isDrag) onPress();
	};
	return (
		<span
			aria-hidden
			data-takes-press=""
			data-price-tag={`${lot.kind}-${String(lot.index)}`}
			className="flex min-h-11 min-w-11 cursor-pointer flex-col items-center whitespace-nowrap"
			style={{ ...findUnderLotStyle(lot), pointerEvents: "auto" }}
			onPointerDown={handlePointerDown}
			onClick={handleClick}
		>
			<Badge isLifted>
				<span className="inline-flex items-center gap-1">
					<b>Buy</b>
					<Coin size="sm" />
					{price.toLocaleString("en")}
				</span>
			</Badge>
		</span>
	);
}

/** How long a locked lot's tip shows after a tap, in ms (#1240's Resolution). */
const tipMs = 2400;

/**
 * Whether a locked lot's tip shows: from a press on the lot until `tipMs` later or the next press
 * anywhere, whichever comes first; a press on the lot again shows it anew.
 * Pattern: a hook over a timer and a document listener, both synced in an effect.
 */
function useLockedTip(): { readonly isShown: boolean; readonly show: () => void } {
	// A new number for each press, so the timer starts again; null while hidden.
	const [shown, setShown] = useState<number | null>(null);
	useEffect(() => {
		if (shown === null) return;

		const hide = () => {
			setShown(null);
		};
		const timer = setTimeout(hide, tipMs);
		document.addEventListener("pointerdown", hide, true);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("pointerdown", hide, true);
		};
	}, [shown]);
	const show = useCallback(() => {
		setShown((count) => (count ?? 0) + 1);
	}, []);
	return { isShown: shown !== null, show };
}

interface LockedTipProps {
	readonly lot: Lot;
	/** The Level that opens the lot; null on a lot that isn't locked, which shows no tip. */
	readonly level: number | null;
	readonly isShown: boolean;
}

/**
 * What a tap on a locked lot says, where its tag would hang: a lock and "Bakery opens at Level 3"
 * (#1240's Resolution). The lot's name says it too, so the tip only repeats it for the eye.
 */
function LockedTip({ lot, level, isShown }: LockedTipProps) {
	if (level === null || !isShown) return null;

	return (
		<span
			role="status"
			data-locked-tip=""
			className="whitespace-nowrap"
			style={findUnderLotStyle(lot)}
		>
			<Badge isLifted>
				<span className="inline-flex items-center gap-1">
					<Lock aria-hidden className="size-3.5" />
					{phraseLotOpens(lot.label, level)}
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
 * it. Scenery: the lot's button keeps its name, its press and its tag.
 */
function LotOutlines() {
	return lots.map((lot) => <LotOutline key={`${lot.kind}-${String(lot.index)}`} lot={lot} />);
}

/**
 * A lot's outline while nothing stands on it: its footprint's diamond, dashed, with its corners
 * rounded (#1240's Resolution). A locked lot's is faint and sparse, with no fill; one you can buy
 * at your Level has a firmer line over a linen wash.
 */
function LotOutline({ lot }: { readonly lot: Lot }) {
	const selectLook = useMemo(() => selectLotLook(lot), [lot]);
	const { isOutlined, isLocked } = useFarmShallow((store) => {
		const look = selectLook(store);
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
