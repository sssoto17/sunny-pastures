import { act } from "@testing-library/react";
import { Profiler } from "react";
import { describe, expect, it, vi } from "vitest";

import { selectStorage } from "@/client/store";
import { useFarmHarness } from "@/client/store/tests/clock";
import { newEnvelope } from "@/client/store/tests/fakeApi";
import { renderWithStore } from "@/client/store/tests/held";

import Game from "../index";

const start = 1_000_000;

const harness = useFarmHarness(start);

/** Renders the game under a profiler, loads a new farm and returns the profiler's callback. */
async function renderProfiled() {
	const onRender = vi.fn();
	renderWithStore(
		<Profiler id="game" onRender={onRender}>
			<Game />
		</Profiler>,
		harness.store,
	);
	await act(() => harness.fake.loads[0]?.answer({ ok: true, farm: newEnvelope(start) }));
	act(() => {
		vi.advanceTimersByTime(100);
	});
	return onRender;
}

describe("the clock tick (#1002, decision 3)", () => {
	it("re-renders no lot, nor anything else, on a tick that changes no slice", async () => {
		const onRender = await renderProfiled();
		const storage = selectStorage(harness.store.getState());
		onRender.mockClear();

		act(() => {
			vi.advanceTimersByTime(1_000);
		});

		expect(harness.store.getState().now).toBe(start + 1_000);
		expect(selectStorage(harness.store.getState())).toBe(storage);
		expect(onRender).not.toHaveBeenCalled();
	});

	it("re-renders when a tick changes what a lot shows", async () => {
		const onRender = await renderProfiled();
		act(() => {
			harness.store.getState().act({ type: "plant", plot: 0, crop: "wheat" });
		});
		onRender.mockClear();

		// Long enough for the wheat to ripen, so the plot's look changes.
		act(() => {
			vi.advanceTimersByTime(10 * 60 * 1_000);
		});

		expect(onRender).toHaveBeenCalled();
	});
});
