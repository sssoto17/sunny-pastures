"use client";

import { CircleAlert, CircleCheck, Info, X, type LucideIcon } from "lucide-react";
import { createElement } from "react";
import {
	Button as AriaButton,
	UNSTABLE_ToastRegion as AriaToastRegion,
	Text,
	UNSTABLE_Toast as Toast,
	UNSTABLE_ToastContent as ToastContent,
	UNSTABLE_ToastQueue as ToastQueue,
} from "react-aria-components";

import { iconButton } from "./button";
import { toast } from "./styles";

export { Badge } from "./badge";
export { Button, IconButton } from "./button";
export { Dialog, useOpenState, type OpenState } from "./dialog";
export { focusTargetClass } from "./focusTarget";
export { Meter } from "./meter";
export { Panel } from "./panel";
export { PickTile } from "./pickTile";
export { Popover } from "./popover";
export { SheetDialog } from "./sheetDialog";
export { SpriteButton } from "./spriteButton";
export { TabbedDialog } from "./tabbedDialog";
export { TileButton } from "./tileButton";

/**
 * The UI primitives (ADR-0010, section 6): thin React Aria wrappers every screen uses. Callers pass
 * no class names, colours or sizes; each primitive sets `data-variant`, `data-size` or `data-tone`
 * from its props and takes its styles from `styles.ts`, keyed on the same props (#611). Pattern:
 * Adapter over React Aria Components, with a closed set of variants.
 */

export type ToastTone = "neutral" | "success" | "danger";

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
