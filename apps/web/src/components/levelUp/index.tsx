"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { ArtPicture, Sprite } from "@/client/sprites";
import { selectReachedLevel, type FarmStore } from "@/client/store";
import { useFarmListener } from "@/client/store/context";
import { listOwnedSteps } from "@/client/unlocks";
import { Button, Coin, StageDialog } from "@/components/ui";

import { RewardPicture } from "./picture";
import { viewLevelUp, type LevelUpView } from "./rewards";
import { readShownLevel, writeShownLevel } from "./shown";

export interface LevelUpProps {
	/** The dialog closed with `level` its top Level: the account may nudge then (#1249). */
	readonly onClose?: (level: number) => void;
	/**
	 * Called with the top Level it shows, or null while it is closed, once it has checked the Level
	 * and as it opens or closes (#1439); `last` is the Level last shown (#1486).
	 */
	readonly onLevelChange?: (shown: number | null, last: number) => void;
}

/**
 * The level-up dialog (#607; ADR-0010: "levelling up is the one dialog that opens by itself"): when
 * the Level reached rises above the one last shown, after an action or on load, it shows that Level,
 * its level-up coins and what it unlocks as pictures (MUST-05.3, 05.4; #1486). Several Levels gained
 * at once make one dialog. A delivery opens it at once, from the prediction, and it closes again if
 * the server refuses it; any other action opens it once confirmed (`selectReachedLevel`). A Level
 * the farm reaches by itself (Auto Collect's goods) shows with the next answer or load. The stored
 * Level is the browser's, not the farm's: the client knows no farm id, and a player plays one farm in
 * one browser (PRODUCT.md, "Users").
 */
export function LevelUp({ onClose, onLevelChange }: LevelUpProps) {
	const smallId = useId();
	const { view, isOpen, dismiss } = useLevelUps(onClose, onLevelChange);
	if (view === null) return null;

	return (
		<StageDialog
			title={`You reached Level ${String(view.level)}`}
			badge={String(view.level)}
			subtitle={
				<p className="flex items-center gap-1.5 font-bold tabular-nums">
					<Coin size="sm" />+{view.coins.toLocaleString("en")} coins
				</p>
			}
			pieces={view.big.map((reward) => ({
				key: reward.key,
				piece: <RewardPicture reward={reward} size="big" />,
			}))}
			crate={shutCrate}
			openCrate={<ArtPicture name="level-crate-open.webp" fallback={shutCrate} />}
			isOpen={isOpen}
			onClose={dismiss}
		>
			{view.small.length > 0 && (
				<section aria-labelledby={smallId} className="grid justify-items-center gap-2">
					<h3 id={smallId} className="font-body text-sm font-bold text-muted">
						Also new
					</h3>
					<ul className="flex flex-wrap justify-center gap-2">
						{view.small.map((reward) => (
							<li key={reward.key}>
								<RewardPicture reward={reward} size="small" />
							</li>
						))}
					</ul>
				</section>
			)}
			<Button variant="primary" onPress={dismiss}>
				Continue
			</Button>
		</StageDialog>
	);
}

/** The level-up's own crate (#1580), or the farm's without its art. */
const shutCrate = (
	<ArtPicture name="level-crate.webp" fallback={<Sprite id="veggieCrate" alt="" />} />
);

/**
 * The Levels to show, from the one after the Level last shown to the Level reached, and how to
 * mark them shown. It listens to the store rather than to a render, as the HUD's refusals do, and
 * acts only when that Level changes, so the clock tick costs nothing. A first visit, or a
 * stored Level above the farm's (another farm in this browser), starts from the farm's Level.
 */
function useLevelUps(
	onClose: LevelUpProps["onClose"],
	onLevelChange: LevelUpProps["onLevelChange"],
) {
	// The view stays while the dialog fades out, so it closes on what it showed.
	const [view, setView] = useState<LevelUpView | null>(null);
	const [isOpen, setIsOpen] = useState(false);
	// The Level last shown, in memory too, so a browser that blocks storage shows each once a visit.
	const shown = useRef<number | null>(null);
	// The Level reached, as last checked, so a change elsewhere in the store costs nothing.
	const seen = useRef<number | null>(null);

	// Before the listener's effect, which runs after this one: it reads the Level last shown.
	useEffect(() => {
		shown.current = readShownLevel();
		seen.current = null;
	}, []);

	const check = useCallback(
		(state: FarmStore) => {
			const level = selectReachedLevel(state);
			if (level === null || level === seen.current) return;

			seen.current = level;
			if (shown.current === null || shown.current > level) {
				shown.current = level;
				writeShownLevel(level);
				onLevelChange?.(null, level);
				return;
			}

			const missed = viewLevelUp(shown.current + 1, level, listOwnedSteps(state.predicted));
			if (missed !== null) setView(missed);
			setIsOpen(missed !== null);
			onLevelChange?.(missed?.level ?? null, shown.current);
		},
		[onLevelChange],
	);
	useFarmListener(check);

	const dismiss = () => {
		if (!isOpen || view === null) return;

		shown.current = view.level;
		writeShownLevel(view.level);
		setIsOpen(false);
		onLevelChange?.(null, view.level);
		onClose?.(view.level);
	};

	return { view, isOpen, dismiss };
}
