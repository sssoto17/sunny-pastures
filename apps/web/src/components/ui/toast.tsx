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
import { tv } from "tailwind-variants/lite";

import { iconButton } from "./button";
import { focusRing, raised } from "./shared";

type ToastTone = "neutral" | "success" | "danger";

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
		<AriaToastRegion queue={toastQueue} aria-label="Notifications" className={toast().region()}>
			{({ toast: item }) => {
				const { message, tone } = item.content;
				const styles = toast({ tone });
				return (
					<Toast toast={item} data-tone={tone} className={styles.toast()}>
						{/* The words carry the meaning, so the icon is hidden (#847). createElement,
						    since naming-convention lint refuses a PascalCase local to render as JSX. */}
						{createElement(toastTones[tone].icon, {
							size: 20,
							"aria-hidden": true,
							className: styles.icon(),
						})}
						<ToastContent className={styles.content()}>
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

const toast = tv({
	slots: {
		// Above the dialog scrim (z-50), so a toast raised while a dialog is open stays readable.
		// 4.25 rem above where the map controls' tray sits, max(0.75rem, inset) (map/index.tsx), so it
		// clears the tray (about 3.4 rem tall) with a 0.875 rem gap at 360 px (#612, #847). With no
		// home-bar inset that is 5 rem up.
		region: `fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+4.25rem)] left-1/2 z-60 flex w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 flex-col-reverse gap-2 rounded-lg ${focusRing}`,
		// React Aria 1.22's Toast sets no data-entering or data-exiting, so it takes no enter or exit
		// styles. The per-side border utilities follow `raised`'s shorthand in Tailwind's output, so
		// they refine its border rather than fight it.
		toast: `${raised} flex items-center gap-3 rounded-lg py-2 pr-2 shadow-raised ${focusRing}`,
		// Each clears 3:1 on linen (DESIGN.md, "Contrast"); in forced colours they turn CanvasText.
		icon: "shrink-0 forced-colors:text-[CanvasText]",
		content: "min-w-0 flex-1 text-sm",
	},
	// The tones (DESIGN.md, Components, "Toast"; #847). The padding is per tone, so the icons line
	// up whatever the edge.
	variants: {
		tone: {
			neutral: { toast: "pl-4", icon: "text-muted" },
			success: { toast: "border-l-4 border-l-success pl-3", icon: "text-success" },
			danger: {
				toast: "border-l-4 border-l-danger pl-3 forced-colors:border-2 forced-colors:border-l-4",
				icon: "text-danger",
			},
		} satisfies Record<ToastTone, { toast: string; icon: string }>,
	},
});
