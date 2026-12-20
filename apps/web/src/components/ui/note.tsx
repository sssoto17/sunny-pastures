import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

export interface NoteProps {
	/**
	 * `ok`: hedge green, enough; `short`: brick, not enough; `done`: muted, after a green tick;
	 * `plain`: body colour, a question that needs no verdict.
	 */
	readonly tone: "ok" | "short" | "done" | "plain";
	/** The line in words, which says it without the colour. */
	readonly children: ReactNode;
}

/**
 * A short line whose colour backs up its words (#1265, decided in #1146): what the orders ask of a
 * good ("Ask for 3, you have enough" in green, "you need 2 more" in brick), or a store at its last
 * step. Pattern: a presentational atom keyed on `tone`; rejected: a colour on Reason, which is one
 * body-coloured style everywhere (#1051).
 */
export function Note({ tone, children }: NoteProps) {
	return (
		<span data-tone={tone} className={note({ tone })}>
			{tone === "done" && <Check aria-hidden className="size-4.5 shrink-0 text-success" />}
			{children}
		</span>
	);
}

const note = tv({
	base: "inline-flex items-center gap-1.5 text-sm font-bold",
	variants: {
		tone: { ok: "text-success", short: "text-danger", done: "text-muted", plain: "text-ink" },
	},
});
