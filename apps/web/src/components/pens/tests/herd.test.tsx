import { screen } from "@testing-library/react";
import { Profiler } from "react";
import { describe, expect, it } from "vitest";

import type { FarmState, OwnedPen } from "@sunny-pastures/sim";

import { useFarmHarness } from "@/client/store/tests/clock";
import { newEnvelope } from "@/client/store/tests/fakeApi";
import { createHeldStore, renderWithStore, setFarmFields } from "@/client/store/tests/held";

import { renderLoadedFarm } from "../../Game/tests/loaded";
import { Herd } from "../herd";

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

describe("the herd and the clock (#1263)", () => {
	it("draws the herd again on no tick that leaves its pen as it was; a fed animal's time moves on", () => {
		const pen: OwnedPen = {
			trough: 0,
			animals: [{ status: "producing", readyAt: start + 90_000 }, { status: "idle" }],
			products: 0,
		};
		const store = createHeldStore({ ...newEnvelope(start).state, pens: [pen] });
		let renders = 0;
		const stage = {
			animals: [
				{ x: 0, y: 0 },
				{ x: 40, y: 0 },
			],
			animalSize: 32,
			trough: { x: 0, y: 0 },
		};
		renderWithStore(
			<Profiler id="herd" onRender={() => (renders += 1)}>
				<Herd index={0} stage={stage} />
			</Profiler>,
			store,
		);
		const drawn = renders;

		setFarmFields(store, { now: start + 30_000 });

		expect(screen.getByRole("button", { name: "Chicken 1: laying, 1 min left" })).toBeTruthy();
		// Only the fed animal's name changed: the Profiler hears its leaf, never the herd's own draw.
		expect(renders - drawn).toBe(1);
		setFarmFields(store, { now: start + 30_500 });
		expect(renders - drawn).toBe(1);
	});
});
