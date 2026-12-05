"use client";

import { CircleAlert, CircleCheck, Info, X, type LucideIcon } from "lucide-react";
import {
	createElement,
	useEffect,
	useState,
	type FocusEvent,
	type ReactElement,
	type ReactNode,
} from "react";
import {
	Button as AriaButton,
	Dialog as AriaDialog,
	Meter as AriaMeter,
	Popover as AriaPopover,
	UNSTABLE_ToastRegion as AriaToastRegion,
	DialogTrigger,
	Heading,
	Label,
	Modal,
	ModalOverlay,
	OverlayArrow,
	Text,
	UNSTABLE_Toast as Toast,
	UNSTABLE_ToastContent as ToastContent,
	UNSTABLE_ToastQueue as ToastQueue,
} from "react-aria-components";
import type { PressEvent } from "react-aria-components";

import {
	badge,
	button,
	dialog,
	focusTarget,
	iconButton,
	meter,
	panel,
	popover,
	spriteButton,
	toast,
} from "./styles";

/**
 * The UI primitives (ADR-0010, section 6): thin React Aria wrappers every screen uses. Callers pass
 * no class names, colours or sizes; each primitive sets `data-variant`, `data-size` or `data-tone`
 * from its props and takes its styles from `styles.ts`, keyed on the same props (#611). Pattern:
 * Adapter over React Aria Components, with a closed set of variants.
 */

/**
 * The class for a heading or line a screen moves focus to with `tabIndex={-1}`: its ring shows for
 * keyboard focus only. A class, not a component, since the element is the screen's own (#612).
 */
export const focusTargetClass = focusTarget;

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ButtonSize = "sm" | "md";
export type BadgeTone = "neutral" | "attention" | "success";
export type ToastTone = "neutral" | "success" | "danger";

export interface ButtonProps {
	/** @default "secondary" */
	variant?: ButtonVariant;
	/** @default "md" */
	size?: ButtonSize;
	children: ReactNode;
	onPress?: (event: PressEvent) => void;
	isDisabled?: boolean;
}

export function Button({ variant = "secondary", size = "md", ...rest }: ButtonProps) {
	return (
		<AriaButton
			{...rest}
			data-variant={variant}
			data-size={size}
			className={button({ variant, size })}
		/>
	);
}

export interface IconButtonProps {
	/** The accessible name: an icon has no text of its own. */
	label: string;
	/** @default "quiet" */
	variant?: ButtonVariant;
	/** @default "md" */
	size?: ButtonSize;
	/** The icon. */
	children: ReactNode;
	onPress?: (event: PressEvent) => void;
	isDisabled?: boolean;
}

export function IconButton({ label, variant = "quiet", size = "md", ...rest }: IconButtonProps) {
	return (
		<AriaButton
			{...rest}
			aria-label={label}
			data-variant={variant}
			data-size={size}
			className={iconButton({ variant, size })}
		/>
	);
}

export interface SpriteButtonProps {
	/** The sprite, whose `alt` names the button, and its hit area. */
	children: ReactNode;
	onPress?: (event: PressEvent) => void;
	onFocus?: (event: FocusEvent) => void;
}

/** A piece on the map: a button that is only its picture, with the shared focus ring (#612). */
export function SpriteButton(props: SpriteButtonProps) {
	return <AriaButton {...props} className={spriteButton} />;
}

export interface BadgeProps {
	/** @default "neutral" */
	tone?: BadgeTone;
	children: ReactNode;
}

/** One pulse of an attention cue, in ms: `--duration-cue`, which animates `[data-pulse]` (admin, 4 Dec; #611). */
const pulseCycleMs = 1600;
/** An attention cue pulses this many cycles after it appears, then rests (ADR-0010). */
const pulseCycles = 3;

/**
 * An `attention` badge sets `data-pulse` for its first `pulseCycles` cycles, then rests (ADR-0010,
 * "Accessibility bar"). Under `prefers-reduced-motion: reduce` it never sets it.
 */
export function Badge({ tone = "neutral", children }: BadgeProps) {
	const isPulsing = usePulse(tone === "attention");
	return (
		<span data-tone={tone} {...(isPulsing ? { "data-pulse": "" } : {})} className={badge({ tone })}>
			{children}
		</span>
	);
}

/** True for the first cycles after mount while `isOn`; never under reduced motion. */
function usePulse(isOn: boolean): boolean {
	const [isPulsing, setIsPulsing] = useState(false);
	useEffect(() => {
		const isStill =
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (!isOn || isStill) return;

		setIsPulsing(true);
		const timer = setTimeout(() => {
			setIsPulsing(false);
		}, pulseCycles * pulseCycleMs);
		return () => {
			clearTimeout(timer);
		};
	}, [isOn]);
	return isPulsing;
}

export interface PanelProps {
	/** The region's accessible name. */
	label: string;
	children: ReactNode;
}

export function Panel({ label, children }: PanelProps) {
	return (
		<section aria-label={label} data-panel="" className={panel}>
			{children}
		</section>
	);
}

