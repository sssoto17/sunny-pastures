"use client";

import { useCallback, type ReactNode, type Ref } from "react";

import { selectCoins, selectLevelProgress } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { usePublishHudInset, type HudInset } from "@/components/layout";
import type { OpenState } from "@/components/ui";

import { CoinMeter, PlayerPanel } from "./meters";
import { useIsPhone } from "./phone";
import { useRefusalToasts } from "./refusals";
import { SaveNote } from "./saveNote";
import { StorageButton, type Landed } from "./storage";

export type { Landed } from "./storage";

/**
 * The HUD (ADR-0010; #600): the farm's coins, its Level with the XP toward the next one, and its
 * storage, each read from the store through its selector so the clock tick redraws only what
 * changed. It also shows each refusal as a toast. It is the player's own board over the map
 * (#612), in pieces at the screen's corners (#1177): the player's top left, the coins top right,
 * and the order board and Storage buttons in the bottom corner (#911). The ⓘ for the save note
 * stands right of the player on a desktop and tops the corner's rail on a phone (#1230). Its
 * z-index is under the dialogs' scrim (z-50), so a dialog covers it.
 */
export interface HudProps {
	/** More buttons left of "Storage": the game puts the order board's here (#606). */
	readonly actions?: ReactNode;
	/** A notice under the player's pieces, top left. */
	readonly notice?: ReactNode;
	/** The storage dialog's open state, shared with the map's barn (#950). */
	readonly storageOpen?: OpenState;
	/** The save note's open state, which the onboarding tag waits for (#1439). */
	readonly noteOpen?: OpenState;
	/** The Storage tile's element, where the map's collected goods fly to (#1054). */
	readonly storageRef?: Ref<HTMLButtonElement>;
	/** Goods landed on Storage: each landing bumps the tile and shows what landed (#1054, #1133). */
	readonly landed?: Landed;
	/** The player's account (MUST-20, #1249). @default { kind: "none" } */
	readonly account?: HudAccount;
	/** True while a new Level is announced: the coin meter counts up only after it (#1486). */
	readonly isCountHeld?: boolean;
}

/**
 * The account as the HUD needs it, which `Game` composes from the account's own feature: `none` in
 * a game with no account (a test's), whose ⓘ shows the note alone and whose avatar opens nothing;
 * `reading` until it is read, which shows no ⓘ yet; then anonymous or linked, whose avatar opens
 * the account dialog (`onOpen`). Only the anonymous farm has the ⓘ, with the way to keep the farm
 * (`keepFarm`) under the note's words.
 */
export type HudAccount =
	| { readonly kind: "none" | "reading" }
	| { readonly kind: "anonymous"; readonly onOpen: () => void; readonly keepFarm: ReactNode }
	| { readonly kind: "linked"; readonly onOpen: () => void };

const noAccount: HudAccount = { kind: "none" };

export function Hud({
	notice,
	account = noAccount,
	noteOpen,
	isCountHeld = false,
	...corner
}: HudProps) {
	const coins = useFarm(selectCoins);
	const progress = useFarm(selectLevelProgress);
	const name = useFarm((s) => s.name);
	const isPhone = useIsPhone();
	useRefusalToasts();
	const publish = usePublishHudInset();
	const publishInset = useCallback(
		(element: HTMLElement | null) => measureInset(element, publish),
		[publish],
	);

	if (coins === null || progress === null) return null;

	const note = drawNote(account, isPhone, noteOpen);

	return (
		<section aria-label="Farm status" className="pointer-events-none fixed inset-0 z-40">
			{/* The box the HUD leaves the map, as #1132's Resolution sets it: measured, never seen. */}
			<div ref={publishInset} aria-hidden className={mapBoxClass} />
			<div className={topRowClass}>
				<div className={playerClass}>
					<div className="pointer-events-auto flex min-w-0">
						<PlayerPanel
							name={name}
							progress={progress}
							onOpenAccount={"onOpen" in account ? account.onOpen : undefined}
						/>
					</div>
					{/* A notice, under the player's own pieces; empty:hidden drops it while there is nothing. */}
					<div className="pointer-events-auto empty:hidden">{notice}</div>
				</div>
				{/* mr-auto: the coins keep the row's right end. Not `relative`: the note stands in the row. */}
				<div className="pointer-events-auto mr-auto flex h-15 shrink-0 items-center empty:hidden">
					{!isPhone && note}
				</div>
				<div className="pointer-events-auto flex h-15 shrink-0 items-center">
					<CoinMeter coins={coins} isHeld={isCountHeld} />
				</div>
			</div>
			<Corner note={isPhone ? note : null} {...corner} />
		</section>
	);
}

