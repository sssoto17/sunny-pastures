import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { Sprite } from "../index";
import { stubDecode } from "../pictures/tests/decode";

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("Sprite", () => {
	it("draws the placeholder SVG when the art base URL is unset", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "");
		render(<Sprite id="chickenPen" alt="Chicken pen" />);
		expect(screen.getByRole("img", { name: "Chicken pen" }).getAttribute("src")).toBe(
			"/sprites/placeholder/chicken-pen.svg",
		);
	});

	it("loads with crossOrigin, so the map can read its pixels without a tainted canvas (#1207)", () => {
		render(<Sprite id="chickenPen" alt="Chicken pen" />);

		expect(screen.getByRole<HTMLImageElement>("img", { name: "Chicken pen" }).crossOrigin).toBe(
			"anonymous",
		);
	});

	it("switches to its placeholder SVG once when its art fails to load (#1036)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		render(<Sprite id="chickenPen" alt="Chicken pen" />);
		const sprite = screen.getByRole("img", { name: "Chicken pen" });
		expect(sprite.getAttribute("src")).toBe("https://art.example.test/sprites/chicken-pen.webp");

		fireEvent.error(sprite);
		expect(sprite.getAttribute("src")).toBe("/sprites/placeholder/chicken-pen.svg");

		// A failing placeholder stays put: no retry loop back to the art.
		fireEvent.error(sprite);
		expect(sprite.getAttribute("src")).toBe("/sprites/placeholder/chicken-pen.svg");
	});

	it("draws a sheet's first cell alone, and its placeholder SVG once the sheet fails (#1238)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		render(<Sprite id="cow" alt="Cow" className="size-8" />);
		const still = screen.getByRole("img", { name: "Cow" });
		expect(still.getAttribute("viewBox")).toBe("0 0 1 1");
		expect(still.getAttribute("class")).toBe("size-8");
		const sheet = still.querySelector("image");
		if (sheet === null) throw new Error("No sheet.");
		expect(sheet.getAttribute("href")).toBe(
			"https://art.example.test/sprites/animals/cow/cow-idle-side.webp",
		);
		expect(sheet.getAttribute("width")).toBe("6");

		fireEvent.error(sheet);
		expect(screen.getByRole("img", { name: "Cow" }).getAttribute("src")).toBe(
			"/sprites/placeholder/animals/cow/cow-idle-side.svg",
		);
	});

	it("hides a decorative sheet's cell from assistive tech", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const { container } = render(<Sprite id="chicken" alt="" />);
		expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
	});

	it("tries the art again for another sprite after one fails, as a crop grows into its next stage", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const { rerender } = render(<Sprite id="wheat1" alt="Wheat" />);
		fireEvent.error(screen.getByRole("img", { name: "Wheat" }));
		rerender(<Sprite id="wheat2" alt="Wheat" />);
		// jsdom can't decode, so the next stage is drawn once its decode gives up (#1295).
		await waitFor(() => {
			expect(screen.getByRole("img", { name: "Wheat" }).getAttribute("src")).toBe(
				"https://art.example.test/sprites/wheat-2.webp",
			);
		});
	});

	it("keeps the old picture drawn until the new one has decoded, so a growing crop never leaves a gap (#1295)", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const decode = stubDecode();
		onTestFinished(decode.restore);
		const { rerender } = render(<Sprite id="wheat1" alt="Wheat" />);
		rerender(<Sprite id="wheat2" alt="Wheat" />);
		const sprite = screen.getByRole("img", { name: "Wheat" });
		expect(sprite.getAttribute("src")).toBe("https://art.example.test/sprites/wheat-1.webp");

		await act(async () => {
			decode.settle("https://art.example.test/sprites/wheat-2.webp", true);
			await Promise.resolve();
		});
		expect(sprite.getAttribute("src")).toBe("https://art.example.test/sprites/wheat-2.webp");
	});

	it("sizes the drawing by what it shows, so a fallen-back sprite is laid out as a placeholder", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		render(
			<Sprite
				id="bakery"
				alt="Bakery"
				sizeFor={(isArt) => ({
					width: isArt ? undefined : 128,
					className: isArt ? "art" : "placeholder",
				})}
			/>,
		);
		const sprite = screen.getByRole("img", { name: "Bakery" });
		expect(sprite.getAttribute("class")).toBe("art");
		expect(sprite.hasAttribute("width")).toBe(false);

		fireEvent.error(sprite);
		expect(sprite.getAttribute("class")).toBe("placeholder");
		expect(sprite.getAttribute("width")).toBe("128");
	});
});
