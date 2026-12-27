import { ChevronRight } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing, raised } from "./shared";
import { Tooltip } from "./tooltip";

/** One stop of a `Chain`. */
export interface ChainStopProps {
	/** Its label, in its tooltip: a few words ("Wheat", "Make feed", "Feed!"). */
	readonly label: string;
	/** Its name for assistive tech, with its count in words ("Wheat: 8 in the silo"). */
	readonly name: string;
	/** Its picture: a `GoodPicture` or a building's sprite, 42 px across. */
	readonly picture: ReactNode;
	/** The count on its top right corner; null shows none. */
	readonly count: number | null;
	/** The stop that holds things up: an amber ring. Its label says why, so colour is not alone. */
	readonly isHeld: boolean;
	/** A press that acts; without one, a tap shows the label for 2.2 s. */
	readonly onPress?: () => void;
}

export interface ChainProps {
	/** Its name for assistive tech: what the chain is ("Where chicken feed comes from"). */
	readonly label: string;
	readonly stops: readonly ChainStopProps[];
}

/** How long a tap shows a stop's label on touch, where there is no hover (#1056). */
const tapLabelMs = 2200;

/**
 * Where a good comes from, as a row of stops joined by arrows (#1263, decided in #1056): each a
 * 60 px linen bubble with its picture and its count, the stop that holds things up ringed in amber.
 * Each stop is a button whose label shows as a bold tooltip on hover or focus; a stop with no action
 * of its own shows it for 2.2 s on a tap. Pattern: a presentational atom over React Aria's Button
 * and the `Tooltip` atom's label tone; the list is a list, so assistive tech counts its stops.
 */
export function Chain({ label, stops }: ChainProps) {
	const styles = chain();
	return (
		<ol aria-label={label} className={styles.root()}>
			{stops.map((stop, i) => (
				<Fragment key={stop.label + String(i)}>
					{i > 0 && (
						<li aria-hidden className={styles.arrow()}>
							<ChevronRight size={20} />
						</li>
					)}
					<li>
						<ChainStop {...stop} />
					</li>
				</Fragment>
			))}
		</ol>
	);
}

function ChainStop({ label, name, picture, count, isHeld, onPress }: ChainStopProps) {
	// Hover and focus open the label as long as they last; a tap opens it for 2.2 s.
	const [isOpen, setIsOpen] = useState(false);
	const [isTapped, setIsTapped] = useState(false);
	useEffect(() => {
		if (!isTapped) return;

		const timer = setTimeout(() => {
			setIsTapped(false);
		}, tapLabelMs);
		return () => {
			clearTimeout(timer);
		};
	}, [isTapped]);

	const styles = chain({ isHeld });
	const button = (
		<AriaButton
			aria-label={name}
			data-held={isHeld}
			className={styles.stop()}
			onPress={
				onPress ??
				(() => {
					setIsTapped(true);
				})
			}
		>
			<span className={styles.picture()}>{picture}</span>
			{count !== null && <span className={styles.count()}>{count}</span>}
		</AriaButton>
	);
	return (
		<Tooltip trigger={button} tone="label" isOpen={isOpen || isTapped} onOpenChange={setIsOpen}>
			{label}
		</Tooltip>
	);
}

const chain = tv({
	slots: {
		root: "flex items-center justify-around gap-1 rounded-lg bg-inset px-3 py-2.5",
		arrow: "grid place-items-center text-muted",
		stop: [
			raised,
			"relative grid size-15 cursor-pointer place-items-center rounded-full shadow-raised",
			focusRing,
		].join(" "),
		picture: "grid size-10.5 grid-rows-1 place-items-center *:size-full *:object-contain",
		count:
			"absolute -top-1 -right-1.5 min-w-5 rounded-full bg-card px-1 text-center text-xs leading-[1.125rem] font-bold text-ink tabular-nums shadow-flat",
	},
	variants: {
		isHeld: {
			true: { stop: "ring-3 ring-warning" },
			false: {},
		},
	},
});
