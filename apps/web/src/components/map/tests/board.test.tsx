import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createSim, currentContent } from "@sunny-pastures/sim";

import { FarmMap } from "../index";
import { lotPosition, lots, tileSize } from "../lots";
import { findWorld } from "../world";

// The ground under the lots (#950): it took the drawn board's place, so its tests took this file's.

const sim = createSim(currentContent);
const farm = sim.newFarm("farm-board");

function renderGround(): HTMLElement {
	render(<FarmMap farm={farm} level={1} onBuy={vi.fn()} />);
	const content = screen.getByRole("group", { name: "Farm map" }).firstElementChild;
	const ground = content?.firstElementChild;
	if (!(ground instanceof HTMLElement)) throw new Error("The map has no ground under its lots.");

	return ground;
}

describe("the map's ground", () => {
	it("lies under the lots, hidden from assistive technology and taking no pointer events", () => {
		const ground = renderGround();

		expect(ground.getAttribute("aria-hidden")).toBe("true");
		expect(ground.style.pointerEvents).toBe("none");
	});

	it("repeats the grass tile placeholder in two layers at the tile's size over the world", () => {
		const ground = renderGround();
		const world = findWorld(lots.map((lot) => ({ ...lot, footprint: 1 as const })));

		const grass = 'url("/sprites/placeholder/grass-tile.svg")';
		expect(ground.style.backgroundImage).toBe(`${grass}, ${grass}`);
		expect(ground.style.backgroundSize).toBe("128px 74px, 128px 74px");
		expect([ground.style.left, ground.style.width]).toEqual([
			`${String(world.x)}px`,
			`${String(world.width)}px`,
		]);
	});

	it("puts a ground diamond exactly under every lot's tile diamond", () => {
		const ground = renderGround();
		const layers = ground.style.backgroundPosition
			.split(", ")
			.map((layer) => layer.split(" ").map((px) => Number.parseFloat(px)));
		expect(layers).toHaveLength(2);

		for (const lot of lots) {
			// The lot's tile box, in the ground's own px: on one layer's cell, and not the other's.
			const x = lotPosition(lot).x - Number.parseFloat(ground.style.left);
			const y = lotPosition(lot).y - Number.parseFloat(ground.style.top);
			const onLayer = layers.filter(
				([dx = Number.NaN, dy = Number.NaN]) =>
					(x - dx) % tileSize.width === 0 && (y - dy) % tileSize.height === 0,
			);
			expect(onLayer, lot.label).toHaveLength(1);
		}
	});
});
