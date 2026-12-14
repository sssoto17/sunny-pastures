import { CircleAlert } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { selectIsReconnecting } from "@/client/store";
import { useFarm, useFarmShallow } from "@/client/store/context";
import { GoodPicture, GoodsToken, RisingGoods, RisingWords } from "@/components/ui";

import { listCollectActions, selectLotGoods, type LotGoods } from "./goods";
import type { Lot } from "./lots";
import { findArtTop } from "./view";

/** What a collect sends to the screen: where the pieces take off, and which goods fly. */
export interface GoodsFlight {
	readonly from: { readonly x: number; readonly y: number };
	/** One good id per piece: what flies, and what the Storage tile shows landing. */
	readonly goods: readonly string[];
}

export interface LotGoodsProps {
	readonly lot: Lot;
	/** Called as a collect sends its goods flying to Storage. */
	readonly onCollect: ((flight: GoodsFlight) => void) | undefined;
}

/** The token pops for this long before the pieces leave it (#1054). */
const popMs = 220;
/** "Barn full!" needs about this much room to the right of the token, in px. */
const fullWordsWidth = 140;
/** The gap between the top of the lot's art and the token's bottom edge, in the lot's px (#1133). */
const artGap = 4;

/**
 * The goods waiting on a building or pen (#1054, admin 14 Dec 2026): the token over it, which one
 * tap collects with no popover or dialog. A collect pops the token and sends the pieces flying to
 * Storage, with "+n" rising at the lot; a tap on a full store shakes it, "Barn full!" rises beside
 * it, and a live region says so. Pattern: a container over the store's selector and `act`, the
 * look in the `GoodsToken` atom. The actions it sends are those the sim's dry run accepts
 * (`goods.ts`), so goods that don't fit stay in the token (MUST-12).
 */
export function LotGoodsToken({ lot, onCollect }: LotGoodsProps) {
	const look = useFarmShallow(selectLotGoods(lot));
	const goods = look.count === 0 ? null : look;
	const isReconnecting = useFarm(selectIsReconnecting);
	const place = useRef<HTMLSpanElement>(null);
	const artTop = useArtTop(place);
	const { leaving, refusals, added, full, announcement, handleCollect } = useCollect(
		lot,
		goods,
		place,
		onCollect,
	);

	const shown = leaving ?? goods;
	// A plot, the barn and the stall make no goods; their selector is always empty.
	if (lot.kind !== "pen" && lot.kind !== "facility") return null;

	return (
		// Standing above the building's or pen's art with a small gap, clear of the picture (#1133);
		// above the footprint's top corner until the art is drawn. The "+n" rises from here too. The
		// lot lets presses through (#699); the token takes them.
		<span
			ref={place}
			data-goods-place=""
			className="absolute left-1/2 -translate-x-1/2 -translate-y-full"
			style={{ top: (artTop ?? 0) - artGap, pointerEvents: "auto" }}
		>
			{shown !== null && (
				<GoodsToken
					// One button for as long as goods wait, so keyboard focus stays on it; each refused tap
					// plays the shake again inside it.
					motionKey={refusals}
					label={shown.label}
					count={shown.count}
					pictures={shown.pictures.split(",").map((id, index) => (
						// The fan never reorders, so a picture's place is its key.
						<GoodPicture key={`${id}-${String(index)}`} id={id} size="xs" />
					))}
					motion={findMotion(leaving !== null, refusals)}
					isDisabled={isReconnecting}
					onPress={handleCollect}
				/>
			)}
			{added.count > 0 && (
				<span className="absolute bottom-full left-1/2 -translate-x-1/2">
					<RisingGoods key={added.count} goods={added.goods} />
				</span>
			)}
			{refusals > 0 && <FullWords key={refusals} {...full} />}
			{/* Always in the page, so a screen reader hears what a tap did (BASE-03: what the motion
			    shows is also in words). */}
			<span role="status" className="sr-only">
				{announcement}
			</span>
		</span>
	);
}

interface Full {
	/** Beside the token on the right, or on the left where the right has no room (#1054). */
	readonly side: "right" | "left";
	readonly store: LotGoods["store"];
}

/** "Barn full!" with the alert icon, rising slowly beside the building (#1054). */
function FullWords({ side, store }: Full) {
	return (
		<span
			className={`absolute top-1/2 -translate-y-1/2 ${side === "right" ? "left-full ml-2" : "right-full mr-2"}`}
		>
			<RisingWords tone="danger" icon={<CircleAlert aria-hidden size={16} />}>
				{store} full!
			</RisingWords>
		</span>
	);
}

