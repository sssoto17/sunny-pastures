import {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import type { FarmState } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { useFarm, useFarmListener } from "@/client/store/context";
import { phraseRefusal } from "@/components/words";

import { findHarvested } from "./view";

/** One plot's harvest, keyed so its words play again. */
interface PlotCue {
	readonly index: number;
	readonly key: number;
	readonly words: string;
}

/**
 * The field's one place to act and to say what happened (#1091): a ripe plot's tap goes through
 * `harvest`, one action per plot, dry-run first on the farm the last one left (MUST-12). A step
 * returns that farm, or null once the sim refuses, and the live region says why.
 */
export interface Field {
	/** The predicted farm now, read at a press, so no plot re-renders on a tick (#1002, decision 3). */
	readonly readFarm: () => FarmState | null;
	readonly harvest: (farm: FarmState, index: number) => FarmState | null;
	/** The last harvest's "+n", over its plot. */
	readonly added: PlotCue | null;
}

const fieldContext = createContext<Field | null>(null);

/** The field, for a plot inside `PlotField`. */
export function useField(): Field {
	const field = useContext(fieldContext);
	if (field === null) throw new Error("A plot must sit inside PlotField.");

	return field;
}

interface FieldProviderProps {
	readonly children: ReactNode;
}

/**
 * Holds the field's state and renders its live region. Pattern: a provider
 * over the store's `act`, so each plot's tap and a swipe that crosses plots share one place to act
 * and to speak; rejected: each plot saying its own, which a swipe across six would say six times.
 */
export function FieldProvider({ children }: FieldProviderProps) {
	const act = useFarm((s) => s.act);
	const isReconnecting = useFarm((s) => s.isReconnecting);
	const [added, setAdded] = useState<PlotCue | null>(null);
	const [announcement, setAnnouncement] = useState("");
	const farm = useRef<FarmState | null>(null);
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

	const field = useMemo<Field>(
		() => ({
			readFarm: () => farm.current,
			harvest: (farm, index) => {
				if (isReconnecting) return null;

				const action = { type: "harvest", plot: index } as const;
				const tried = checkAction(farm, action);
				if (!tried.ok) {
					setAnnouncement(phraseRefusal(tried.refusal));
					return null;
				}

				act(action);
				const { words } = findHarvested(farm, tried.state, index);
				setAdded({ index, key: nextKey(), words });
				setAnnouncement(`Harvested ${words.slice(1)}.`);
				return tried.state;
			},
			added,
		}),
		[act, added, isReconnecting],
	);

	return (
		<fieldContext.Provider value={field}>
			{children}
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
