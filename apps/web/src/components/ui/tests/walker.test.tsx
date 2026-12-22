import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Walker } from "../index";

const walk = {
	duration: 4000,
	legs: [
		{ at: 0, x: 50, y: 40, pose: "eat", isFlipped: false },
		{ at: 1000, x: 50, y: 40, pose: "walk", isFlipped: true },
		{ at: 3000, x: 30, y: 45.6, pose: "walk", isFlipped: false },
	],
} as const;

function renderWalker(isInert = false) {
	const { container } = render(<Walker walk={walk} size={20} isInert={isInert} data-spot={1} />);
	const box = container.querySelector("div");
	const css = container.querySelector("style")?.textContent ?? "";
	/** One rule's stops, as `[percent, style]`. */
	const readStops = (part: string) => {
		const rule = css.split("\n").find((each) => each.includes(`-${part}{`)) ?? "";
		return [...rule.matchAll(/([\d.]+)%\{([^}]*)\}/g)].map(([, at, style]) => [Number(at), style]);
	};
	return { box, css, readStops };
}

describe("Walker (#1321)", () => {
	it("moves from its first point along the walk and back, with its feet's y as its depth", () => {
		const { box, readStops } = renderWalker();

		// Its feet, the box's bottom centre, stand on (50, 40).
		expect([box?.style.left, box?.style.top, box?.style.zIndex]).toEqual(["40px", "20px", "40"]);
		expect(readStops("move")).toEqual([
			[0, "translate:0.00px 0.00px"],
			[25, "translate:0.00px 0.00px"],
			[75, "translate:-20.00px 5.60px"],
			[100, "translate:0.00px 0.00px"],
		]);
		expect(readStops("depth").map(([, style]) => style)).toEqual(
			[40, 40, 46, 40].map((y) => `z-index:${String(y)}`),
		);
	});

	it("shows one sheet at a time, the walk's while it moves, mirrored when it heads left", () => {
		const looks = renderWalker().readStops("look");

		// Every sheet's state at every stop: one left visible would draw over the one meant.
		const sheets = looks.map(([, style]) =>
			[...String(style).matchAll(/--sheet-(\w+):(visible|hidden)/g)].map(
				([, sheet, state]) => `${String(sheet)} ${String(state)}`,
			),
		);
		const eating = ["idle hidden", "eat visible", "walk hidden"];
		const walking = ["idle hidden", "eat hidden", "walk visible"];
		expect(sheets).toEqual([eating, walking, walking, eating]);
		expect(looks.map(([, style]) => /facing:(-?1)/.exec(String(style))?.[1])).toEqual([
			"1",
			"-1",
			"1",
			"1",
		]);
	});

	it("plays its three rules on one endless timeline, under its own names", () => {
		const { box, css } = renderWalker();
		const names = [...css.matchAll(/@keyframes ([^{]+)\{/g)].map(([, name]) => name);

		// jsdom writes each animation back in its own order, and `step-end` as `steps(1)`.
		expect(box?.style.animation.split(", ")).toEqual([
			`4000ms linear infinite ${String(names[0])}`,
			`4000ms linear infinite ${String(names[1])}`,
			`4000ms steps(1) infinite ${String(names[2])}`,
		]);
		expect(renderWalker().css).not.toBe(css);
	});

	it("takes presses unless it is decoration, and keeps its owner's attributes", () => {
		expect(renderWalker().box?.style.pointerEvents).toBe("auto");
		const { box } = renderWalker(true);
		expect(box?.style.pointerEvents).toBe("none");
		expect(box?.dataset["spot"]).toBe("1");
	});
});
