import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ArtPicture, Sprite } from "@/client/sprites";
import { useFarmShallow } from "@/client/store/context";
import { listOwnedSteps } from "@/client/unlocks";
import { AddOnSymbol, Flyout, IconButton, Meter, PictureList } from "@/components/ui";
import { phraseXpToLevel } from "@/components/words";

import { viewNextLevel, type PlayerView, type UnlockPicture } from "./view";

// The ways to earn XP (#1132's Resolution), each with the picture of what it gives XP for.
const ways = [
	{ key: "harvest", picture: <Sprite id="wheat" alt="" />, name: "Harvest crops" },
	{ key: "collect", picture: <Sprite id="egg" alt="" />, name: "Collect goods" },
	{
		key: "deliver",
		picture: <ArtPicture name="order-list.webp" fallback={<Sprite id="orderBoard" alt="" />} />,
		name: "Deliver orders",
	},
] as const;

const restMs = 250; // a mouse rest on the panel opens it
const leaveMs = 200; // and it closes this long after the pointer leaves the panel and the card

type Mode = "closed" | "hover" | "pinned";

/**
 * The XP card's open state (#1132's Resolution; #1177). It opens from the panel's XP meter only,
 * never its avatar (#1249). With a mouse, a 250 ms rest on the meter opens it, and it stays while
 * the pointer is on the panel or the card; a press pins it, with a ×, and the ×, Escape or a press
 * outside (the panel too) closes it. A tap pins it too.
 * Pattern: a small state machine (closed, hover, pinned) in a hook, its timers synced in effects.
 */
export function useXpCard() {
	const [mode, setMode] = useState<Mode>("closed");
	// The whole player panel, avatar and meter, which the card stands under (#1249).
	const triggerRef = useRef<HTMLDivElement>(null);
	// The panel's XP bar, which the card lines up with on a desktop (#1245).
	const meterRef = useRef<HTMLSpanElement>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const cancel = () => {
		if (timer.current !== null) clearTimeout(timer.current);
	};
	const setModeAfter = (ms: number, next: (mode: Mode) => Mode) => {
		cancel();
		timer.current = setTimeout(() => {
			setMode(next);
		}, ms);
	};
	useEffect(
		() => () => {
			if (timer.current !== null) clearTimeout(timer.current);
		},
		[],
	);

	// A card the pointer holds takes no focus, so Escape is heard on the page.
	useEffect(() => {
		if (mode !== "hover") return undefined;

		const handleKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setMode("closed");
		};
		document.addEventListener("keydown", handleKey);
		return () => {
			document.removeEventListener("keydown", handleKey);
		};
	}, [mode]);

	const leave = () => {
		setModeAfter(leaveMs, (m) => (m === "hover" ? "closed" : m));
	};
	return {
		triggerRef,
		meterRef,
		isOpen: mode !== "closed",
		isPinned: mode === "pinned",
		onHoverChange: (isHovering: boolean) => {
			if (isHovering) setModeAfter(restMs, (m) => (m === "closed" ? "hover" : m));
			else leave();
		},
		onPress: () => {
			cancel();
			setMode((m) => (m === "pinned" ? "closed" : "pinned"));
		},
		onOpenChange: (isOpen: boolean) => {
			if (!isOpen) setMode("closed");
		},
		onPointerEnter: cancel,
		onPointerLeave: leave,
	};
}

export interface XpCardProps {
	readonly player: PlayerView;
	readonly card: ReturnType<typeof useXpCard>;
}

/**
 * The XP card (#1132's Resolution): the bar with its number, how much XP the next Level needs,
 * what it unlocks and how to earn XP; at the top Level, the full bar and that it is the top. The
 * unlocks and their coins are the Level table's (MUST-12), read through `viewNextLevel`.
 */
export function XpCard({ player, card }: XpCardProps) {
	const owned = useFarmShallow((store) => listOwnedSteps(store.predicted));
	const next = player.xpLeft === null ? null : viewNextLevel(player.level + 1, owned);
	return (
		<Flyout
			triggerRef={card.triggerRef}
			alignRef={card.meterRef}
			isOpen={card.isOpen}
			isPinned={card.isPinned}
			onOpenChange={card.onOpenChange}
			label="Level and XP"
			isWide={next !== null}
			onPointerEnter={card.onPointerEnter}
			onPointerLeave={card.onPointerLeave}
		>
			<div className="flex items-center gap-1.5">
				<Meter
					variant="inline"
					label={`Level ${String(player.level)}`}
					value={player.progress}
					max={1}
					valueLabel={player.valueLabel}
					shortValue={player.value}
				/>
				{card.isPinned && (
					<span className="-my-3 -mr-3 shrink-0">
						<IconButton label="Close" onPress={card.onPress}>
							<X aria-hidden size={20} />
						</IconButton>
					</span>
				)}
			</div>
			<p className="text-xs leading-snug font-semibold">
				{player.xpLeft === null || next === null
					? "You've reached the top Level!"
					: phraseXpToLevel(player.xpLeft, player.level + 1)}
			</p>
			{next !== null && (
				<div className="grid gap-1.5 phone-side:grid-cols-2 phone-side:gap-5">
					<section className="grid content-start gap-1.5">
						<h3 className="mt-2 text-sm font-bold">Next level unlocks</h3>
						<PictureList items={next.pictures.map(drawUnlock)} />
						{next.more !== null && <p className="text-xs leading-snug text-muted">{next.more}</p>}
					</section>
					<section className="grid content-start gap-1.5">
						<h3 className="mt-2 text-sm font-bold">Earn XP</h3>
						<PictureList items={ways} />
					</section>
				</div>
			)}
		</Flyout>
	);
}

function drawUnlock(unlock: UnlockPicture) {
	return {
		key: `${unlock.kind}-${unlock.id}`,
		picture:
			unlock.kind === "sprite" ? (
				<Sprite id={unlock.id} alt="" />
			) : (
				<AddOnSymbol addOn={unlock.id} />
			),
		name: unlock.name,
	};
}
