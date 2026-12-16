import { tv } from "tailwind-variants/lite";

import { GoodPicture } from "./goodPicture";

export interface ToolCursorProps {
	/** The tool's picture, by sprite id. */
	readonly id: string;
	/** Whether it pulses, to say the piece under it is ready; held still while a press acts. */
	readonly isPulsing: boolean;
}

/**
 * A tool in place of a mouse's cursor over something ready (#1174, admin 16 Dec 2026): its picture
 * at a CarriedGood's size and shadow, with the attention cue's pulse. Its owner places it; this only
 * draws it. The pulse is an interface loop, so it rests under reduced motion.
 */
export function ToolCursor({ id, isPulsing }: ToolCursorProps) {
	return (
		<span data-pulsing={isPulsing} className={toolCursor({ isPulsing })}>
			<GoodPicture id={id} size="sm" />
		</span>
	);
}

const toolCursor = tv({
	base: "block drop-shadow-[0_2px_4px_rgb(60_40_20/0.25)]",
	variants: { isPulsing: { true: "animate-cue", false: "" } },
});
