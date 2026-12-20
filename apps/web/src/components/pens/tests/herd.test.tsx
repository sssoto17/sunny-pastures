import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { FarmState, OwnedPen } from "@sunny-pastures/sim";

import { useFarmHarness } from "@/client/store/tests/clock";

import { renderLoadedFarm } from "../../Game/tests/loaded";

const start = 1_000_000;

const harness = useFarmHarness(start);

const hungryPen: OwnedPen = {
	trough: 0,
	animals: [{ status: "idle" }, { status: "idle" }, { status: "idle" }],
	products: 0,
};

function renderFarm(changes: Partial<FarmState>) {
	return renderLoadedFarm(harness, start, { pens: [hungryPen], ...changes });
}

describe("the pen's animals on the map (#1263)", () => {
	it("shows each animal hungry, with a feed bubble counting the barn's feed", async () => {
		await renderFarm({ barn: { chickenFeed: 4 } });

		const chickens = screen.getAllByRole("button", { name: /^Chicken \d: hungry\. Tap to feed/ });
		expect(chickens).toHaveLength(3);
		expect(chickens.every((each) => each.dataset["hungry"] === "true")).toBe(true);
		const bubble = document.querySelector("[data-feed-bubble]");
		expect(bubble?.textContent).toBe("4");
		expect(bubble?.querySelector("[class*=feed-ring]")).not.toBeNull();
	});

	it("shows the feed mill in the thoughts and the bubble when the barn holds no feed", async () => {
		await renderFarm({});

		const chicken = screen.getByRole("button", {
			name: /^Chicken 1: hungry, no chicken feed left/,
		});
		expect(chicken.querySelectorAll("img")).toHaveLength(3);
		// The bubble's feed fades, with the feed mill on its corner.
		expect(document.querySelectorAll("[data-feed-bubble] img")).toHaveLength(2);
	});

	it("shows no bubble and no thought once every animal is fed", async () => {
		const pen: OwnedPen = {
			trough: 0,
			animals: [{ status: "producing", readyAt: start + 90_000 }],
			products: 0,
		};
		await renderFarm({ pens: [pen], barn: { chickenFeed: 4 } });

		expect(screen.getByRole("button", { name: "Chicken 1: laying, 1 min 30 s left" })).toBeTruthy();
		expect(document.querySelector("[data-feed-bubble]")).toBeNull();
	});

	it("stands the cows in the cow pen, thinking of their own feed", async () => {
		const cows: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
		await renderFarm({ pens: [null, cows], barn: { cowFeed: 2 } });

		const cow = screen.getByRole("button", { name: /^Cow 1: hungry\. Tap to feed/ });
		expect(cow.querySelector("img")?.getAttribute("src")).toBe("/sprites/placeholder/cow.svg");
	});
});