export interface MeterProps {
	label: string;
	value: number;
	max: number;
	/** The value as words, shown and announced in place of the default percentage. */
	valueLabel?: string;
}

export function Meter({ label, value, max, valueLabel }: MeterProps) {
	return (
		<AriaMeter
			value={value}
			minValue={0}
			maxValue={max}
			valueLabel={valueLabel}
			className={meter.root}
		>
			{({ valueText, percentage }) => (
				<>
					<Label className={meter.label}>{label}</Label>
					<span className={meter.value}>{valueText}</span>
					<div data-meter-track="" className={meter.track}>
						<div
							data-meter-fill=""
							className={meter.fill}
							style={{ width: `${String(percentage)}%` }}
						/>
					</div>
				</>
			)}
		</AriaMeter>
	);
}

export interface PopoverProps {
	/** The element that opens it: a `Button` or an `IconButton`. */
	trigger: ReactElement;
	/** The popover's accessible name. */
	label: string;
	/** Content, or a function of `close`, for a button inside that closes the popover. */
	children: ReactNode | ((close: () => void) => ReactNode);
}

export function Popover({ trigger, label, children }: PopoverProps) {
	return (
		<DialogTrigger>
			{trigger}
			<AriaPopover offset={12} className={popover.root}>
				<OverlayArrow className="group">
					<svg
						width={16}
						height={8}
						viewBox="0 0 16 8"
						aria-hidden="true"
						className={popover.arrow}
					>
						<path d="M0 0 L8 8 L16 0" />
					</svg>
				</OverlayArrow>
				<AriaDialog aria-label={label} className={popover.dialog}>
					{typeof children === "function" ? ({ close }) => children(close) : children}
				</AriaDialog>
			</AriaPopover>
		</DialogTrigger>
	);
}

export interface DialogProps {
	/** Shown as the dialog's heading and its accessible name. */
	title: string;
	children: ReactNode;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/** A modal: focus stays inside while it is open, and Escape closes it. */
export function Dialog({ title, children, isOpen, onOpenChange }: DialogProps) {
	return (
		<ModalOverlay
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isDismissable
			className={dialog.overlay}
		>
			<Modal className={dialog.modal}>
				<AriaDialog className={dialog.dialog}>
					{/* A visible close, since Escape doesn't exist on touch (#611 critique). */}
					<div className={dialog.header}>
						<Heading slot="title" className={dialog.heading}>
							{title}
						</Heading>
						<AriaButton
							slot="close"
							aria-label={`Close ${title}`}
							className={iconButton({ variant: "quiet", size: "md" })}
						>
							<X size={20} aria-hidden="true" />
						</AriaButton>
					</div>
					{children}
				</AriaDialog>
			</Modal>
		</ModalOverlay>
	);
}

interface ToastContentValue {
	message: string;
	tone: ToastTone;
}

interface ShowToastOptions {
	/** @default "neutral" */
	tone?: ToastTone;
}

/**
 * Each tone's leading icon: the shape tells the tones apart where colour can't, in forced colours
 * or for a player who doesn't see the hue (DESIGN.md, "The Never Colour Alone Rule"; #847).
 */
const toastIcons = {
	neutral: Info,
	success: CircleCheck,
	danger: CircleAlert,
} as const satisfies Record<ToastTone, LucideIcon>;

/**
 * How long each tone stays, in ms. A danger toast says what to do next (DESIGN.md, "Brick"), so it
 * stays longer to be read (#847). React Aria pauses the timer while the region is hovered or focused.
 */
const toastTimeoutsMs = {
	neutral: 5000,
	success: 5000,
	danger: 8000,
} as const satisfies Record<ToastTone, number>;

const toastQueue = new ToastQueue<ToastContentValue>({ maxVisibleToasts: 3 });

/** Queues a message for the `ToastRegion`, which announces it in a live region. */
export function showToast(message: string, { tone = "neutral" }: ShowToastOptions = {}): void {
	toastQueue.add({ message, tone }, { timeout: toastTimeoutsMs[tone] });
}

/** Mount once, near the root; `showToast` feeds it. */
export function ToastRegion() {
	return (
		<AriaToastRegion queue={toastQueue} aria-label="Notifications" className={toast.region}>
			{({ toast: item }) => {
				const { message, tone } = item.content;
				return (
					<Toast toast={item} data-tone={tone} className={toast.toast({ tone })}>
						{/* The message's words carry the meaning, so the icon is hidden (#847). */}
						{createElement(toastIcons[tone], {
							size: 20,
							"aria-hidden": true,
							className: toast.icon({ tone }),
						})}
						<ToastContent className={toast.content}>
							<Text slot="title">{message}</Text>
						</ToastContent>
						<AriaButton
							slot="close"
							aria-label="Dismiss"
							className={iconButton({ variant: "quiet", size: "sm" })}
						>
							<X size={16} aria-hidden="true" />
						</AriaButton>
					</Toast>
				);
			}}
		</AriaToastRegion>
	);
}
