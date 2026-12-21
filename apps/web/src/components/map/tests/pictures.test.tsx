import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { clientSim as sim } from "@/client/sim";
import { createHeldStore, renderWithStore } from "@/client/store/tests/held";

import type * as Board from "../board";
import type { ReadPixels } from "../board";
import { FarmMap } from "../index";
import { findFootprintBox, lots } from "../lots";

// #1207's wiring: with a picture read (a square made here, clear in its top half's left quarter),
// a lot's button holds a box over its visible pixels, under its tile. jsdom draws no picture, so
// the canvas read is replaced; a placeholder is drawn as a square as wide as its lot.

const readPixels = vi.hoisted(() =>
	vi.fn<ReadPixels>((src, toSize) => {
		const size = toSize({ width: 0, height: 0 });
		const isClear = (x: number, y: number) => x < size.width / 4 && y < size.height / 2;
		const data = Array.from({ length: size.width * size.height }, (_, i) =>
			isClear(i % size.width, Math.floor(i / size.width)) ? [0, 0, 0, 0] : [9, 9, 9, 255],
		).flat();
		return Promise.resolve(src.includes("barn") ? { size, pixels: { ...size, data } } : null);
	}),
);

vi.mock("../board", async (importOriginal) => ({
	...(await importOriginal<typeof Board>()),
	readPicturePixels: readPixels,
}));

const farm = sim.newFarm("farm-pictures");

/** At Level 4, every lot for sale can be bought, so each has its tag and opens its offer (#1288). */
function renderMap(onOpen = vi.fn()) {
	renderWithStore(<FarmMap level={4} onBuy={vi.fn()} onOpen={onOpen} />, createHeldStore(farm));
	return { onOpen };
}

async function findPicture(name: string): Promise<HTMLElement> {
	return await waitFor(() => {
		const box = screen
			.getByRole("button", { name })
			.querySelector<HTMLElement>("[data-lot-picture]");
		if (box === null) throw new Error(`The ${name} has no picture box yet.`);

		return box;
	});
}

describe("FarmMap picture hit areas", () => {
	it("gives the barn a box over its picture's visible pixels, under its tile", async () => {
		renderMap();
		const barn = lots.find((lot) => lot.kind === "barn");
		const { width, height } = findFootprintBox(barn ?? lots[0]);

		const box = await findPicture("Barn");

		// The placeholder's square, as wide as the footprint and centred on it (#950).
		expect(box.style).toMatchObject({
			left: "0px",
			top: `${String((height - width) / 2)}px`,
			width: `${String(width)}px`,
			height: `${String(width)}px`,
			pointerEvents: "auto",
		});
		// Its first row starts past the clear quarter: 64 px, in 4 px squares.
		expect(box.style.clipPath.replaceAll(" ", "")).toMatch(/^path\("M640h192v4h-192Z/i);
		expect(box.nextElementSibling?.getAttribute("data-lot-tile")).toBe("barn");
		expect(readPixels).toHaveBeenCalledWith(
			"/sprites/placeholder/barn-building.svg",
			expect.any(Function),
		);
	});

	it("opens the barn from a press on its picture", async () => {
		const { onOpen } = renderMap();

		await userEvent.click(await findPicture("Barn"));

		expect(onOpen).toHaveBeenCalledExactlyOnceWith(lots.find((lot) => lot.kind === "barn"));
	});

	it("keeps the tile alone where a picture can't be read", async () => {
		renderMap();
		await findPicture("Barn");

		const stall = screen.getByRole("button", { name: "Order stall" });
		expect(stall.querySelector("[data-lot-picture]")).toBeNull();
		expect(stall.querySelector<HTMLElement>("[data-lot-tile]")?.style.clipPath).toBe(
			"polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)",
		);
	});

	it("puts a lot for sale's price tag in its button, so it opens the lot too", async () => {
		renderMap();
		const bakery = screen.getByRole("button", { name: /^Bakery, for sale/ });

		const tag = bakery.querySelector<HTMLElement>("[data-price-tag]");
		if (tag === null) throw new Error("The bakery has no price tag.");
		await userEvent.click(tag);

		expect(screen.getByRole("dialog", { name: "Bakery" })).toBeTruthy();
	});
});
