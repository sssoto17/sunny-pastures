import { Check, Lock, Plus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button as AriaButton, SwitchButton, SwitchField } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { Coin } from "./coin";
import { focusRing } from "./shared";
import { Tooltip } from "./tooltip";

export interface AddOnTileProps {
	/** "Loop", "Auto Collect": the tooltip's and the question's, as the disc has no label. */
	readonly name: string;
	/** The add-on's icon, 32 px, decoration. */
	readonly icon: ReactNode;
	/** `locked` waits for a Level; `buy` can be bought; `on` and `off` are its switch once bought. */
	readonly state: "locked" | "buy" | "on" | "off";
	readonly price: number;
	/** What it does, one sentence: "Moves finished goods from the facility into storage." */
	readonly does: string;
	/** Why it can't be bought now, or the Level a locked one waits for; null when it can be. */
	readonly reason: string | null;
	/** Off while the farm can't send (reconnecting). @default false */
	readonly isDisabled?: boolean;
	readonly onBuy: () => void;
	readonly onSwitch: (isOn: boolean) => void;
}

/**
 * An add-on in a facility's panel (#1144, decided in #1055; the prototype's icon, admin 14 Dec
 * 2026): a 76 px disc with the add-on's icon and no label, its name, price and what it does in a
 * tooltip. Locked, an oatmeal well with a lock badge on its lower right. To buy, a linen disc with
 * an edge and an accent "+" bubble there that grows on hover; a press asks under the icon on one
 * line, "Buy Loop? 80", with a red × and a green ✓. Bought, it is a switch: on, filled green with a
 * check badge; off, a dashed outline. Pattern: a presentational atom over React Aria's Button and
 * Switch with the Tooltip atom; the rules are its owner's dry run (MUST-12). Rejected: a "Buy"
 * button and an "Owned" badge (#942), which left no room for the switch.
 */
export function AddOnTile(props: AddOnTileProps) {
	const { name, price, isDisabled = false, onBuy } = props;
	const [isAsking, setIsAsking] = useState(false);
	const isBought = props.state === "on" || props.state === "off";
	return (
		<div className="grid justify-items-center gap-2">
			{isBought ? (
				<AddOnSwitch {...props} />
			) : (
				<AddOnBuy
					{...props}
					isAsking={isAsking}
					onAsk={() => {
						setIsAsking(true);
					}}
				/>
			)}
			{isAsking && (
				<BuyQuestion
					name={name}
					price={price}
					isDisabled={isDisabled}
					onAnswer={(isYes) => {
						setIsAsking(false);
						if (isYes) onBuy();
					}}
				/>
			)}
		</div>
	);
}

/** A bought add-on's disc: its on/off switch, saying which in its tooltip. */
function AddOnSwitch({ name, icon, state, does, isDisabled = false, onSwitch }: AddOnTileProps) {
	const styles = addOnTile({ state });
	const isOn = state === "on";
	return (
		<Tooltip
			trigger={
				<SwitchField
					aria-label={name}
					isSelected={isOn}
					isDisabled={isDisabled}
					onChange={onSwitch}
					className="contents"
				>
					<SwitchButton className={styles.disc()}>
						{icon}
						{isOn && (
							<span aria-hidden className={styles.badge()}>
								<Check size={14} strokeWidth={3} />
							</span>
						)}
					</SwitchButton>
				</SwitchField>
			}
		>
			{`${name} is ${isOn ? "on" : "off"}. ${does} Click to turn it ${isOn ? "off" : "on"}.`}
		</Tooltip>
	);
}

/** A locked add-on's disc, or one to buy: a press asks, or shows why when it can't be bought. */
function AddOnBuy({
	name,
	icon,
	state,
	price,
	does,
	reason,
	isAsking,
	isDisabled = false,
	onAsk,
}: AddOnTileProps & { readonly isAsking: boolean; readonly onAsk: () => void }) {
	const [isTipOpen, setIsTipOpen] = useState(false);
	const canBuy = state === "buy" && reason === null;
	const styles = addOnTile({ state, canBuy, isAsking });
	const disc = (
		<AriaButton
			aria-label={state === "locked" ? `${name}, locked` : `Buy ${name}`}
			aria-disabled={!canBuy}
			{...(state === "buy" ? { "aria-expanded": isAsking } : {})}
			isDisabled={isDisabled}
			onPress={() => {
				if (canBuy) onAsk();
				else setIsTipOpen(true);
			}}
			className={styles.disc()}
		>
			{icon}
			<span aria-hidden className={styles.badge()}>
				{state === "locked" ? <Lock size={14} /> : <Plus size={16} strokeWidth={3} />}
			</span>
		</AriaButton>
	);
	const hint =
		state === "locked"
			? (reason ?? does)
			: `${name} · ${String(price)} coins. ${does}${reason === null ? "" : ` ${reason}`}`;
	return (
		<Tooltip trigger={disc} isOpen={isTipOpen} onOpenChange={setIsTipOpen}>
			{hint}
		</Tooltip>
	);
}

