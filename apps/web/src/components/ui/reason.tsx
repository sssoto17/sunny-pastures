import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

export interface ReasonProps {
	/** The sentence saying why the button beside it is off. */
	readonly children: ReactNode;
}

/**
 * Why a button is off, as text beside it (#1051; BASE-03): a disabled button leaves the Tab order,
 * so its reason can't live in a tooltip. One style everywhere: a short line in body colour, not
 * muted, since the player needs it to act. It takes its own row in the grid or wrapping row it
 * sits in, under the button. Pattern: a presentational atom; rejected: a `reason` prop on Button,
 * which would tie the line's place in each layout to the button's markup.
 */
export function Reason({ children }: ReasonProps) {
	return <p className={reason()}>{children}</p>;
}

const reason = tv({ base: "col-span-full basis-full text-sm text-ink" });
