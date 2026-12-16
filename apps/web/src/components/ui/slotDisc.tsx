import { Check, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface SlotDiscProps {
	/** The slot's name for assistive tech: "Bread, running, 2 min left", "Free slot". */
	readonly label: string;
	/** `running` carries the bar; `waiting` is faded; `done` stands raised; `free` is a dashed well. */
	readonly state: "running" | "waiting" | "done" | "free";
	/** The job's good: a `GoodPicture` at `xs`; none for a free slot. */
	readonly picture?: ReactNode;
	/** The running job's progress, from 0 to 1, for its bar. @default 0 */
	readonly progress?: number;
	/** A free slot's press: a "+" button that opens the recipes (#1055). */
	readonly onAdd?: () => void;
	/** The word under the disc: the time left, "Next", "Ready" or "Add". */
	readonly caption: string;
}

/**
 * One slot of a facility's queue (#1144, admin 14 Dec 2026, decided in #1055): a 48 px disc with its
 * word under it. The running job is a plain disc on the inset with a slim bar between it and the
 * time left (#1203: only the head's disc is ringed, so the job isn't shown twice); a free slot is a
 * dashed well, and with `onAdd` a "+" button 48 px across that opens the recipes. Pattern: a
 * presentational atom, the slot's words in its name, since its picture carries none; the word and
 * the bar are hidden from assistive tech, which reads the name.
 */
export function SlotDisc({ caption, ...disc }: SlotDiscProps) {
	const styles = slotDisc({ state: disc.state });
	return (
		<span className={styles.slot()}>
			<Disc {...disc} />
			{disc.state === "running" && <Bar progress={disc.progress ?? 0} />}
			<span aria-hidden className={styles.caption()}>
				{disc.state === "done" && <Check size={12} strokeWidth={3} className="text-success" />}
				{caption}
			</span>
		</span>
	);
}

function Disc({ label, state, picture = null, onAdd }: Omit<SlotDiscProps, "caption">) {
	const styles = slotDisc({ state });
	if (state === "free" && onAdd !== undefined) {
		return (
			<AriaButton aria-label={label} onPress={onAdd} className={styles.root()}>
				<Plus aria-hidden size={20} />
			</AriaButton>
		);
	}

	return (
		<span role="img" aria-label={label} className={styles.root()}>
			{picture}
		</span>
	);
}

/** The prototype's `mini` bar, 40 x 5 px: it eases over each second's tick, as the clock moves. */
function Bar({ progress }: { readonly progress: number }) {
	const styles = slotDisc();
	const width = `${String(Math.round(Math.min(1, Math.max(0, progress)) * 100))}%`;
	return (
		<span aria-hidden data-slot-bar className={styles.bar()}>
			<span style={{ width }} className={styles.fill()} />
		</span>
	);
}

const slotDisc = tv({
	slots: {
		root: "grid size-12 shrink-0 place-items-center rounded-full border-2",
		slot: "grid w-14 justify-items-center gap-0.75",
		bar: "-mt-px block h-1.25 w-10 overflow-hidden rounded-full bg-inset forced-colors:border forced-colors:border-[CanvasText]",
		fill: "block h-full rounded-full bg-success transition-[width] duration-900 ease-linear forced-colors:bg-[CanvasText]",
		caption:
			"inline-flex items-center gap-0.5 text-[0.6875rem] leading-tight font-bold whitespace-nowrap tabular-nums",
	},
	variants: {
		state: {
			running: { root: "border-transparent bg-inset", caption: "text-ink" },
			waiting: { root: "border-transparent bg-inset *:opacity-55", caption: "text-muted" },
			done: {
				root: "border-transparent bg-card shadow-raised forced-colors:border-[CanvasText]",
				caption: "text-ink",
			},
			free: {
				caption: "text-muted",
				// The edge stays `muted`: the prototype's `edge` is 1.39:1, and DESIGN.md never lets it
				// be a component's only boundary (#1203).
				root: [
					"cursor-pointer border-dashed border-muted text-muted",
					"transition-colors duration-(--duration-fast) ease-out data-hovered:border-accent data-hovered:text-accent",
					focusRing,
				].join(" "),
			},
		},
	},
});
