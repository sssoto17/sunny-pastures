import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createSim, currentContent } from "@sunny-pastures/sim";

import { FarmMap } from "../index";

const sim = createSim(currentContent);
const farm = sim.newFarm("farm-board");

function renderBoard(): SVGSVGElement {
	render(<FarmMap farm={farm} level={1} onBuy={vi.fn()} />);
	const content = screen.getByRole("group", { name: "Farm map" }).firstElementChild;
	const board = content?.firstElementChild;
	if (!(board instanceof SVGSVGElement)) throw new Error("The map has no board under its lots.");

	return board;
}

describe("FarmBoard", () => {
	it("lies under the lots, hidden from assistive technology and taking no pointer events", () => {
		const board = renderBoard();

		expect(board.getAttribute("aria-hidden")).toBe("true");
		expect(board.style.pointerEvents).toBe("none");
	});

	it("moves its tufts only through animate-ambient, which reduced motion stills (ADR-0010)", () => {
		const board = renderBoard();

		const animated = board.querySelectorAll(".animate-ambient");
		expect(animated.length).toBeGreaterThan(0);
		for (const tuft of animated) expect(tuft.getAttribute("style")).toMatch(/animation-delay/);
		expect(board.querySelectorAll("[class*='animate-']")).toHaveLength(animated.length);
	});
});
