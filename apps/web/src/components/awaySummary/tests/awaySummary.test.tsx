import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { AwaySummary } from "@sunny-pastures/sim";

import { createFarmStore } from "@/client/store";
import { createFakeApi } from "@/client/store/tests/fakeApi";
import { renderWithStore, setFarmFields } from "@/client/store/tests/held";

import { AwaySummaryBanner } from "../index";
import { formatTime } from "../lines";

const finishedAt = new Date(2027, 0, 1, 3, 12).getTime();
const summary: AwaySummary = {
	produced: { chickenFeed: 2 },
	timeline: [
		{ at: finishedAt - 60_000, kind: "ripen", plot: 0, crop: "wheat" },
		{ at: finishedAt, kind: "finishJob", facility: 0, good: "chickenFeed", amount: 2 },
	],
};

let store = createFarmStore({ api: createFakeApi().api });
beforeEach(() => {
	store = createFarmStore({ api: createFakeApi().api });
});

afterEach(() => {
	store.getState().stop();
});

function renderWith(away: AwaySummary | null) {
	setFarmFields(store, { awaySummary: away });
	renderWithStore(<AwaySummaryBanner />, store);
}

describe("AwaySummaryBanner", () => {
	it("shows nothing while there is no summary", () => {
		renderWith(null);
		expect(screen.queryByRole("region", { name: "While you were away" })).toBeNull();
	});

	it("shows the goods made and, behind its disclosure, the timeline with server times", async () => {
		renderWith(summary);
		const banner = screen.getByRole("region", { name: "While you were away" });
		expect(within(banner).getByText("Your farm made 2 chicken feed.")).toBeTruthy();
		// A banner on the page, not a dialog: the return shows no pop-up (#613; ADR-0010).
		expect(screen.queryByRole("dialog")).toBeNull();

		await userEvent.click(within(banner).getByText("What happened when"));
		const items = within(banner).getAllByRole("listitem");
		expect(items.map((item) => item.textContent)).toEqual([
			`${formatTime(finishedAt - 60_000)} The wheat on Plot 1 ripened.`,
			`${formatTime(finishedAt)} The feed mill finished 2 chicken feed.`,
		]);
	});

	it("leaves out the goods line when only the timeline has something", () => {
		renderWith({ produced: {}, timeline: summary.timeline.slice(0, 1) });
		expect(screen.queryByText(/Your farm made/)).toBeNull();
		expect(screen.getByRole("region", { name: "While you were away" })).toBeTruthy();
	});

	it("is dismissed from the keyboard, its disclosure first in the tab order (BASE-03)", async () => {
		renderWith(summary);
		const user = userEvent.setup();
		await user.tab();
		expect(document.activeElement?.textContent).toBe("What happened when");
		await user.tab();
		await user.keyboard("{Enter}");
		expect(store.getState().awaySummary).toBeNull();
		await act(() => Promise.resolve());
		expect(screen.queryByRole("region", { name: "While you were away" })).toBeNull();
	});
});
