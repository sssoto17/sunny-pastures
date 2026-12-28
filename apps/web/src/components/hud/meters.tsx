import { useEffect, useRef, useState, type ReactNode } from "react";

import { useDecodedArtFile } from "@/client/sprites";
import type { LevelProgress } from "@/client/store";
import { Coin, ProfileButton, RisingWords, Tally } from "@/components/ui";

import { viewPlayer } from "./view";
import { useXpCard, XpCard } from "./xpCard";

/*
 * The HUD's own pieces (#907, #1177): the player panel and the coin meter, along the top edge.
 * Pattern: small presentational components over the store's selectors, on the `ProfileButton` and
 * `Tally` atoms, which own the look (#1016).
 */

export interface PlayerPanelProps {
	/** The display name; null until the player picks one. */
	readonly name: string | null;
	readonly progress: LevelProgress;
	/** What the avatar opens: the account dialog (#1249); without it, the avatar is drawn only. */
	readonly onOpenAccount?: (() => void) | undefined;
}

/**
 * The player panel (#1132's Resolution; #1177), in place of the Level meter: the name's first
 * letter on the avatar with the Level on it, the name, and the XP toward the next Level as a number
 * and a bar; at the top Level, the whole XP and a full bar. The meter opens the XP card under it,
 * and the avatar the account (#1249).
 */
export function PlayerPanel({ name, progress, onOpenAccount }: PlayerPanelProps) {
	const player = viewPlayer(name, progress);
	const card = useXpCard();
	const xpPicture = useXpPicture();
	return (
		<>
			<ProfileButton
				ref={card.triggerRef}
				meterRef={card.meterRef}
				label={player.label}
				initial={player.initial}
				badge={String(player.level)}
				title={player.name}
				{...(xpPicture === null
					? { value: player.value }
					: { value: player.amount, unit: { word: "XP", picture: xpPicture } })}
				progress={player.progress}
				onPress={card.onPress}
				onHoverChange={card.onHoverChange}
				{...(onOpenAccount === undefined
					? {}
					: { avatar: { label: "Your account", onPress: onOpenAccount } })}
			/>
			<XpCard player={player} card={card} />
		</>
	);
}

/**
 * The XP picture before the panel's number (#1037), apart from the order slips' own. Null until its
 * art has decoded, and when the file is missing: the word "XP" then says it on a phone too. Its
 * margins keep it from making the line taller.
 */
function useXpPicture(): ReactNode {
	const art = useDecodedArtFile("xp-panel.webp");
	if (art === null) return null;

	return (
		<img
			src={art.src}
			alt=""
			className="-my-1 mr-1 inline-block size-5 max-w-none object-contain align-middle"
			crossOrigin="anonymous"
			// Drawn in the frame it mounts in, so it never shows as a gap.
			decoding="sync"
			onError={art.onError}
		/>
	);
}

export interface CoinMeterProps {
	readonly coins: number;
	/** Holds the shown number still until it is false again, and then it counts up. @default false */
	readonly isHeld?: boolean;
}

/**
 * The coin total beside the coin; the word "coins" is there for screen readers, with the total.
 * When the total rises (an order's coins, #1054), the shown number counts up through every number
 * at an even pace, the pill bumping on each, and "+n" rises under it.
 */
export function CoinMeter({ coins, isHeld = false }: CoinMeterProps) {
	const { shown, rise } = useCountUp(coins, isHeld);
	return (
		<span className="relative block">
			<Tally
				label={`${coins.toLocaleString("en")} coins`}
				value={shown.toLocaleString("en")}
				icon={<Coin size="lg" />}
				bumpKey={rise.count > 0 && !isHeld && shown !== coins ? String(shown) : null}
			/>
			{rise.count > 0 && (
				<span className="absolute top-full right-4">
					<RisingWords key={rise.count} icon={<Coin size="md" />}>
						+{rise.amount.toLocaleString("en")}
					</RisingWords>
				</span>
			)}
		</span>
	);
}

/**
 * The ms between numbers when a count rises by `amount`: the whole count takes about 0.9 s, but
 * never less than 16 ms a number, so 18 takes 0.9 s and 120 about 2 s (#1054, admin 14 Dec 2026).
 */
export function findCountStepMs(amount: number): number {
	return Math.max(16, 900 / amount);
}

/**
 * The number shown while `target` counts up to it, one number per step; a fall shows at once. An
 * effect, since it runs a timer: the shown number follows the real one, never the other way. While
 * `isHeld` it stays where it is (#1486).
 */
function useCountUp(target: number, isHeld: boolean) {
	const [shown, setShown] = useState(target);
	const [rise, setRise] = useState({ count: 0, amount: 0 });
	// The number on screen, which a new target counts on from, even mid-count.
	const onScreen = useRef(target);

	useEffect(() => {
		if (isHeld) return undefined;

		const start = onScreen.current;
		if (target <= start) {
			onScreen.current = target;
			setShown(target);
			return undefined;
		}

		setRise((last) => ({ count: last.count + 1, amount: target - start }));
		const timer = setInterval(
			() => {
				onScreen.current += 1;
				setShown(onScreen.current);
				if (onScreen.current >= target) clearInterval(timer);
			},
			findCountStepMs(target - start),
		);
		return () => {
			clearInterval(timer);
		};
	}, [target, isHeld]);
	return { shown, rise };
}
