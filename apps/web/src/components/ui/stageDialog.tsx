import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { Crate, crateShutMs, Leaves } from "./crate";
import type { CustomStyle, ScreenPoint } from "./flight";
import { raised } from "./shared";

export interface StageDialogProps {
	/** Beside the badge on the ribbon, and the dialog's accessible name: "You reached Level 4". */
	readonly title: string;
	/** On the ribbon's round green disc: a rank, such as a Level. The title says it in words. */
	readonly badge: string;
	/** A short line under the title, on the ribbon. */
	readonly subtitle: ReactNode;
	/** The big pieces, one to three `TipPicture`s side by side. */
	readonly pieces: readonly { readonly key: string; readonly piece: ReactNode }[];
	/** The crate's picture: it pops up shut, and the pieces spring out of it. */
	readonly crate: ReactNode;
	/** The crate's picture from the moment it opens; the shut one again if it has no other. */
	readonly openCrate: ReactNode;
	/** What the linen cloth at the bottom holds: the small pieces and the one way on. */
	readonly children: ReactNode;
	readonly isOpen: boolean;
	/** Escape; the cloth's own button closes it too. A tap beside the pieces doesn't. */
	readonly onClose: () => void;
}

/**
 * The one big moment (#1486, decided in #1293): a modal with no card, whose pieces stand on the
 * scrim over the farm. From the top: a linen ribbon with the badge, the title and a line; up to
 * three big pieces, the middle one of three a little higher; the crate they sprang from; and a linen
 * cloth. At first only the crate shows, shut, and it opens by itself. Focus stays inside, as in a
 * Dialog, and it scrolls only on a screen too short for it. Pattern: a presentational frame with
 * slots over React Aria's Modal and Dialog, so the feature only fills it; the motion is CSS
 * keyframes, started by one state. Rejected: a `Dialog` variant, whose card, header and × this has
 * none of.
 */
export function StageDialog({ isOpen, onClose, ...stage }: StageDialogProps) {
	return (
		<ModalOverlay
			isOpen={isOpen}
			onOpenChange={(isNowOpen) => {
				if (!isNowOpen) onClose();
			}}
			className={stageDialog().overlay()}
		>
			<Modal className="h-full">
				<Stage {...stage} />
			</Modal>
		</ModalOverlay>
	);
}

/** The stage itself, mounted as the modal opens, so its crate starts shut each time. */
function Stage({
	title,
	badge,
	subtitle,
	pieces,
	crate,
	openCrate,
	children,
}: Omit<StageDialogProps, "isOpen" | "onClose">) {
	const { crateRef, from, spill } = useCrate();
	const isSpilled = from !== null;
	const styles = stageDialog({ isSpilled });
	return (
		// The whole layout is there from the start with its parts hidden, so the crate pops up where it
		// stays. A press anywhere opens it at once; it is a shortcut, since it opens by itself.
		<div className="relative h-full" onPointerDown={spill}>
			{isSpilled && <Leaves at={from} />}
			<AriaDialog className={styles.stage()}>
				<div className={styles.ribbon()}>
					<span aria-hidden className={styles.badge()}>
						{badge}
					</span>
					<div>
						<Heading slot="title" level={2} className={styles.title()}>
							{title}
						</Heading>
						<div className={styles.subtitle()}>{subtitle}</div>
					</div>
				</div>
				<ul className={styles.pieces()}>
					{pieces.map(({ key, piece }, index) => (
						<li key={key} className={styles.place()}>
							<div className={styles.piece()} style={findFling(index, pieces.length)}>
								{piece}
							</div>
						</li>
					))}
				</ul>
				<Crate ref={crateRef} picture={crate} openPicture={openCrate} isOpen={isSpilled} />
				<div className={styles.cloth()}>{children}</div>
			</AriaDialog>
		</div>
	);
}

/** Where the crate opened on the screen, null while it is shut: by itself, or at once by `spill`. */
function useCrate() {
	const crateRef = useRef<HTMLSpanElement>(null);
	const [from, setFrom] = useState<ScreenPoint | null>(null);
	const spill = () => {
		const box = crateRef.current?.getBoundingClientRect();
		if (box === undefined) return;

		setFrom((already) => already ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 });
	};
	const handleTimer = useEffectEvent(spill);
	useEffect(() => {
		const timer = setTimeout(handleTimer, crateShutMs);
		return () => {
			clearTimeout(timer);
		};
	}, []);
	return { crateRef, from, spill };
}

/** The pieces leave the crate one after another, the first soon after it opens. */
const firstFlingMs = 80;
const flingStepMs = 130;

function findFling(index: number, count: number): CustomStyle {
	return {
		"--fling": String((count - 1) / 2 - index),
		animationDelay: `${String(firstFlingMs + index * flingStepMs)}ms`,
	};
}

const stageDialog = tv({
	slots: {
		overlay:
			"fixed inset-0 z-50 bg-ink/40 transition-opacity duration-(--duration-slow) ease-out data-entering:opacity-0 data-exiting:opacity-0 data-exiting:duration-(--duration-fast)",
		stage:
			"relative @container grid h-full [align-content:safe_center] justify-items-center gap-3.5 overflow-x-hidden overflow-y-auto p-4 outline-none",
		ribbon: `${raised} flex max-w-full items-center gap-3 rounded-full py-1.5 pr-5.5 pl-1.5 shadow-float`,
		badge:
			"grid size-15 shrink-0 place-items-center rounded-full bg-success font-display text-2xl leading-none font-semibold text-on-accent",
		title: "text-xl leading-tight",
		subtitle: "text-sm",
		pieces:
			"grid auto-cols-[6.25rem] grid-flow-col items-start gap-(--piece-gap) pt-3.5 [--piece-gap:0.75rem] @min-[43.75rem]:auto-cols-[8.5rem] @min-[43.75rem]:[--piece-gap:1.25rem]",
		place: "nth-2:not-last:-mt-3.5",
		piece: "",
		cloth: `${raised} grid w-full max-w-110 gap-3.5 rounded-xl px-4 pt-3.5 pb-4 shadow-float`,
	},
	variants: {
		// In order: the ribbon and its badge, the pieces, then the cloth, all in place about 1.1 s after
		// the crate opens.
		isSpilled: {
			true: {
				ribbon: "animate-[stage-rise_var(--duration-slow)_var(--ease-out)_60ms_both]",
				badge: "animate-[badge-in_620ms_var(--ease-out)_200ms_both]",
				piece: "animate-[piece-fling_760ms_both]",
				cloth: "animate-[stage-rise_var(--duration-slow)_var(--ease-out)_620ms_both]",
			},
			false: { ribbon: "invisible", pieces: "invisible", cloth: "invisible" },
		},
	},
});
