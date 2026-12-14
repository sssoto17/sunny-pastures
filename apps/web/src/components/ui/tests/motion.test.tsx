import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { GoodsToken, RisingWords } from "../index";

// The map's goods and coins (#1054): the atoms that move. jsdom runs no CSS animation, so these
// read the classes and custom properties the keyframes use.

describe("GoodsToken", () => {
	it("is a button named in words, fanning at most three pictures with ×n beside them", async () => {
		const onPress = vi.fn();
		render(
			<GoodsToken
				label="Collect 4 bread from the bakery"
				pictures={["a", "b", "c", "d"].map((id) => (
					<i key={id}>{id}</i>
				))}
				count={4}
				onPress={onPress}
			/>,
		);

		const token = screen.getByRole("button", { name: "Collect 4 bread from the bakery" });
		expect(token.querySelectorAll("[data-piece]")).toHaveLength(3);
		expect(token.textContent).toContain("×4");
		await userEvent.setup().click(token);
		expect(onPress).toHaveBeenCalledOnce();
	});

	it("shows no ×n for one piece", () => {
		render(<GoodsToken label="Collect 1 egg" pictures={[<i key="e">e</i>]} count={1} />);

		expect(screen.getByRole("button").textContent).not.toContain("×");
	});

	it("waves its pictures one after another, 90 ms apart, for every player", () => {
		render(
			<GoodsToken label="Collect 2 eggs" pictures={[<i key="a" />, <i key="b" />]} count={2} />,
		);

		const pieces = [...screen.getByRole("button").querySelectorAll<HTMLElement>("[data-piece]")];
		expect(pieces.every((piece) => piece.className.includes("goods-wave"))).toBe(true);
		expect(pieces.map((piece) => piece.style.animationDelay)).toEqual(["0ms", "90ms"]);
	});

	it("keeps a 44 px tap area and grows back as the map zooms out", () => {
		render(<GoodsToken label="Collect 1 egg" pictures={[]} count={1} />);

		const token = screen.getByRole("button");
		expect(token.className).toContain("min-h-11");
		expect(token.className).toContain("min-w-11");
		expect(token.parentElement?.style.scale).toBe("max(1, calc(1 / var(--map-zoom, 1)))");
	});

	it("pops and shakes its pill, keeping one button, so focus stays on it", () => {
		const { rerender } = render(
			<GoodsToken label="Collect 1 egg" pictures={[]} count={1} motion="pop" />,
		);
		const token = screen.getByRole("button");
		expect(token.querySelector("[data-pill]")?.className).toContain("token-pop");

		rerender(
			<GoodsToken label="Collect 1 egg" pictures={[]} count={1} motion="shake" motionKey={2} />,
		);
		expect(screen.getByRole("button")).toBe(token);
		expect(token.querySelector("[data-pill]")?.className).toContain("token-shake");
	});
});

describe("RisingWords", () => {
	it("is decoration, in the danger red when it says no", () => {
		render(<RisingWords tone="danger">Barn full!</RisingWords>);

		const words = screen.getByText("Barn full!");
		expect(words.getAttribute("aria-hidden")).toBe("true");
		expect(words.className).toContain("text-danger");
		expect(words.className).toContain("words-rise-slow");
		// On a linen plate, since the danger red is under AA on the grass.
		expect(words.className).toContain("bg-card");
	});
});
