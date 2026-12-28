import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FarmState, OwnedFacility, OwnedPen } from "@sunny-pastures/sim";

import { artUrl } from "@/client/art/tests/artUrl";
import { clientSim as sim } from "@/client/sim";
import { createHeldStore, holdFarm, renderWithStore } from "@/client/store/tests/held";
import { spritePartClass } from "@/components/ui";

import type * as Board from "../board";
import type { ReadPixels } from "../board";
import { decorations } from "../decorations";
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
		const isProp = decorations.some(
			({ path }) => path.startsWith("props/") && src === artUrl(path),
		);
		if (!isProp) return Promise.resolve(null);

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
const dairy: OwnedFacility = {
	tier: 1,
	jobs: [],
	lastRecipe: null,
	addOns: { loop: false, collector: false },
};
const farm = {
	...sim.newFarm("farm-parts"),
	pens: [null, cowPen],
	facilities: [null, null, dairy],
};

afterEach(() => {
	vi.unstubAllEnvs();
});

function renderMap(onOpen = vi.fn(), state: FarmState = farm) {
	renderWithStore(<FarmMap onBuy={vi.fn()} onOpen={onOpen} />, createHeldStore(state));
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

/** The drawn pictures of `owner`'s parts, in the scenery layer. */
function listDrawnParts(owner: string): HTMLImageElement[] {
	const keys = decorations
		.filter((each) => each.isPart && each.owner === owner)
		.map((each) => each.key);
	return [...document.querySelectorAll<HTMLImageElement>("img[data-decoration]")].filter((img) =>
		keys.includes(img.dataset["decoration"] ?? ""),
	);
}

/** Answers `element`'s `matches(":focus-visible")` with `answer`, and every other selector as jsdom. */
function answerFocusVisible(element: HTMLElement, isVisible: boolean) {
	const matchesAsJsdom = Element.prototype.matches.bind(element);
	vi.spyOn(element, "matches").mockImplementation((selector) =>
		selector === ":focus-visible" ? isVisible : matchesAsJsdom(selector),
	);
}

function isDrawnLit(img: HTMLImageElement): boolean {
	return img.hasAttribute("data-lit");
}

/** Every lit picture that is no part of the cow pen: there should be none. */
function listUnlitScenery(): HTMLImageElement[] {
	const parts = listDrawnParts("cowPen");
	return [...document.querySelectorAll<HTMLImageElement>("img[data-lit]")].filter(
		(img) => !parts.includes(img),
	);
}

describe("FarmMap lot parts", () => {
	it("draws a bought pen as its parts, with no placeholder, its button still named", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();

		const parts = await findParts("Cow pen");

		expect(parts).toHaveLength(7);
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

	it("gives a trough upgrade's sack or haystack a box that opens its pen, once it is bought, and the straw cart none (#1241)", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const readBoxes = (parts: readonly HTMLElement[]) =>
			parts
				.map((part) => part.dataset["lotPart"] ?? "")
				.filter((key) => /sack|haystack|cart/.test(key));
		renderMap();
		// The back haystack isn't drawn yet, so nothing there takes a press.
		expect(readBoxes(await findParts("Cow pen"))).toEqual([
			"props/haystack_1.webp@6.96875,-0.28125",
		]);
		cleanup();

		const large = (troughCapacity: number) => ({ ...cowPen, troughCapacity });
		const { onOpen } = renderMap(vi.fn(), { ...farm, pens: [large(10), large(6)] });
		const chickenParts = await findParts("Chicken pen");
		const cowParts = await findParts("Cow pen");

		expect(readBoxes(chickenParts)).toEqual([
			"props/filled_sack_1.webp@5.015625,5.3125",
			"props/filled_sack_1.webp@4.90625,5.53125",
			"props/filled_sack_1.webp@5.140625,5.5",
			"props/haystack_1.webp@6.9375,5.375",
			"props/empty_sack_1.webp@6,6.75",
		]);
		expect(readBoxes(cowParts)).toEqual([
			"props/haystack_1.webp@7.03125,-1.96875",
			"props/haystack_1.webp@6.96875,-0.28125",
		]);
		for (const [sprite, parts] of [
			["chickenPen", chickenParts],
			["cowPen", cowParts],
		] as const) {
			for (const part of parts) {
				onOpen.mockClear();
				await userEvent.click(part);
				expect(onOpen).toHaveBeenCalledExactlyOnceWith(lots.find((lot) => lot.sprite === sprite));
			}
		}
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
		expect(stall.getAttribute("src")).toBe(artUrl("order-stall.webp"));
		expect(stall.getAttribute("fetchpriority")).toBe("high");
		expect(stall.getAttribute("loading")).toBeNull();
	});

	it("lights every part of a hovered pen together, and puts them out when it leaves (#1291)", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();
		const [fence] = await findParts("Cow pen");
		if (fence === undefined) throw new Error("The cow pen has no part.");

		await userEvent.hover(fence);

		expect(listDrawnParts("cowPen").every(isDrawnLit)).toBe(true);
		expect(listDrawnParts("cowPen")).toHaveLength(7);
		expect(listUnlitScenery()).toEqual([]);
		await userEvent.unhover(fence);
		expect(listDrawnParts("cowPen").some(isDrawnLit)).toBe(false);
	});

	it("fades every part as its button fades, and never a decoration that takes no press", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();
		await findParts("Cow pen");
		const drawn = [...document.querySelectorAll<HTMLImageElement>("img[data-decoration]")];
		const isPartOf = (img: HTMLImageElement) =>
			decorations.some((each) => each.key === img.dataset["decoration"] && each.isPart);

		expect(drawn.filter(isPartOf).every((img) => img.className === spritePartClass)).toBe(true);
		expect(drawn.filter((img) => !isPartOf(img)).every((img) => img.className === "")).toBe(true);
	});

	it.each([
		["Cow pen", "cowPen"],
		["Dairy", "dairy"],
	])(
		"lights the %s's parts while it has keyboard focus, as on hover (#1291, #1497)",
		async (name, owner) => {
			vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
			renderMap();
			await findParts(name);
			const lot = screen.getByRole("button", { name: name });
			answerFocusVisible(lot, true);

			act(() => {
				lot.focus();
			});

			expect(listDrawnParts(owner).every(isDrawnLit)).toBe(true);
			act(() => {
				lot.blur();
			});
			expect(listDrawnParts(owner).some(isDrawnLit)).toBe(false);
		},
	);

	it("lights nothing for a tap's focus, which isn't keyboard focus", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();
		await findParts("Cow pen");
		const pen = screen.getByRole("button", { name: "Cow pen" });
		answerFocusVisible(pen, false);

		act(() => {
			pen.focus();
		});

		expect(listDrawnParts("cowPen").some(isDrawnLit)).toBe(false);
	});

	it("draws a bought dairy as its parts, with no picture of its own, its button still named (#1497)", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();

		const parts = await findParts("Dairy");

		expect(parts.map((part) => part.dataset["lotPart"]).sort()).toEqual([
			"props/grain_bin_1.webp@10.28125,4.171875",
			"props/hay_storehouse_2.webp@9.75,4.625",
			"props/milk.webp@9.6875,3.71875",
		]);
		expect(screen.getByRole("button", { name: "Dairy" }).querySelector("img")).toBeNull();
	});

	it("opens the dairy from a press on any of its parts (#1497)", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const { onOpen } = renderMap();

		for (const part of await findParts("Dairy")) {
			onOpen.mockClear();
			await userEvent.click(part);
			expect(onOpen).toHaveBeenCalledExactlyOnceWith(lots.find((lot) => lot.sprite === "dairy"));
		}
	});

	it("lights every part of a hovered dairy together, and nothing else (#1497)", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderMap();
		const [part] = await findParts("Dairy");
		if (part === undefined) throw new Error("The dairy has no part.");

		await userEvent.hover(part);

		expect(listDrawnParts("dairy")).toHaveLength(3);
		expect(listDrawnParts("dairy").every(isDrawnLit)).toBe(true);
		expect(document.querySelectorAll("img[data-lit]")).toHaveLength(3);
	});

	it("stands the dairy's token above its storehouse, not on its footprint's corner (#1133, #1497)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		// jsdom lays nothing out: every picture is 280 px tall at its natural size, 140 at 1/2.
		const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(280);
		renderMap();
		height.mockRestore();

		const place = screen
			.getByRole("button", { name: "Dairy" })
			.closest("div")
			?.querySelector<HTMLElement>("[data-goods-place]");
		// The storehouse stands 124.875 px below the lot's top, and the token 4 px over its roof.
		expect(place?.style.top).toBe("-19.125px");
	});

	it("pops the dairy's parts in as it is bought, and not as the farm loads (#1288, #1497)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const animate = vi.fn<Element["animate"]>();
		Element.prototype.animate = animate;
		const store = createHeldStore({ ...farm, facilities: [null, null, null] });
		renderWithStore(<FarmMap onBuy={vi.fn()} onOpen={vi.fn()} />, store);
		expect(animate).not.toHaveBeenCalled();

		holdFarm(store, farm);

		// The lot's own box pops too: it names no decoration.
		expect(animate.mock.contexts).toEqual(expect.arrayContaining(listDrawnParts("dairy")));
		expect(animate).toHaveBeenCalledTimes(4);
		Reflect.deleteProperty(Element.prototype, "animate");
	});

	it("keeps a pen's placeholder, and draws no parts, while the art is unset", () => {
		renderMap();
		const pen = screen.getByRole("button", { name: "Cow pen" });

		expect(pen.querySelector("img")?.getAttribute("src")).toBe("/sprites/placeholder/cow-pen.svg");
		expect(pen.querySelector("[data-lot-part]")).toBeNull();
	});
});
