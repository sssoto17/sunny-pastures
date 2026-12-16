import { Plus } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface SlotDiscProps {
	/** The slot's name for assistive tech: "Bread, running, 2 min left", "Free slot". */
	readonly label: string;
	/** `running` is ringed by `progress`; `waiting` is faded; `done` stands raised; `free` is a dashed well. */
	readonly state: "running" | "waiting" | "done" | "free";
	/** The job's good: a `GoodPicture` at `xs`; none for a free slot. */
	readonly picture?: ReactNode;
	/** The running job's progress, from 0 to 1. @default 0 */
	readonly progress?: number;
	/** A free slot's press: a "+" button that opens the recipes (#1055). */
	readonly onAdd?: () => void;
}

/**
 * One slot of a facility's queue (#1144, admin 14 Dec 2026, decided in #1055): a 48 px disc. A free
 * slot is a dashed well, and with `onAdd` a "+" button 48 px across that opens the recipes; the
 * running job is ringed by its progress as the map's badge is. Pattern: a presentational atom, the
 * slot's words in its name, since its picture carries none.
 */
export function SlotDisc({ label, state, picture = null, progress = 0, onAdd }: SlotDiscProps) {
	const styles = slotDisc({ state });
	if (state === "free" && onAdd !== undefined) {
		return (
			<AriaButton aria-label={label} onPress={onAdd} className={styles.root()}>
				<Plus aria-hidden size={20} />
			</AriaButton>
		);
	}

	const style: CSSProperties & Record<"--ring", string> = {
		"--ring": `${String(Math.round(Math.min(1, Math.max(0, progress)) * 360))}deg`,
	};
	return (
		<span role="img" aria-label={label} style={style} className={styles.root()}>
			{picture}
		</span>
	);
}

const slotDisc = tv({
	slots: {
		root: "relative grid size-12 shrink-0 place-items-center rounded-full border-2 *:relative",
	},
	variants: {
		state: {
			running: {
				root: "border-transparent bg-[conic-gradient(var(--color-success)_var(--ring),var(--color-inset)_0)] before:absolute before:inset-1 before:rounded-full before:bg-card forced-colors:border-[CanvasText]",
			},
			waiting: { root: "border-transparent bg-inset *:opacity-55" },
			done: { root: "border-transparent bg-card shadow-raised forced-colors:border-[CanvasText]" },
			free: {
				root: [
					"cursor-pointer border-dashed border-muted text-muted",
					"transition-colors duration-(--duration-fast) ease-out data-hovered:border-accent data-hovered:text-accent-ink",
					focusRing,
				].join(" "),
			},
		},
	},
});
