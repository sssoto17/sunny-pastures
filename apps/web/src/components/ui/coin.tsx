import { tv } from "tailwind-variants/lite";

import { useDecodedArt } from "@/client/sprites";

export interface CoinProps {
	/** 16, 28 or 48 px: beside a short price, beside a reward, on the HUD's coin meter. @default "md" */
	readonly size?: "sm" | "md" | "lg";
}

/**
 * The one coin picture (#1051): every price and reward, and the HUD's coin meter, show it, so a
 * first-time player reads one thing as money. The art's coin once its file has decoded (#1037);
 * until then, and when there is no such file, a gold coin with a stamped rim and a sprig, drawn
 * rather than taken from the icon set (Lucide's `Coins` read as a paperclip on the sale badge). Both
 * fill the same box, so the swap moves nothing around it.
 * Decoration only: the words beside it carry the value. Its fills are scene colours, which carry no
 * text or state (DESIGN.md, "Scene").
 */
export function Coin({ size = "md" }: CoinProps) {
	const art = useDecodedArt("coins");
	if (art !== null) {
		return (
			<img
				src={art.src}
				alt=""
				aria-hidden
				data-size={size}
				className={coin({ size })}
				crossOrigin="anonymous"
				// Drawn in the frame it mounts in, so the swap leaves no gap.
				decoding="sync"
				// A coin in a map tag can be where a pan starts; an image drag would cancel it.
				draggable={false}
				onError={art.onError}
			/>
		);
	}

	return (
		<svg viewBox="0 0 32 32" aria-hidden data-size={size} className={coin({ size })}>
			<circle cx="16" cy="17" r="14" className="fill-warning" />
			<circle cx="16" cy="15.5" r="14" className="fill-scene-gold" />
			<circle
				cx="16"
				cy="15.5"
				r="10"
				className="fill-none stroke-warning/45"
				strokeWidth="1.5"
				strokeDasharray="1.5 2.2"
			/>
			<path
				d="M16 21.5V11m0 3.5c-1.8-.2-3.2-1.4-3.6-3.2 1.8.1 3.3 1.3 3.6 3.2Zm0 3c1.8-.2 3.2-1.4 3.6-3.2-1.8.1-3.3 1.3-3.6 3.2Z"
				className="fill-warning/70 stroke-warning/70"
				strokeWidth="1.2"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path
				d="M7.5 11.5a10 10 0 0 1 6-5.2"
				className="fill-none stroke-card/70"
				strokeWidth="2"
				strokeLinecap="round"
			/>
		</svg>
	);
}

const coin = tv({
	// Inline with a price's words, sitting on their baseline like a letter.
	// `max-w-none` undoes the reset's limit on an `<img>`, so the art's box is always the drawing's.
	base: "inline-block max-w-none shrink-0 object-contain align-text-bottom",
	variants: { size: { sm: "size-4", md: "size-7", lg: "size-12" } },
});
