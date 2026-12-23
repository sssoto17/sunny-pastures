"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { selectConfirmedLevel, type FarmStore } from "@/client/store";
import { useFarmListener } from "@/client/store/context";
import { Button, Coin, Dialog } from "@/components/ui";

import { RewardPicture } from "./picture";
import { listRewards, type LevelReward } from "./rewards";
import { readShownLevel, writeShownLevel } from "./shown";

export interface LevelUpProps {
	/** The dialog closed with `level` its top Level: the account may nudge then (#1249). */
	readonly onClose?: (level: number) => void;
	/**
	 * Called with the top Level it shows, or null while it is closed, once it has checked the Level
	 * and as it opens or closes (#1439).
	 */
	readonly onLevelChange?: (shown: number | null) => void;
}

/**
 * The level-up dialog (#607; ADR-0010: "levelling up is the one dialog that opens by itself"): when
 * the confirmed Level rises above the one last shown, after an action or on load, it shows each
 * Level reached with its level-up coins and what it unlocks as pictures (MUST-05.3, 05.4; #1486). It reads the
 * confirmed farm, not the prediction, so a refused action never opens it; a Level the farm reaches
 * by itself (Auto Collect's goods) shows with the next answer or load. The stored Level is the
 * browser's, not the farm's: the client knows no farm id, and a player plays one farm in one
 * browser (PRODUCT.md, "Users").
 */
export function LevelUp({ onClose, onLevelChange }: LevelUpProps) {
	const { rewards, dismiss } = useLevelUps(onClose, onLevelChange);
	const top = rewards.at(-1);
	if (top === undefined) return null;

	const handleOpenChange = (isOpen: boolean) => {
		if (!isOpen) dismiss();
	};

	return (
		<Dialog title={`You reached Level ${String(top.level)}`} isOpen onOpenChange={handleOpenChange}>
			{rewards.length === 1 ? (
				<RewardDetails reward={top} />
			) : (
				<div className="grid divide-y divide-edge">
					{rewards.map((reward) => (
						<section
							key={reward.level}
							aria-labelledby={`level-up-${String(reward.level)}`}
							className="grid gap-2 py-3 first:pt-0"
						>
							<h4 id={`level-up-${String(reward.level)}`} className="text-lg">
								Level {reward.level}
							</h4>
							<RewardDetails reward={reward} />
						</section>
					))}
				</div>
			)}
			<Button variant="primary" onPress={dismiss}>
				Continue
			</Button>
		</Dialog>
	);
}

interface RewardDetailsProps {
	readonly reward: LevelReward;
}

function RewardDetails({ reward }: RewardDetailsProps) {
	return (
		<>
			<p className="flex items-center gap-2 font-bold tabular-nums">
				<Coin />
				{reward.coins.toLocaleString("en")} level-up coins
			</p>
			{reward.unlocks.length > 0 && (
				<ul className="flex flex-wrap gap-2">
					{reward.unlocks.map((unlock) => (
						<li key={unlock.key}>
							<RewardPicture reward={unlock} />
						</li>
					))}
				</ul>
			)}
		</>
	);
}

/**
 * The Levels to show, from the one after the Level last shown to the confirmed Level, and how to
 * mark them shown. It listens to the store rather than to a render, as the HUD's refusals do, and
 * acts only when the confirmed Level changes, so the clock tick costs nothing. A first visit, or a
 * stored Level above the farm's (another farm in this browser), starts from the farm's Level.
 */
function useLevelUps(
	onClose: LevelUpProps["onClose"],
	onLevelChange: LevelUpProps["onLevelChange"],
) {
	const [rewards, setRewards] = useState<readonly LevelReward[]>([]);
	// The Level last shown, in memory too, so a browser that blocks storage shows each once a visit.
	const shown = useRef<number | null>(null);
	// The confirmed Level last checked, so a change elsewhere in the store costs nothing.
	const seen = useRef<number | null>(null);

	// Before the listener's effect, which runs after this one: it reads the Level last shown.
	useEffect(() => {
		shown.current = readShownLevel();
		seen.current = null;
	}, []);

	const check = useCallback(
		(state: FarmStore) => {
			const level = selectConfirmedLevel(state);
			if (level === null || level === seen.current) return;

			seen.current = level;
			if (shown.current === null || shown.current > level) {
				shown.current = level;
				writeShownLevel(level);
				onLevelChange?.(null);
				return;
			}

			const missed = listRewards(shown.current + 1, level);
			setRewards(missed);
			onLevelChange?.(missed.length > 0 ? level : null);
		},
		[onLevelChange],
	);
	useFarmListener(check);

	const dismiss = () => {
		const top = rewards.at(-1);
		if (top !== undefined) {
			shown.current = top.level;
			writeShownLevel(top.level);
		}
		setRewards([]);
		onLevelChange?.(null);
		if (top !== undefined) onClose?.(top.level);
	};

	return { rewards, dismiss };
}
