import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useFarmHarness } from "@/client/store/tests/clock";
import { getLotTile } from "@/components/map/tests/press";

import { renderLoadedFarm } from "./loaded";

const start = 1_000_000;
const harness = useFarmHarness(start);
const noteMark = "sunny-pastures:save-note-shown";

const readTag = () => document.querySelector("[data-hint-tag]")?.textContent ?? null;
const readStatus = () => document.querySelector("[data-hint-status]")?.textContent;
const load = (changes = {}) => renderLoadedFarm(harness, start, { xp: 0, ...changes });

beforeEach(() => {
	localStorage.setItem(noteMark, "1");
});

afterEach(() => {
	localStorage.clear();
});

describe("the onboarding hints in the game (#1439)", () => {
	it("waits for the save note a first visit opens, then shows and says the step", async () => {
		localStorage.removeItem(noteMark);
		const user = await load();
		expect(readTag()).toBeNull();
		expect(readStatus()).toBe("");

		await user.click(screen.getByRole("button", { name: "Close Where your farm is saved" }));
		expect(readTag()).toBe("Tap a plot to plant wheat");
		expect(readStatus()).toBe("Plant some wheat. Tap an empty plot.");
	});

	it("moves to the open crop bubbles, and on to the other plots once one is planted", async () => {
		const user = await load();
		await user.click(getLotTile("Plot 1: empty"));
		expect(readTag()).toBe("Tap the wheat to plant it, or drag it across the field");

		await user.click(screen.getByRole("button", { name: /^Plant wheat/ }));
		expect(readTag()).toBe("Plant the other plots too");
		expect(readStatus()).toBe("Plant the other plots. Orders ask for several wheat.");
	});

	it("goes back to the plots when the crop bubbles close unplanted", async () => {
		const user = await load();
		await user.click(getLotTile("Plot 1: empty"));
		await user.keyboard("{Escape}");
		expect(readTag()).toBe("Tap a plot to plant wheat");
	});

	it("hides behind the order board, and says nothing again when it closes", async () => {
		const user = await load();
		await user.click(screen.getByRole("button", { name: /^Orders/ }));
		expect(readTag()).toBeNull();
		expect(readStatus()).toBe("Plant some wheat. Tap an empty plot.");

		await user.keyboard("{Escape}");
		expect(readTag()).toBe("Tap a plot to plant wheat");
	});

	it("hides while a growing plot's time left is open", async () => {
		const plot = { status: "growing", crop: "wheat", readyAt: start + 60_000 } as const;
		const user = await load({ plots: Array.from({ length: 6 }, () => plot) });
		expect(readTag()).toMatch(/^Ready in 1 min/);

		await user.click(getLotTile("Plot 1: wheat, growing"));
		expect(readTag()).toBeNull();
	});

	it("hides during a swipe across ripe plots, and comes back as it ends", async () => {
		const plot = { status: "ready", crop: "wheat" } as const;
		await load({ plots: Array.from({ length: 6 }, () => plot) });
		const ripe = screen.getByRole("button", { name: "Harvest the wheat on plot 1" });
		document.elementFromPoint = () => null;
		const pointer = { pointerId: 1, button: 0, buttons: 1 };
		fireEvent.pointerDown(ripe, { ...pointer, clientX: 0, clientY: 0 });
		expect(readTag()).toBe("Ripe! Tap it, or swipe across the field");

		fireEvent.pointerMove(window, { ...pointer, clientX: 20, clientY: 0 });
		expect(readTag()).toBeNull();
		fireEvent.pointerUp(window, { ...pointer, buttons: 0, clientX: 20, clientY: 0 });
		expect(readTag()).not.toBeNull();
	});

	it("points at the Orders tile while an order can go, and hides behind the board", async () => {
		const user = await load({ silo: { wheat: 40 } });
		expect(readTag()).toBe("You can deliver an order");
		expect(readStatus()).toBe("Deliver an order. Open Orders and pick a ready one.");

		await user.click(screen.getByRole("button", { name: "Orders 3 to deliver" }));
		expect(readTag()).toBeNull();
	});

	it("shows one tag while an order can go and the crop bubbles are open", async () => {
		const user = await load({ silo: { wheat: 40 } });
		await user.click(getLotTile("Plot 1: empty"));
		expect(document.querySelectorAll("[data-hint-tag]")).toHaveLength(1);
		expect(readTag()).toBe("Tap the wheat to plant it, or drag it across the field");
	});

	it("never shows once a building is bought", async () => {
		const mill = {
			tier: 1,
			jobs: [],
			lastRecipe: null,
			addOns: { loop: false, collector: false },
		} as const;
		await load({ facilities: [mill] });
		expect(readTag()).toBeNull();
		expect(readStatus()).toBe("");
	});
});
