import { CircleAlert } from "lucide-react";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import type { FarmState, Refusal } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { useFarm, useFarmListener } from "@/client/store/context";
import { RisingWords } from "@/components/ui";
import { nameLot, phraseRefusal } from "@/components/words";

import { useCarry, type Carry } from "./carried";
import {
	findFieldTop,
	findHarvested,
	findPlotMiddle,
	phraseSiloFull,
	type ScreenPoint,
} from "./view";

/** What a harvest sends to the screen: where its crop takes off, and the pieces. */
export interface HarvestFlight {
	readonly from: ScreenPoint;
	readonly goods: readonly string[];
}

/** One plot's harvest or refusal, keyed so its rise or shake plays again. */
interface PlotCue {
	readonly index: number;
	readonly key: number;
}

/** One plot's harvest: the pieces that rise over it as the crop's picture and "+n" (#1140). */
interface HarvestCue extends PlotCue {
	readonly goods: readonly string[];
}

/** What rises above the field: "Silo full!", or why a drag stopped planting. */
interface FieldNotice {
	readonly key: number;
	readonly text: string;
	readonly at: ScreenPoint;
}

/**
 * The field's one place to act and to say what happened (#1091): every plot's tap, a swipe across
 * ripe plots and a drag across empty ones go through `harvest` and `plant`, each one action per
 * plot, dry-run first on the farm the last one left (MUST-12). A step returns that farm, or null
 * once the sim refuses, which stops a swipe; the refusal shakes the plot or rises above the field.
 */
export interface Field {
	/** The predicted farm now, read at a press, so no plot re-renders on a tick (#1002, decision 3). */
	readonly readFarm: () => FarmState | null;
	readonly harvest: (farm: FarmState, index: number) => FarmState | null;
	readonly plant: (farm: FarmState, index: number, crop: string) => FarmState | null;
	/** The last harvest's picture and "+n", over its plot. */
	readonly added: HarvestCue | null;
	/** The last plot the silo couldn't take, which shakes. */
	readonly shake: PlotCue | null;
	/** Called as a drag across the field starts and ends (#1439). */
	readonly onDragChange: (isDragging: boolean) => void;
	/** What the pointer carries: a drag's crop (#1158) or the harvest tool (#1174). */
	readonly carry: Carry;
}

const fieldContext = createContext<Field | null>(null);

/** The field, for a plot inside `PlotField`. */
export function useField(): Field {
	const field = useContext(fieldContext);
	if (field === null) throw new Error("A plot must sit inside PlotField.");

	return field;
}

/** A shaking plot rests again after this long, so its ripe crop goes back to hopping. */
const shakeMs = 600;

interface FieldProviderProps {
	readonly onHarvest: (flight: HarvestFlight) => void;
	readonly onDragChange: (isDragging: boolean) => void;
	readonly children: ReactNode;
}

/**
 * Holds the field's state, renders what rises above it and its live region. Pattern: a provider
 * over the store's `act`, so each plot's tap and a swipe that crosses plots share one place to act
 * and to speak; rejected: each plot saying its own, which a swipe across six would say six times.
 */
export function FieldProvider({ onHarvest, onDragChange, children }: FieldProviderProps) {
	const act = useFarm((s) => s.act);
	const isReconnecting = useFarm((s) => s.isReconnecting);
	const [added, setAdded] = useState<HarvestCue | null>(null);
	const [shake, setShake] = useState<PlotCue | null>(null);
	const [notice, setNotice] = useState<FieldNotice | null>(null);
	const [announcement, setAnnouncement] = useState("");
	const farm = useRef<FarmState | null>(null);
	const { carry, carried } = useCarry(farm, isReconnecting);
	useFarmListener(
		useCallback((store: { readonly predicted: FarmState | null }) => {
			farm.current = store.predicted;
		}, []),
	);
	const key = useRef(0);
	const nextKey = () => {
		key.current += 1;
		return key.current;
	};

	useEffect(() => {
		if (shake === null) return;

		const timer = setTimeout(() => {
			setShake(null);
		}, shakeMs);
		return () => {
			clearTimeout(timer);
		};
	}, [shake]);

	const refuse = useCallback((farm: FarmState, index: number, refusal: Refusal) => {
		const isSiloFull = refusal.kind === "room" && refusal.store === "silo";
		const text = isSiloFull ? "Silo full!" : phraseRefusal(refusal);
		const at = findFieldTop();
		if (isSiloFull) setShake({ index, key: nextKey() });
		if (at !== null) setNotice({ key: nextKey(), text, at });
		setAnnouncement(isSiloFull ? phraseSiloFull(farm, index, nameLot("plot", index)) : text);
	}, []);

	const field = useMemo<Field>(
		() => ({
			readFarm: () => farm.current,
			harvest: (farm, index) => {
				if (isReconnecting) return null;

				const action = { type: "harvest", plot: index } as const;
				const tried = checkAction(farm, action);
				if (!tried.ok) {
					refuse(farm, index, tried.refusal);
					return null;
				}

				act(action);
				const { goods, announcement } = findHarvested(farm, tried.state, index);
				setAdded({ index, key: nextKey(), goods });
				setAnnouncement(announcement);
				const from = findPlotMiddle(index);
				if (from !== null) onHarvest({ from, goods });
				return tried.state;
			},
			plant: (farm, index, crop) => {
				if (isReconnecting) return null;

				const action = { type: "plant", plot: index, crop } as const;
				const tried = checkAction(farm, action);
				if (!tried.ok) {
					refuse(farm, index, tried.refusal);
					return null;
				}

				act(action);
				return tried.state;
			},
			added,
			shake,
			carry,
			onDragChange,
		}),
		[act, added, carry, isReconnecting, onDragChange, onHarvest, refuse, shake],
	);

	return (
		<fieldContext.Provider value={field}>
			{children}
			{carried}
			{notice !== null &&
				createPortal(
					<span
						key={notice.key}
						className="pointer-events-none fixed z-40 -translate-x-1/2 -translate-y-full"
						style={{ left: notice.at.x, top: notice.at.y }}
					>
						<RisingWords tone="danger" icon={<CircleAlert aria-hidden size={16} />}>
							{notice.text}
						</RisingWords>
					</span>,
					document.body,
				)}
			{/* Always in the page, so a screen reader hears what a tap or a swipe did (BASE-03). On
			    the body with React Aria's top-layer mark, so an open popover doesn't hide it. A live
			    region, not a second `status` beside the game's "Reconnecting…". */}
			{createPortal(
				<p aria-live="polite" data-react-aria-top-layer="true" className="sr-only">
					{announcement}
				</p>,
				document.body,
			)}
		</fieldContext.Provider>
	);
}
