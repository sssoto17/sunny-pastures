import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useFarmHarness } from "@/client/store/tests/clock";
import { accept, failure, newEnvelope } from "@/client/store/tests/fakeApi";
import { getLotTile } from "@/components/map/tests/press";

import { renderLoadedFarm } from "./loaded";

const start = 1_000_000;
const harness = useFarmHarness(start);

const ripe = { status: "ready", crop: "wheat" } as const;
const farm = { xp: 9, coins: 40, plots: Array.from({ length: 6 }, () => ripe) };

/** One harvest from Level 2, with Level 1 the last one shown. */
async function harvestToLevel2() {
	const user = await renderLoadedFarm(harness, start, farm);
	await user.click(getLotTile("Harvest the wheat on plot 1"));
	return user;
}

/** The server's answer to the harvest. */
async function answer(isAccepted: boolean) {
	const [send] = harness.fake.sends;
	if (send === undefined) throw new Error("Nothing was sent.");
	const envelope = newEnvelope(start);
	const before = { ...envelope, state: { ...envelope.state, ...farm } };
	await act(() =>
		send.answer(isAccepted ? accept(before, send.request.action, start) : failure("refused")),
	);
}

const findMill = (name: string) => screen.queryByRole("button", { name, hidden: true });
const lockedMill = "Feed mill, for sale, opens at Level 2";
const openMill = "Buy Feed mill, 30 coins";
const readCoins = () =>
	screen.getByText("60 coins").parentElement?.querySelector("[aria-hidden]")?.textContent;
const readTags = () => document.querySelectorAll("[data-price-tag^=facility]").length;

beforeEach(() => {
	localStorage.setItem("sunny-pastures:save-note-shown", "1");
	localStorage.setItem("sunny-pastures:level-shown", "1");
});

afterEach(() => {
	localStorage.clear();
});

describe("a level-up in the game (#1486)", () => {
	it("keeps the new lots locked and the coins still until it is closed", async () => {
		const user = await harvestToLevel2();
		expect(findMill(lockedMill)).toBeTruthy();

		await answer(true);
		expect(screen.getByRole("dialog", { name: "You reached Level 2" })).toBeTruthy();
		expect(findMill(lockedMill)).toBeTruthy();
		expect(readTags()).toBe(0);
		expect(readCoins()).toBe("40");

		await user.click(screen.getByRole("button", { name: "Continue" }));
		expect(findMill(openMill)).toBeTruthy();
		expect(readTags()).toBe(1);
		act(() => {
			vi.advanceTimersByTime(2000);
		});
		expect(readCoins()).toBe("60");
	});

	it("shows none of it for a refused harvest", async () => {
		await harvestToLevel2();
		await answer(false);

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(findMill(lockedMill)).toBeTruthy();
		expect(screen.getByText("40 coins")).toBeTruthy();
	});
});
