import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SheetSprite, Walker } from "../index";

const sheets = { idle: "idle.webp", eat: "eat.webp", walk: "walk.webp" };

function renderSheet(offset = 0.25) {
	const { container } = render(<SheetSprite sheets={sheets} offset={offset} />);
	const root = container.firstElementChild as HTMLElement;
	const [shadow, cell] = [...root.children] as HTMLElement[];
	return { root, shadow, cell, images: [...root.querySelectorAll("img")] };
}

describe("SheetSprite", () => {
	it("fills its box, hidden from assistive technology and taking no press", () => {
		const { root, images } = renderSheet();

		expect(root.getAttribute("aria-hidden")).toBe("true");
		expect(root.className).toContain("size-full");
		expect(root.className).toContain("pointer-events-none");
		expect(images.map((each) => each.alt)).toEqual(["", "", ""]);
	});

	it("steps each sheet's 6 cells across a clipped cell, and shows the one its walker names", () => {
		const { cell, images } = renderSheet();

		expect(cell?.className).toContain("overflow-hidden");
		expect(images.map((each) => each.getAttribute("src"))).toEqual(Object.values(sheets));
		for (const image of images) {
			expect(image.className).toContain("w-[600%]");
			expect(image.className).toContain("sheet-frames_steps(6)_infinite");
		}
		// Without a walker it idles.
		expect(images.map((each) => /visibility:([^\]]+)/.exec(each.className)?.[1])).toEqual([
			"var(--sheet-idle,visible)",
			"var(--sheet-eat,hidden)",
			"var(--sheet-walk,hidden)",
		]);
	});

	it("plays a loop in 1.5 s, every sheet alike (#1364)", () => {
		const times = renderSheet().images.map((each) => each.style.animationDuration);

		expect(times).toEqual(["1500ms", "1500ms", "1500ms"]);
	});

	it("loads after the farm's own pictures, as the props do", () => {
		for (const image of renderSheet().images) {
			expect(image.getAttribute("loading")).toBe("lazy");
			expect(image.getAttribute("fetchpriority")).toBe("low");
			expect(image.getAttribute("decoding")).toBe("async");
		}
	});

	it("starts its offset into the loop, every sheet together", () => {
		const delays = renderSheet().images.map((each) => each.style.animationDelay);

		expect(delays).toEqual(["-375ms", "-375ms", "-375ms"]);
		// A share of 0 starts at the loop's top.
		expect(renderSheet(0).images.map((each) => each.style.animationDelay)).toEqual([
			"0ms",
			"0ms",
			"0ms",
		]);
	});

	it("turns its sheets the way its walker faces, not its shadow", () => {
		const { cell, shadow } = renderSheet();

		expect(cell?.className).toContain("[scale:var(--sheet-facing,1)_1]");
		expect(shadow?.className).not.toContain("--sheet-facing");
		expect(shadow?.className).toContain("rounded-[50%]");
	});

	it("reads only what a Walker writes: the three sheets and the facing (#1321)", () => {
		const legs = [{ at: 0, x: 0, y: 0, pose: "idle", isFlipped: false }] as const;
		const { container } = render(
			<Walker walk={{ duration: 1000, legs }} size={20}>
				<SheetSprite sheets={sheets} offset={0} />
			</Walker>,
		);
		const css = container.querySelector("style")?.textContent ?? "";
		const read = [...container.innerHTML.matchAll(/var\((--sheet-\w+)/g)].map(([, name]) => name);

		expect(read).toHaveLength(4);
		expect(new Set(read).size).toBe(4);
		for (const name of read) expect(css).toContain(`${String(name)}:`);
	});

	it("tells its owner when any one of its sheets fails to load", () => {
		for (const pose of [0, 1, 2]) {
			const onError = vi.fn();
			const { container } = render(<SheetSprite sheets={sheets} offset={0} onError={onError} />);
			const images = container.querySelectorAll("img");
			const image = images[pose];
			if (image === undefined) throw new Error("A sheet is missing.");

			expect(onError).not.toHaveBeenCalled();
			fireEvent.error(image);
			expect(onError).toHaveBeenCalledTimes(1);
		}
	});
});
