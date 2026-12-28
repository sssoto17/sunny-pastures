import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ArtPicture, artPictureNames, preloadAllSprites } from "../index";
import { setUpServedArt } from "./servedArt";

const picture = <ArtPicture name="order-list.webp" fallback={<b>today</b>} />;

describe("ArtPicture (#1580)", () => {
	const { requested, serveFrom, settle } = setUpServedArt();

	it("shows the fallback and asks for no file while the art is unset", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "");
		const { container } = render(picture);
		preloadAllSprites()();

		expect(container.textContent).toBe("today");
		expect(requested()).toHaveLength(0);
	});

	it("shows the fallback until the file has decoded, then the art, which can't be dragged", async () => {
		const url = serveFrom("picture-decoded", "order-list.webp");
		const { container } = render(picture);
		expect(container.textContent).toBe("today");
		expect(container.querySelector("img")).toBeNull();

		await settle(url, true);
		expect(container.querySelector("img")).toMatchObject({ src: url, draggable: false });
		expect(container.textContent).toBe("");
	});

	it("keeps the fallback when the file is missing, and goes back to it if the <img> fails", async () => {
		const missing = serveFrom("picture-missing", "order-list.webp");
		const first = render(picture);
		await settle(missing, false);
		expect(first.container.textContent).toBe("today");

		const url = serveFrom("picture-late-failure", "order-list.webp");
		const { container } = render(picture);
		await settle(url, true);
		const art = container.querySelector("img");
		if (art === null) throw new Error("No art.");

		fireEvent.error(art);
		expect(container.textContent).toBe("today");
	});

	it("is asked for by the background preload, once, so a later one draws the art at once", async () => {
		const url = serveFrom("picture-preloaded", "order-list.webp");
		const cancel = preloadAllSprites();
		expect(requested()).toHaveLength(artPictureNames.length);
		expect(requested().every((image) => image.fetchPriority === "low")).toBe(true);

		await settle(url, true);
		const { container } = render(picture);
		expect(container.querySelector("img")?.src).toBe(url);
		cancel();
	});
});
