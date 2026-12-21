import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SheetSprite } from "../index";

function renderSheet(isFlipped: boolean) {
	const { container } = render(
		<SheetSprite src="idle.webp" altSrc="eat.webp" size={40} offset={2300} isFlipped={isFlipped} />,
	);
	const root = container.firstElementChild as HTMLElement;
	const [shadow, main, alt] = [...root.children] as HTMLElement[];
	return { root, shadow, main, alt };
}

describe("SheetSprite", () => {
	it("draws a cell-sized box, hidden from assistive technology and taking no press", () => {
		const { root } = renderSheet(false);

		expect(root.style.width).toBe("40px");
		expect(root.style.height).toBe("40px");
		expect(root.getAttribute("aria-hidden")).toBe("true");
		expect(root.className).toContain("pointer-events-none");
	});

	it("steps each sheet's 6 cells, the main one resting and the other turning in a 6 s cycle", () => {
		const { main, alt } = renderSheet(false);

		expect(main?.style.backgroundImage).toBe('url("idle.webp")');
		expect(alt?.style.backgroundImage).toBe('url("eat.webp")');
		expect(main?.className).toContain("bg-[length:600%_100%]");
		expect(main?.className).toContain("sheet-frames_750ms_steps(6)_infinite,sheet-rest_6s");
		expect(alt?.className).toContain("sheet-frames_750ms_steps(6)_infinite,sheet-turn_6s");
		expect(alt?.className).toContain("invisible");
	});

	it("starts its offset into the cycle, both sheets together", () => {
		const { main, alt } = renderSheet(false);

		expect(main?.style.animationDelay).toBe("-2300ms");
		expect(alt?.style.animationDelay).toBe("-2300ms");
	});

	it("mirrors its sheets, not its shadow, when flipped", () => {
		const flipped = renderSheet(true);

		expect(flipped.main?.className).toContain("-scale-x-100");
		expect(flipped.alt?.className).toContain("-scale-x-100");
		expect(flipped.shadow?.className).not.toContain("-scale-x-100");
		expect(flipped.shadow?.className).toContain("rounded-[50%]");
		expect(renderSheet(false).main?.className).not.toContain("-scale-x-100");
	});
});