/**
 * A tap's effect: the collect actions the sim accepts, then the pop and the flight; or, with none,
 * the shake and "Barn full!". Each refusal and each collect counts up, so its words play again.
 */
function useCollect(
	lot: Lot,
	goods: LotGoods | null,
	place: RefObject<HTMLSpanElement | null>,
	onCollect: ((flight: GoodsFlight) => void) | undefined,
) {
	const act = useFarm((s) => s.act);
	// The goods just collected, shown popping until they leave; the farm no longer holds them.
	const [leaving, setLeaving] = useState<LotGoods | null>(null);
	const [refusals, setRefusals] = useState(0);
	const [added, setAdded] = useState<{ count: number; goods: readonly string[] }>({
		count: 0,
		goods: [],
	});
	const [full, setFull] = useState<Full>({ side: "right", store: "Barn" });
	const [announcement, setAnnouncement] = useState("");
	const popTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (popTimer.current !== null) clearTimeout(popTimer.current);
		},
		[],
	);

	const handleCollect = useCallback(() => {
		// A tap while the token pops collects nothing more: its goods are already leaving.
		if (goods === null || leaving !== null) return;

		const box = place.current?.getBoundingClientRect() ?? null;
		if (goods.collects === 0) {
			const isRoomRight = box === null || box.right + fullWordsWidth <= window.innerWidth;
			setFull({ side: isRoomRight ? "right" : "left", store: goods.store });
			setRefusals((count) => count + 1);
			setAnnouncement(`${goods.store} full! The goods stay at the ${lot.label.toLowerCase()}.`);
			return;
		}

		for (const action of listCollectActions(lot, goods.collects)) act(action);
		const flying = goods.flying.split(",");
		setLeaving(goods);
		setAdded((last) => ({ count: last.count + 1, goods: flying }));
		setAnnouncement(`Collected ${goods.collected}.`);
		popTimer.current = setTimeout(() => {
			popTimer.current = null;
			setLeaving(null);
			// The token goes once all its goods have left: focus moves to the lot, not the page.
			if (goods.collectedCount === goods.count) moveFocusToLot(place.current);
			if (box === null) return;

			const from = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
			onCollect?.({ from, goods: flying });
		}, popMs);
	}, [act, goods, leaving, lot, onCollect, place]);

	return { leaving, refusals, added, full, announcement, handleCollect };
}

/**
 * The top of the lot's own picture, in the lot's px, from the lot around `place` (`findArtTop`):
 * measured again whenever the picture's size changes, as its art loads or falls back to the
 * placeholder; `null` until it is drawn. The camera's zoom moves the lot and its picture alike, so
 * it needs no measuring again.
 */
function useArtTop(place: RefObject<HTMLSpanElement | null>): number | null {
	const [artTop, setArtTop] = useState<number | null>(null);
	useLayoutEffect(() => {
		const token = place.current;
		const lot = token?.parentElement ?? null;
		const art = token === null || lot === null ? null : findLotArt(lot, token);
		if (lot === null || art === null) return;

		const measure = () => {
			setArtTop(
				findArtTop(lot.getBoundingClientRect(), lot.offsetWidth, art.getBoundingClientRect()),
			);
		};
		measure();
		const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
		observer?.observe(art);
		return () => {
			observer?.disconnect();
		};
	}, [place]);
	return artTop;
}

/** The lot's own picture: its first image outside the token, whose fanned pictures are images too. */
function findLotArt(lot: HTMLElement, token: HTMLElement): HTMLImageElement | null {
	return [...lot.querySelectorAll("img")].find((image) => !token.contains(image)) ?? null;
}

/** Moves keyboard focus from the token in `place` to its lot's button, if the token had it. */
function moveFocusToLot(place: HTMLElement | null): void {
	if (!place?.contains(document.activeElement)) return;

	place.parentElement?.querySelector<HTMLElement>("button")?.focus();
}

/** The token pops while its goods leave, shakes after a refused tap, and else rests. */
function findMotion(isLeaving: boolean, refusals: number): "rest" | "pop" | "shake" {
	if (isLeaving) return "pop";

	return refusals > 0 ? "shake" : "rest";
}
