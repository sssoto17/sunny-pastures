import { tv } from "tailwind-variants/lite";

export interface FillCountProps {
	readonly value: number;
	readonly max: number;
}

/**
 * How full a store on the map is (#1527): "2/3" on a small linen pill, the same size on screen at
 * every zoom, as the ThoughtBubble over it. Its owner says it to assistive tech, so it is hidden
 * here. Pattern: a presentational atom. Rejected: a `Meter`, which is the HUD's and far wider.
 */
export function FillCount({ value, max }: FillCountProps) {
	return (
		<span aria-hidden className={fillCount()}>
			{value}/{max}
		</span>
	);
}

const fillCount = tv({
	base: "block origin-top rounded-full bg-card px-2 text-center text-xs leading-5 font-bold whitespace-nowrap text-ink tabular-nums shadow-flat [scale:calc(1/var(--map-zoom,1))]",
});
