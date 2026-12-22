import { useId, useMemo, type ComponentProps } from "react";

/** One rest or walk of a loop: it ends where and when the next starts, the last at the first. */
interface WalkLeg {
	/** When it starts, in ms into the loop. */
	readonly at: number;
	/** Where its feet start: the bottom centre of its box, in px in its parent's. */
	readonly x: number;
	readonly y: number;
	readonly pose: SheetPose;
	/** Faces left. */
	readonly isFlipped: boolean;
}

/** The sheets a SheetSprite plays, one at a time. */
export type SheetPose = "idle" | "eat" | "walk";

export interface Walk {
	/** The loop's length, in ms. */
	readonly duration: number;
	readonly legs: readonly WalkLeg[];
}

export interface WalkerProps extends ComponentProps<"div"> {
	readonly walk: Walk;
	/** Its box's width and height, in px. */
	readonly size: number;
	/** Decoration: a press falls through it. @default false */
	readonly isInert?: boolean;
}

/**
 * A box that walks a loop for ever (#1321, the pens' animals): it moves its children along `walk`,
 * stacks itself by its feet's y, and tells a SheetSprite inside which sheet to show and which way
 * to face. Motion always on (BASE-03, #1054). Pattern: the walk as data, played by CSS keyframes
 * written from it (ADR-0010, section 6c). The sheet and the facing are inherited custom properties
 * on the walk's own timeline, so a picture that remounts still matches the walk.
 */
export function Walker({ walk, size, isInert = false, children, ...rest }: WalkerProps) {
	const name = `walk-${useId()}`;
	const keyframes = useMemo(() => writeKeyframes(name, walk), [name, walk]);
	const [start] = walk.legs;
	if (start === undefined) return null;

	const play = (part: string, easing: string) =>
		`${name}-${part} ${String(walk.duration)}ms ${easing} infinite`;
	return (
		<>
			<style>{keyframes}</style>
			<div
				{...rest}
				className="absolute"
				style={{
					pointerEvents: isInert ? "none" : "auto",
					left: start.x - size / 2,
					top: start.y - size,
					width: size,
					height: size,
					zIndex: Math.round(start.y),
					animation: [
						play("move", "linear"),
						play("depth", "linear"),
						play("look", "step-end"),
					].join(),
				}}
			>
				{children}
			</div>
		</>
	);
}

/**
 * `walk` as three rules on one timeline: `move`, the place, alone so the compositor can run it;
 * `depth`, the feet's y, which a z-index takes in whole steps; and `look`, the sheet and the facing.
 */
function writeKeyframes(name: string, { duration, legs }: Walk): string {
	const [start] = legs;
	if (start === undefined) return "";

	const stops = [...legs, { ...start, at: duration }];
	const write = (part: string, style: (leg: WalkLeg) => string) => {
		const rules = stops.map((leg) => `${((leg.at / duration) * 100).toFixed(4)}%{${style(leg)}}`);
		return `@keyframes ${name}-${part}{${rules.join("")}}`;
	};
	return [
		write("move", ({ x, y }) => `translate:${toPx(x - start.x)} ${toPx(y - start.y)}`),
		write("depth", ({ y }) => `z-index:${String(Math.round(y))}`),
		write("look", ({ pose, isFlipped }) => {
			const sheets = (["idle", "eat", "walk"] as const).map(
				(each) => `--sheet-${each}:${each === pose ? "visible" : "hidden"}`,
			);
			return [...sheets, `--sheet-facing:${isFlipped ? "-1" : "1"}`].join(";");
		}),
	].join("\n");
}

function toPx(length: number): string {
	return `${length.toFixed(2)}px`;
}
