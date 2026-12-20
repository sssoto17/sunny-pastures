import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { OwnedPen } from "@sunny-pastures/sim";

import { clientSim as sim } from "@/client/sim";
import { createHeldStore, renderWithStore } from "@/client/store/tests/held";

import type * as Board from "../board";
import type { ReadPixels } from "../board";
import { buildAlphaMask, hitCell, mirrorMask, traceMask } from "../hits";
import { FarmMap } from "../index";
import { lots } from "../lots";

// #952's wiring: a bought pen, with the art set, draws its parts as decorations and takes the
// pointer on their visible pixels, through a box per part in its button. jsdom draws no picture, so
// the canvas read is replaced: every prop reads as 40 px square at its natural size, as in the v3
// export (#1274), opaque in its left half only, so a flipped part's shape differs from an
// unflipped one's.

const { readOpaqueProps } = vi.hoisted(() => ({
	readOpaqueProps: vi.fn<ReadPixels>((src, toSize) => {
		if (!src.includes("/props/")) return Promise.resolve(null);

		const size = toSize({ width: 40, height: 40 });
		const data = Array.from({ length: size.width * size.height * 4 }, (_unused, i) =>
			(i / 4) % size.width < size.width / 2 ? 255 : 0,
		);
		return Promise.resolve({ size, pixels: { ...size, data } });
	}),
}));

vi.mock("../board", async (importOriginal) => {
	const original = await importOriginal<typeof Board>();
	return { ...original, readPicturePixels: readOpaqueProps };
});

const cowPen: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
const farm = { ...sim.newFarm("farm-parts"), pens: [null, cowPen] };

afterEach(() => {
	vi.unstubAllEnvs();
});

function renderMap(onOpen = vi.fn()) {
	renderWithStore(<FarmMap level={1} onBuy={vi.fn()} onOpen={onOpen} />, createHeldStore(farm));
	return { onOpen };
}

async function findParts(name: string): Promise<HTMLElement[]> {
	return await waitFor(() => {
		const parts = [
			...screen.getByRole("button", { name }).querySelectorAll<HTMLElement>("[data-lot-part]"),
		];
		if (parts.length === 0) throw new Error(`The ${name} has no part boxes yet.`);

		return parts;
	});
}

describe("FarmMap lot parts", () => {
	it("draws a bought pen as its parts, with no placeholder, its button still named", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();

		const parts = await findParts("Cow pen");

		expect(parts).toHaveLength(6);
		expect(screen.getByRole("button", { name: "Cow pen" }).querySelector("img")).toBeNull();
	});

	it("puts a part's box where the part stands, in its lot's button", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();
		await findParts("Cow pen");

		const fence = document.querySelector<HTMLElement>(
			'[data-lot-part="props/wooden_fence_1.webp@6.5,-0.5"]',
		);

		// 40 px at 1/2 is 20 px, as before the v3 export (#1274); the fence stands at (512, 259), the
		// pen's box starts at (512, 185).
		expect(fence?.style).toMatchObject({
			left: "-10px",
			top: "54px",
			width: "20px",
			height: "20px",
			pointerEvents: "auto",
		});
		expect(fence?.style.clipPath).toMatch(/^path\(/);
	});

	it("mirrors a flipped part's shape, as the part is drawn (#952)", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();
		await findParts("Cow pen");
		// jsdom writes a path back spaced out, so both sides are compared without spaces.
		const squash = (path: string | undefined) => path?.replaceAll(/\s/g, "").toLowerCase();
		const clipOf = (key: string) =>
			squash(
				document.querySelector<HTMLElement>(`[data-lot-part="props/wooden_fence_1.webp@${key}"]`)
					?.style.clipPath,
			);
		// The fence at 20 px, opaque in its left 10 px, in the board's squares of 4 px.
		const data = Array.from({ length: 20 * 20 * 4 }, (_unused, i) => ((i / 4) % 20 < 10 ? 255 : 0));
		const mask = buildAlphaMask({ width: 20, height: 20, data }, hitCell);

		expect(clipOf("6.5,-0.5")).toBe(squash(`path("${traceMask(mask)}")`));
		expect(clipOf("7.75,-2.25")).toBe(squash(`path("${traceMask(mirrorMask(mask))}")`));
		expect(clipOf("7.75,-2.25")).not.toBe(clipOf("6.5,-0.5"));
	});

	it("opens the pen from a press on one of its parts", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const { onOpen } = renderMap();
		const [part] = await findParts("Cow pen");
		if (part === undefined) throw new Error("The cow pen has no part.");

		await userEvent.click(part);

		expect(onOpen).toHaveBeenCalledExactlyOnceWith(lots.find((lot) => lot.sprite === "cowPen"));
	});

	it("gives the order stall its basket's box beside its own picture", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();

		const parts = await findParts("Order stall");

		expect(parts.map((part) => part.dataset["lotPart"])).toEqual([
			"props/carrot_basket_1.webp@1.8125,5.9375",
		]);
		expect(screen.getByRole("button", { name: "Order stall" }).querySelector("img")).not.toBeNull();
	});

	it("reads each part's mask from the file its decoration draws, in its CORS mode (#1256)", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();

		const parts = await findParts("Cow pen");

		for (const part of parts) {
			const drawn = document.querySelector(
				`img[data-decoration="${part.dataset["lotPart"] ?? ""}"]`,
			);
			const src = drawn?.getAttribute("src") ?? "";
			expect(readOpaqueProps).toHaveBeenCalledWith(src, expect.any(Function));
			// The mask's read loads with `crossOrigin = "anonymous"`: one mode is one request.
			expect(drawn?.getAttribute("crossorigin")).toBe("anonymous");
		}
	});

	it("asks for a lot's own picture first, at high priority and not lazily (#1256)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();

		const stall = screen.getByRole("img", { name: "Order stall" });
		expect(stall.getAttribute("src")).toBe("https://art.example.test/sprites/order-stall.webp");
		expect(stall.getAttribute("fetchpriority")).toBe("high");
		expect(stall.getAttribute("loading")).toBeNull();
	});

	it("keeps a pen's placeholder, and draws no parts, while the art is unset", () => {
		renderMap();
		const pen = screen.getByRole("button", { name: "Cow pen" });

		expect(pen.querySelector("img")?.getAttribute("src")).toBe("/sprites/placeholder/cow-pen.svg");
		expect(pen.querySelector("[data-lot-part]")).toBeNull();
	});
});