interface BuyQuestionProps {
	readonly name: string;
	readonly price: number;
	readonly isDisabled: boolean;
	readonly onAnswer: (isYes: boolean) => void;
}

/** "Buy Loop? 80" on one line under the icon, as wide as it needs, over a red × and a green ✓. */
function BuyQuestion({ name, price, isDisabled, onAnswer }: BuyQuestionProps) {
	const styles = addOnTile();
	return (
		<div role="group" aria-label={`Buy ${name}?`} className={styles.question()}>
			<p className="text-xs leading-tight whitespace-nowrap">
				Buy <b>{name}</b>?{" "}
				<span className="inline-flex items-center gap-0.5 align-middle font-extrabold tabular-nums">
					<Coin size="sm" />
					{price}
				</span>
			</p>
			<span className="flex gap-2">
				<AriaButton
					aria-label="Cancel"
					onPress={() => {
						onAnswer(false);
					}}
					className={styles.answer({ answer: "no" })}
				>
					<X aria-hidden size={15} strokeWidth={3} />
				</AriaButton>
				<AriaButton
					aria-label={`Buy ${name} for ${String(price)} coins`}
					isDisabled={isDisabled}
					onPress={() => {
						onAnswer(true);
					}}
					className={styles.answer({ answer: "yes" })}
				>
					<Check aria-hidden size={15} strokeWidth={3} />
				</AriaButton>
			</span>
		</div>
	);
}

const addOnTile = tv({
	slots: {
		disc: [
			"group relative grid size-19 place-items-center rounded-full border-2",
			"transition-[scale,background-color,color,box-shadow] duration-(--duration-base) ease-out data-pressed:scale-95 data-pressed:duration-(--duration-instant)",
			"forced-colors:border-[ButtonText]",
			focusRing,
		].join(" "),
		badge:
			"absolute -right-1 -bottom-1 grid place-items-center rounded-full shadow-raised transition-[scale] duration-(--duration-base) ease-out",
		question: "grid w-max justify-items-center gap-1.25 justify-self-center",
		// 30 px to the eye, with an 8 px halo so the target is 46 px on a phone (#1144).
		answer: `relative grid size-7.5 cursor-pointer place-items-center rounded-full border border-transparent text-card shadow-flat after:absolute after:-inset-2 after:rounded-full forced-colors:border-[ButtonText] ${focusRing}`,
	},
	variants: {
		state: {
			locked: {
				disc: "cursor-help border-transparent bg-inset text-muted *:first:grayscale",
				badge: "size-6.5 bg-card text-muted",
			},
			buy: {
				disc: "cursor-pointer border-edge bg-card text-ink shadow-flat",
				badge: "size-7 group-data-focus-visible:scale-120 group-data-hovered:scale-120",
			},
			on: {
				disc: "cursor-pointer border-transparent bg-success text-card shadow-raised",
				badge: "size-6 bg-card text-success",
			},
			off: { disc: "cursor-pointer border-dashed border-edge bg-transparent text-muted" },
		},
		canBuy: { true: {}, false: {} },
		isAsking: { true: { badge: "scale-120" }, false: {} },
		answer: {
			no: { answer: "bg-danger" },
			yes: { answer: "bg-success" },
		},
	},
	compoundVariants: [
		{ state: "buy", canBuy: true, class: { badge: "bg-accent text-on-accent" } },
		// Short of coins: faded, and the bubble goes quiet.
		{ state: "buy", canBuy: false, class: { disc: "opacity-50", badge: "bg-card text-muted" } },
		{ state: "locked", class: { disc: "opacity-50" } },
	],
});