interface CornerProps extends Omit<HudProps, "notice" | "account" | "noteOpen" | "isCountHeld"> {
	/** The ⓘ, on top of the rail on a phone. */
	readonly note: ReactNode;
}

/** The bottom corner: the ⓘ on top of the rail on a phone, the order board and Storage. */
function Corner({ note, actions, storageOpen, storageRef, landed }: CornerProps) {
	return (
		<div className={cornerClass}>
			{note}
			{actions}
			<StorageButton
				{...(storageOpen ? { open: storageOpen } : {})}
				{...(storageRef === undefined ? {} : { tileRef: storageRef })}
				{...(landed === undefined ? {} : { landed })}
			/>
		</div>
	);
}

/**
 * The ⓘ and its note, beside the rail on a phone and below the top row elsewhere. It is the
 * anonymous farm's: hidden once linked, and until the account is read (#1249).
 */
function drawNote(account: HudAccount, isPhone: boolean, open?: OpenState): ReactNode {
	if (account.kind === "reading" || account.kind === "linked") return null;

	const keepFarm = account.kind === "anonymous" ? account.keepFarm : null;
	return (
		<SaveNote placement={isPhone ? "beside" : "below"} open={open}>
			{keepFarm}
		</SaveNote>
	);
}

/*
 * Where the pieces stand (#1132's Resolution; #1177): the player, the ⓘ (not on a phone, #1230) and
 * the coins along the top; the order board and Storage in a rail in the bottom right corner on a
 * phone (`phone`, globals.css) and in a row in the bottom left corner elsewhere. The top row is a
 * container, so the save note under it fits itself to the row's width (#1249). The edges are 12 px
 * on a phone and 16 px elsewhere, or the notch and the home bar where those are wider. The map's box
 * is the screen less 76 px at the top and the right on a phone, and 84 px at the top and 88 px at the
 * bottom elsewhere.
 */
/**
 * The player's column: 204 px wide on an upright phone, 300 px on its side and 380 px elsewhere, and
 * it shrinks before the coin meter does, 8 px from it (the row's gap).
 */
const playerClass = "grid min-w-0 shrink basis-95 gap-2 phone:basis-51 phone-side:basis-75";
const topRowClass =
	"@container pointer-events-none absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] left-[max(1rem,env(safe-area-inset-left))] flex items-start justify-between gap-2 phone:top-[max(0.75rem,env(safe-area-inset-top))] phone:right-[max(0.75rem,env(safe-area-inset-right))] phone:left-[max(0.75rem,env(safe-area-inset-left))]";
const cornerClass =
	"pointer-events-auto absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] flex items-center gap-2 phone:bottom-[max(0.75rem,env(safe-area-inset-bottom))] phone:left-auto phone:right-[max(0.75rem,env(safe-area-inset-right))] phone:flex-col";
const mapBoxClass =
	"invisible absolute top-[calc(max(1rem,env(safe-area-inset-top))+4.25rem)] right-0 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4.5rem)] left-0 phone:top-[calc(max(0.75rem,env(safe-area-inset-top))+4rem)] phone:right-[calc(max(0.75rem,env(safe-area-inset-right))+4rem)] phone:bottom-0";

/**
 * Measures the box the HUD leaves the map and publishes how far in it starts from each edge, in px,
 * to `Game`'s layout context, so the map centres the farm and keyboard-focused lots in it (#612,
 * #1017, #1177; WCAG 2.4.11). A ref callback, so it measures as the HUD mounts, in the same commit
 * as the map, which recentres on the first inset before the first paint. With no layout above (the
 * HUD tested alone), it measures nothing.
 */
function measureInset(
	element: HTMLElement | null,
	publish: ((inset: HudInset) => void) | null,
): (() => void) | undefined {
	if (element === null || publish === null) return undefined;

	const measure = () => {
		const box = element.getBoundingClientRect();
		publish({
			top: Math.ceil(box.top),
			right: Math.ceil(window.innerWidth - box.right),
			bottom: Math.ceil(window.innerHeight - box.bottom),
			left: Math.ceil(box.left),
		});
	};
	measure();
	const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
	observer?.observe(element);
	window.addEventListener("resize", measure);
	return () => {
		observer?.disconnect();
		window.removeEventListener("resize", measure);
		// The HUD's box is gone, so it covers nothing (the map's camera clamps to the whole screen).
		publish({ top: 0, right: 0, bottom: 0, left: 0 });
	};
}
