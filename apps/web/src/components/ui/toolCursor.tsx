import { tv } from "tailwind-variants/lite";

import { Sprite, type SpriteId } from "@/client/sprites";

export interface ToolCursorProps {
	/** The tool's picture. */
	readonly id: SpriteId;
	/** Its width and height in px, which its owner takes from the piece under it. */
	readonly size: number;
	/** Whether it pulses, to say the piece under it is ready; held still while a press acts. */
	readonly isPulsing: boolean;
}

/**
 * A tool in place of a mouse's cursor over something ready (#1174, admin 16 Dec 2026): its picture
 * sized to the piece, over a CarriedGood's shadow, with the attention cue's pulse. Its owner places
 * and sizes it; this only draws it. The pulse is the map's own motion, like the ripe crop's hop
 * under it, so it runs for every player (DESIGN.md, The Still Stall Rule).
 */
export function ToolCursor({ id, size, isPulsing }: ToolCursorProps) {
	return (
		<span data-pulsing={isPulsing} className={toolCursor({ isPulsing })}>
			<Sprite
				id={id}
				alt=""
				className="max-w-none object-contain"
				style={{ width: size, height: size }}
			/>
		</span>
	);
}

const toolCursor = tv({
	base: "block drop-shadow-[0_2px_4px_rgb(60_40_20/0.25)]",
	variants: {
		isPulsing: {
			true: "animate-[cue-pulse_var(--duration-cue)_var(--ease-in-out)_infinite]",
			false: "",
		},
	},
});
