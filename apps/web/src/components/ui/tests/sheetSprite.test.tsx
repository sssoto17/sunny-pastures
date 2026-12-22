import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SheetSprite } from "../index";

function renderSheet(isFlipped?: boolean) {
	const { container } = render(
		<SheetSprite
			src="idle.webp"
			altSrc="eat.webp"
			offset={0.25}
			{...(isFlipped === undefined ? {} : { isFlipped })}
		/>,
	);
	const root = container.firstElementChild as HTMLElement;
	const [shadow, cell] = [...root.children] as HTMLElement[];
	const [main, alt] = [...(cell?.querySelectorAll("img") ?? [])];
	return { root, shadow, cell, main, alt };
}

describe("SheetSprite", () => {
	it("fills its box, hidden from assistive technology and taking no press", () => {
		const { root, main } = renderSheet();

		expect(root.getAttribute("aria-hidden")).toBe("true");
		expect(root.className).toContain("size-full");
		expect(root.className).toContain("pointer-events-none");
		expect(main?.getAttribute("alt")).toBe("");
	});

	it("steps each sheet's 6 cells across a clipped cell, the main one resting and the other turning", () => {
		const { cell, main, alt } = renderSheet();

		expect(cell?.className).toContain("overflow-hidden");
		expect(main?.getAttribute("src")).toBe("idle.webp");
		expect(alt?.getAttribute("src")).toBe("eat.webp");
		expect(main?.className).toContain("w-[600%]");
		expect(main?.className).toContain(
			"sheet-frames_steps(6)_infinite,sheet-rest_step-end_infinite",
		);
		expect(alt?.className).toContain("sheet-frames_steps(6)_infinite,sheet-turn_step-end_infinite");
		expect(alt?.className).toContain("invisible");
	});

	it("plays a loop in 1.5 s and the whole cycle in 12 s, both sheets alike (#1364)", () => {
		const { main, alt } = renderSheet();

		expect(main?.style.animationDuration).toBe("1500ms, 12000ms");
		expect(alt?.style.animationDuration).toBe("1500ms, 12000ms");
	});

	it("loads after the farm's own pictures, as the props do", () => {
		const { main } = renderSheet();

		expect(main?.getAttribute("loading")).toBe("lazy");
		expect(main?.getAttribute("fetchpriority")).toBe("low");
	});

	it("starts its offset into the cycle, both sheets together", () => {
		const { main, alt } = renderSheet();

		expect(main?.style.animationDelay).toBe("-3000ms");
		expect(alt?.style.animationDelay).toBe("-3000ms");
	});

	it("mirrors its sheets, not its shadow, when flipped", () => {
		const flipped = renderSheet(true);

		expect(flipped.cell?.className).toContain("-scale-x-100");
		expect(flipped.shadow?.className).not.toContain("-scale-x-100");
		expect(flipped.shadow?.className).toContain("rounded-[50%]");
		expect(renderSheet(false).cell?.className).not.toContain("-scale-x-100");
	});

	it("tells its owner when a sheet fails to load", () => {
		const onError = vi.fn();
		const { container } = render(
			<SheetSprite src="idle.webp" altSrc="eat.webp" offset={0} onError={onError} />,
		);
		const [, alt] = [...container.querySelectorAll("img")];
		if (alt === undefined) throw new Error("No second sheet.");

		fireEvent.error(alt);
		expect(onError).toHaveBeenCalledTimes(1);
	});
});
