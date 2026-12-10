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
	Tab,
	TabList,
	TabPanel,
	Tabs,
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
	pickTile,
	popover,
	sheetDialog,
	spriteButton,
	tabbedDialog,
	tileButton,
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

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger" | "dangerQuiet";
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

export interface TileButtonProps {
	/** The button's name, for assistive tech: the tile shows only its picture. */
	label: string;
	/** The picture on the tile: a sprite or an icon, hidden from assistive tech. */
	icon: ReactNode;
	/** A count waiting on the player, as an attention badge, and the words it stands for. */
	attention?: { count: number; words: string } | null;
	onPress?: (event: PressEvent) => void;
}

/**
 * A HUD button (#911): a picture on a linen tile. With `attention` the badge shows the count, and
 * the name reads it in words ("Orders 2 to deliver").
 */
export function TileButton({ label, icon, attention = null, ...rest }: TileButtonProps) {
	const name =
		attention === null ? label : `${label} ${String(attention.count)} ${attention.words}`;
	return (
		<AriaButton {...rest} aria-label={name} className={tileButton.root}>
			<span aria-hidden className={tileButton.tile}>
				{icon}
			</span>
			{attention !== null && (
				<span aria-hidden className={tileButton.badge}>
					<Badge tone="attention">{attention.count}</Badge>
				</span>
			)}
		</AriaButton>
	);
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

/** A dialog's open state, as its owner holds it. */
export interface OpenState {
	readonly isOpen: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
}

/**
 * The open state a parent `shared`, so two entry points open one dialog (#950: the map's barn and
 * the HUD's Storage), or the component's own when no parent holds it. Pattern: a component that is
 * controlled when given the state and uncontrolled otherwise, as React Aria's own are; rejected: a
 * store slice for dialog state, which would put UI state beside the farm's.
 */
export function useOpenState(shared?: OpenState): OpenState {
	const [isOpen, setIsOpen] = useState(false);
	return shared ?? { isOpen, onOpenChange: setIsOpen };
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

export interface DialogTab {
	id: string;
	/** The tab's name: always its accessible name, shown only while the tab is selected. */
	label: string;
	/** The tab's picture, hidden from assistive tech. */
	icon: ReactNode;
	content: ReactNode;
}

export interface TabbedDialogProps {
	/** The dialog's accessible name; it has no visible heading, the tabs are its title. */
	title: string;
	/** The tab list's name, apart from the dialog's so it isn't said twice ("Stores"). */
	tabsLabel: string;
	tabs: readonly DialogTab[];
	/** The tab it opens on. */
	defaultTab: string;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/**
 * A modal of tabs (#911): folder tabs on the sheet's top edge and a visible close at the end of
 * their row. React Aria's Tabs give the arrow keys and the tab and panel roles.
 */
export function TabbedDialog({
	title,
	tabsLabel,
	tabs,
	defaultTab,
	isOpen,
	onOpenChange,
}: TabbedDialogProps) {
	return (
		<ModalOverlay
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isDismissable
			className={dialog.overlay}
		>
			<Modal className={tabbedDialog.modal}>
				<AriaDialog aria-label={title} className={tabbedDialog.dialog}>
					<Tabs defaultSelectedKey={defaultTab} className={tabbedDialog.tabs}>
						<div className={tabbedDialog.bar}>
							<TabList aria-label={tabsLabel} className={tabbedDialog.list}>
								{tabs.map((tab) => (
									<Tab key={tab.id} id={tab.id} aria-label={tab.label} className={tabbedDialog.tab}>
										{({ isSelected }) => (
											<>
												<span aria-hidden className="contents">
													{tab.icon}
												</span>
												{isSelected && <span aria-hidden>{tab.label}</span>}
											</>
										)}
									</Tab>
								))}
							</TabList>
							<AriaButton slot="close" aria-label={`Close ${title}`} className={tabbedDialog.close}>
								<X size={20} aria-hidden="true" />
							</AriaButton>
						</div>
						<div className={tabbedDialog.sheet}>
							{tabs.map((tab) => (
								<TabPanel key={tab.id} id={tab.id} className={tabbedDialog.panel}>
									{tab.content}
								</TabPanel>
							))}
						</div>
					</Tabs>
				</AriaDialog>
			</Modal>
		</ModalOverlay>
	);
}

export interface SheetDialogProps {
	/** Shown on the dialog's one folder tab, as its heading and accessible name. */
	title: string;
	/** The tab's picture, hidden from assistive tech. */
	icon: ReactNode;
	children: ReactNode;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/**
 * A modal in TabbedDialog's frame with a single folder tab, its heading (#914): one sheet height,
 * whose content scrolls inside it, and the same visible close.
 */
export function SheetDialog({ title, icon, children, isOpen, onOpenChange }: SheetDialogProps) {
	return (
		<ModalOverlay
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isDismissable
			className={dialog.overlay}
		>
			<Modal className={sheetDialog.modal}>
				<AriaDialog className={sheetDialog.dialog}>
					<div className={sheetDialog.frame}>
						<div className={sheetDialog.bar}>
							<div className={sheetDialog.title}>
								<span aria-hidden className="contents">
									{icon}
								</span>
								<Heading slot="title">{title}</Heading>
							</div>
							<AriaButton slot="close" aria-label={`Close ${title}`} className={sheetDialog.close}>
								<X size={20} aria-hidden="true" />
							</AriaButton>
						</div>
						<div className={sheetDialog.sheet}>
							<div className={sheetDialog.body}>{children}</div>
						</div>
					</div>
				</AriaDialog>
			</Modal>
		</ModalOverlay>
	);
}

export interface PickTileProps {
	/** The tile's accessible name: its picture is hidden. */
	label: string;
	isSelected: boolean;
	onPress: () => void;
	/** The tile's picture. */
	children: ReactNode;
	/** A small × on the top corner that acts on the tile's item without picking it. */
	dismiss?: { label: string; onPress: () => void } | null;
}

/** A tile in a set the player picks one of (#914); `aria-pressed` says which one is picked. */
export function PickTile({ label, isSelected, onPress, children, dismiss = null }: PickTileProps) {
	return (
		<div className={pickTile.root}>
			<AriaButton
				aria-label={label}
				aria-pressed={isSelected}
				onPress={onPress}
				className={pickTile.button}
			>
				<span aria-hidden className="contents">
					{children}
				</span>
			</AriaButton>
			{dismiss !== null && (
				<AriaButton
					aria-label={dismiss.label}
					onPress={dismiss.onPress}
					className={pickTile.dismiss}
				>
					<X size={16} aria-hidden="true" />
				</AriaButton>
			)}
		</div>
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
 * Each tone's leading icon, whose shape tells the tones apart where colour can't, and how long it
 * stays in ms; a danger toast says what to do next, so it stays longer. DESIGN.md, Components,
 * "Toast" has the reasons (#847).
 */
const toastTones = {
	neutral: { icon: Info, timeoutMs: 5000 },
	success: { icon: CircleCheck, timeoutMs: 5000 },
	danger: { icon: CircleAlert, timeoutMs: 8000 },
} as const satisfies Record<ToastTone, { icon: LucideIcon; timeoutMs: number }>;

const toastQueue = new ToastQueue<ToastContentValue>({ maxVisibleToasts: 3 });

/** Queues a message for the `ToastRegion`, which announces it in a live region. */
export function showToast(message: string, { tone = "neutral" }: ShowToastOptions = {}): void {
	toastQueue.add({ message, tone }, { timeout: toastTones[tone].timeoutMs });
}

/** Mount once, near the root; `showToast` feeds it. */
export function ToastRegion() {
	return (
		<AriaToastRegion queue={toastQueue} aria-label="Notifications" className={toast.region}>
			{({ toast: item }) => {
				const { message, tone } = item.content;
				return (
					<Toast toast={item} data-tone={tone} className={toast.toast({ tone })}>
						{/* The words carry the meaning, so the icon is hidden (#847). createElement,
						    since naming-convention lint refuses a PascalCase local to render as JSX. */}
						{createElement(toastTones[tone].icon, {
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
