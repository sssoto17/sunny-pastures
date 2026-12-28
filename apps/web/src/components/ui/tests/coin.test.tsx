import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { setUpServedArt } from "@/client/sprites/tests/servedArt";

import { Coin } from "../coin";

describe("Coin's art", () => {
	const { requested, serveFrom, settle } = setUpServedArt();

	it("keeps the drawn coin and asks for no file while the art is unset (#1037)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "");
		const { container } = render(<Coin />);

		expect(container.querySelector("svg")).not.toBeNull();
		expect(requested()).toHaveLength(0);
	});

	it("draws the coin until the art has decoded, then the art in the same box (#1037)", async () => {
		const url = serveFrom("decoded", "coins.webp");
		const { container } = render(<Coin size="lg" />);
		const drawn = container.querySelector("svg");
		expect(drawn).not.toBeNull();
		expect(container.querySelector("img")).toBeNull();

		await settle(url, true);
		const art = container.querySelector("img");
		expect(art?.getAttribute("src")).toBe(url);
		expect(art?.className).toBe(drawn?.getAttribute("class"));
		expect(art?.getAttribute("data-size")).toBe("lg");
		expect(art?.getAttribute("aria-hidden")).toBe("true");
		expect(container.querySelector("svg")).toBeNull();
	});

	it("keeps the drawn coin when the file is missing, without asking for it again (#1037)", async () => {
		const url = serveFrom("missing", "coins.webp");
		const { container } = render(<Coin />);
		await settle(url, false);
		render(<Coin />);

		expect(container.querySelector("svg")).not.toBeNull();
		expect(document.querySelector("img")).toBeNull();
		expect(requested()).toHaveLength(1);
	});

	it("asks for the file once for every coin, and a later coin draws the art at once (#1037)", async () => {
		const url = serveFrom("shared", "coins.webp");
		render(
			<>
				<Coin />
				<Coin size="sm" />
			</>,
		);
		await settle(url, true);
		expect(screen.getAllByRole("presentation", { hidden: true })).toHaveLength(2);
		expect(requested()).toHaveLength(1);

		const { container } = render(<Coin />);
		expect(container.querySelector("img")?.getAttribute("src")).toBe(url);
	});

	it("can't be dragged, so a pan that starts on a price's coin still moves the map (#1037)", async () => {
		const url = serveFrom("undraggable", "coins.webp");
		const { container } = render(<Coin />);
		await settle(url, true);

		expect(container.querySelector("img")?.getAttribute("draggable")).toBe("false");
	});

	it("goes back to the drawn coin if the art's own <img> fails (#1037)", async () => {
		const url = serveFrom("late-failure", "coins.webp");
		const { container } = render(<Coin />);
		await settle(url, true);
		const art = container.querySelector("img");
		if (art === null) throw new Error("No art.");

		fireEvent.error(art);
		expect(container.querySelector("svg")).not.toBeNull();
		expect(container.querySelector("img")).toBeNull();
	});

	it("draws the coin on the server, even once the art is ready, so hydration matches (#1037)", async () => {
		const url = serveFrom("server", "coins.webp");
		render(<Coin />);
		await settle(url, true);

		expect(renderToString(<Coin />)).toMatch(/^<svg/);
	});
});
