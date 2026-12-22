import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FarmState, OwnedPen } from "@sunny-pastures/sim";

import { useFarmHarness } from "@/client/store/tests/clock";

import { renderLoadedFarm } from "../../Game/tests/loaded";
import { getLotBadge, getLotTile } from "../../map/tests/press";

const start = 1_000_000;

const harness = useFarmHarness(start);

/** One chicken laying, its egg 135 of 180 s away, and two hungry. */
const laying: OwnedPen = {
	trough: 0,
	animals: [
		{ status: "producing", readyAt: start + 135_000 },
		{ status: "idle" },
		{ status: "idle" },
	],
	products: 0,
};

afterEach(() => {
	vi.unstubAllEnvs();
});

function renderFarm(changes: Partial<FarmState>) {
	return renderLoadedFarm(harness, start, { pens: [laying], ...changes });
}

/** The pen's lot: the box the badge stands in. */
function readPenLot(): HTMLElement | null {
	return getLotTile(/^Chicken pen/).closest<HTMLElement>("span.relative");
}

describe("the pen's badge and hover card (#1263)", () => {
	it("shows the egg on its way, ringed by its progress", async () => {
		await renderFarm({});

		const badge = readPenLot()?.querySelector("[data-progress]");
		expect(badge?.getAttribute("data-progress")).toBe("0.25");
	});

	it("shows no badge while no egg is on its way", async () => {
		const hungry: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
		await renderFarm({ pens: [hungry] });

		expect(readPenLot()?.querySelector("[data-progress]")).toBeNull();
	});

	it("grows the hover card from the badge, with the egg's time left", async () => {
		const user = await renderFarm({});

		await user.hover(getLotBadge(/^Chicken pen/));
		const card = screen.getByRole("group", { name: "Chicken pen" });

		expect(within(card).getByText("Laying · next in 2 min 15 s")).toBeTruthy();
		// The badge gives way to the card's disc, which it grows from.
		expect(readPenLot()?.querySelector("[data-progress]")).toBeNull();
		expect(readPenLot()?.contains(card)).toBe(false);
	});

	it("lights the pen's drawn parts on hover, and puts them out on leave (#1291)", async () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const user = await renderFarm({});
		const sack = document.querySelector('img[data-decoration="props/empty_sack_1.webp@6,6.75"]');

		await user.hover(getLotTile(/^Chicken pen/));

		// Off the badge, so the parts light with no card (#1369).
		expect(screen.queryByRole("group", { name: "Chicken pen" })).toBeNull();
		expect(sack?.hasAttribute("data-lit")).toBe(true);
		await user.unhover(getLotTile(/^Chicken pen/));
		expect(sack?.hasAttribute("data-lit")).toBe(false);
	});

	it("shows the pen in small and no queue once the last egg is laid under the card", async () => {
		const user = await renderFarm({});
		await user.hover(getLotBadge(/^Chicken pen/));
		const card = screen.getByRole("group", { name: "Chicken pen" });

		act(() => {
			vi.advanceTimersByTime(136_000);
		});

		expect(within(card).getByText("Eggs ready to collect")).toBeTruthy();
		expect(within(card).queryByRole("list")).toBeNull();
	});

	it("closes the card as a drag starts carrying the feed", async () => {
		const user = await renderFarm({ barn: { chickenFeed: 2 } });
		await user.hover(getLotBadge(/^Chicken pen/));
		const card = screen.getByRole("group", { name: "Chicken pen" });

		document.elementFromPoint = () => null;
		const bubble = screen.getByRole("button", { name: /^Feed the chickens/ });
		fireEvent.pointerDown(bubble, { pointerId: 1, pointerType: "mouse", clientX: 0, clientY: 0 });
		fireEvent.pointerMove(window, { pointerId: 1, clientX: 20, clientY: 10, buttons: 1 });

		await waitFor(() => {
			expect(card.isConnected).toBe(false);
		});
		fireEvent.pointerUp(window, { pointerId: 1 });
	});
});
