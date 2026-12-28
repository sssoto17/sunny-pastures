import type { ReactNode, Ref } from "react";
import { tv } from "tailwind-variants/lite";

import type { CustomStyle, ScreenPoint } from "./flight";

export interface CrateProps {
	/** The crate's picture, square, hidden from assistive tech. */
	readonly picture: ReactNode;
	/** The picture it turns into as it opens. */
	readonly openPicture: ReactNode;
	/** Shut, it pops up at about twice its size, wiggles and squashes, ready to spring; open, it settles. */
	readonly isOpen: boolean;
	readonly ref?: Ref<HTMLSpanElement>;
}

/** How long a shut crate wiggles before it opens by itself, the length of `crate-pop` (#1293). */
export const crateShutMs = 900;

/**
 * The crate a StageDialog's pieces spring out of (#1486, decided in #1293): it pops up where it will
 * stay, and shrinks to its 104 px as it opens. The motion is one-off and plays for every player.
 * Pattern: a presentational atom, its two states two keyframes. Rejected: one long animation, which
 * a tap couldn't cut short.
 */
export function Crate({ picture, openPicture, isOpen, ref }: CrateProps) {
	return (
		<span ref={ref} aria-hidden data-crate={isOpen ? "open" : "shut"} className={crateBox}>
			<span className={crate({ isOpen })}>{isOpen ? openPicture : picture}</span>
		</span>
	);
}

/** Lower than its picture, whose top is air, so the pieces above stand close to it. */
const crateBox = "relative mt-0.5 block h-18.5 w-26";

const crate = tv({
	base: "absolute bottom-0 left-0 grid size-26 origin-[50%_88%] grid-rows-1 place-items-center drop-shadow-[0_8px_6px_rgb(60_40_20/0.35)] *:size-full *:object-contain",
	variants: {
		isOpen: {
			true: "animate-[crate-spill_560ms_var(--ease-out)]",
			false: "animate-[crate-pop_900ms_linear_both]",
		},
	},
});

interface LeavesProps {
	readonly at: ScreenPoint;
	/** @default "md" */
	readonly size?: "sm" | "md";
}

/**
 * Leaves and petals thrown once from the open crate, arcing out and falling past it (#1293): 30, in
 * the scene colours, gone in about 2 s. It fills its parent and cuts them off at its edges.
 * Decoration only. Pattern: a fixed table and one keyframes rule fed by custom properties, as
 * `CoinFountain`; distances are in crate widths, so they keep their share of it. `sm` throws them
 * less far, for a piece on the map (#1527).
 */
export function Leaves({ at, size = "md" }: LeavesProps) {
	return (
		<span
			aria-hidden
			data-leaves=""
			className={`pointer-events-none absolute inset-0 overflow-hidden ${size === "sm" ? "[--crate:4rem]" : "[--crate:6.5rem]"}`}
		>
			{leaves.map(({ x, y, turn, ms, colour }, index) => {
				const style: CustomStyle = {
					"--leaf-x": `calc(${String(x)} * var(--crate))`,
					"--leaf-y": `calc(${String(y)} * var(--crate))`,
					"--leaf-turn": `${String(turn)}deg`,
				};
				return (
					<span
						// A fixed table, so a leaf's place is its key.
						key={index}
						className={`absolute block h-[7px] w-2.5 animate-[leaf-fly_linear_both] rounded-[999px_0] ${colour}`}
						style={{ ...style, left: at.x, top: at.y, animationDuration: `${String(ms)}ms` }}
					/>
				);
			})}
		</span>
	);
}

const leafColours = [
	"bg-scene-wheat",
	"bg-scene-gold",
	"bg-scene-roof",
	"bg-scene-grass-3",
	"bg-card",
] as const;

/** Fanned over the half circle above the crate, each at its own reach, turn and speed. */
const leaves = Array.from({ length: 30 }, (_, i) => {
	const angle = -Math.PI * ((i + 0.5) / 30);
	const reach = 1.25 + ((i * 53) % 110) / 104;
	return {
		x: round(Math.cos(angle) * reach * 1.4),
		y: round(Math.sin(angle) * reach),
		turn: ((i * 97) % 540) - 270,
		ms: 1700 + ((i * 41) % 500),
		colour: leafColours[i % leafColours.length] ?? "bg-card",
	};
});

/** Two decimals, so the server and the browser write the same style. */
function round(value: number): number {
	return Math.round(value * 100) / 100;
}
