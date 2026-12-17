import { Check, Package } from "lucide-react";
import { useEffect, useState } from "react";
import { Button as AriaButton, type PressEvent } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { Sprite, spriteManifest, type SpriteId } from "@/client/sprites";

import { focusRing } from "./shared";
import { Tooltip } from "./tooltip";

export interface GoodCountProps {
	/** The good's sprite id; an id with no sprite shows a parcel. */
	readonly id: string;
	readonly have: number;
	readonly need: number;
	/** True when `have` covers `need`: whole and ticked, the count in green; else faded, have in brick. */
	readonly isMet: boolean;
	/** The Tooltip's words: "Wheat", or "Missing 2 eggs". */
	readonly tip: string;
	/** What a screen reader hears on it: "Missing 2 eggs. Have 1, need 3." */
	readonly label: string;
}

/** A tap's tooltip stays this long, since touch has no hover to hold it (#1147). */
const tapHoldMs = 3000;

/**
 * One good of an order (#1147): its picture over "have/need". In store, it is in full colour with a
 * green tick on the picture's corner and the count in hedge green; missing, the picture fades and the
 * have is brick, so colour is never the only signal. Hover, keyboard focus or a tap shows the light
 * Tooltip; a tap's stays 3 s. Pattern: a focusable React Aria button as the Tooltip's trigger, the
 * tap's hold a timer synced in an effect. Rejected: the bare picture, which keyboards can't reach.
 */
export function GoodCount({ id, have, need, isMet, tip, label }: GoodCountProps) {
	const [isOpen, setIsOpen] = useState(false);
	// Each tap's number, so a second tap restarts the hold; null while no tap holds it open.
	const [heldAt, setHeldAt] = useState<number | null>(null);
	const styles = goodCount({ isMet, isLong: have > 99 || need > 99 });

	useEffect(() => {
		if (heldAt === null) return;

		const timer = setTimeout(() => {
			setHeldAt(null);
			setIsOpen(false);
		}, tapHoldMs);
		return () => {
			clearTimeout(timer);
		};
	}, [heldAt]);

	// Hover, focus and Escape open and close it as React Aria says; a press never holds it against
	// them, or Escape would be swallowed while the board waits for it (#1217 review).
	const handleOpenChange = (isNowOpen: boolean) => {
		if (!isNowOpen) setHeldAt(null);

		setIsOpen(isNowOpen);
	};
	// Only a tap or a click holds it 3 s: touch has no hover, and keyboard focus already shows it.
	const handlePress = (event: PressEvent) => {
		if (event.pointerType === "keyboard" || event.pointerType === "virtual") return;

		setIsOpen(true);
		setHeldAt((tap) => (tap ?? 0) + 1);
	};
	const handleBlur = () => {
		setHeldAt(null);
		setIsOpen(false);
	};

	return (
		<Tooltip
			isOpen={isOpen}
			onOpenChange={handleOpenChange}
			trigger={
				<AriaButton
					aria-label={label}
					// The label already says the tip, so the open tooltip doesn't describe the good a
					// second time (#1217 review); the tooltip is for the eye.
					aria-describedby=""
					onPress={handlePress}
					onBlur={handleBlur}
					className={styles.root()}
				>
					<span className={styles.picture()}>
						{isSpriteId(id) ? (
							<Sprite id={id} alt="" className={styles.sprite()} />
						) : (
							<Package aria-hidden className={styles.parcel()} />
						)}
						{isMet && (
							<span aria-hidden className={styles.tick()}>
								<Check className="size-2.75" strokeWidth={4} />
							</span>
						)}
					</span>
					<span aria-hidden className={styles.count()}>
						<b className={styles.have()}>{have}</b>/{need}
					</span>
				</AriaButton>
			}
		>
			{tip}
		</Tooltip>
	);
}

const goodCount = tv({
	slots: {
		root: `grid w-full min-w-11 cursor-default justify-items-center gap-0.5 rounded-md py-0.5 text-sm ${focusRing}`,
		// 40 px on a phone and 46 px on a wider screen (#1147's Resolution).
		picture: "relative block size-10 sm:size-[46px]",
		sprite: "size-full object-contain",
		parcel: "size-full p-1.5 text-muted",
		tick: "absolute -right-1 -bottom-0.5 grid size-[17px] place-items-center rounded-full bg-success text-on-accent ring-2 ring-card",
		count: "leading-[1.3] font-bold whitespace-nowrap tabular-nums",
		have: "font-extrabold",
	},
	variants: {
		isMet: {
			true: { count: "text-success" },
			false: { sprite: "opacity-55 grayscale-55", parcel: "opacity-55", have: "text-danger" },
		},
		// A three-digit count steps down to 12 px on a phone, so it fits a 360 px screen.
		isLong: { true: { count: "max-sm:text-[12px] max-sm:tracking-tight" }, false: {} },
	},
});

function isSpriteId(id: string): id is SpriteId {
	return Object.hasOwn(spriteManifest, id);
}
