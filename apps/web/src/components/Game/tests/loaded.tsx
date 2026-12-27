import { act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { FarmState } from "@sunny-pastures/sim";

import type { FarmHarness } from "@/client/store/tests/clock";
import { newEnvelope } from "@/client/store/tests/fakeApi";
import { renderWithStore } from "@/client/store/tests/held";

import Game from "../index";

/**
 * Renders the game over `harness`, answers its load with a new farm at `start` ms, 100 XP and
 * `changes` over it, and returns the user to click with. A lot's popover tests share it.
 */
export async function renderLoadedFarm(
	harness: FarmHarness,
	start: number,
	changes: Partial<FarmState>,
) {
	const user = userEvent.setup();
	const envelope = newEnvelope(start);
	const changed = { ...envelope.state, xp: 1700, ...changes };
	// One entry per content item, as the sim requires: a test names only those it bought (#1346).
	const { pens, facilities } = envelope.state;
	const state = {
		...changed,
		pens: pens.map((unbought, i) => changed.pens[i] ?? unbought),
		facilities: facilities.map((unbought, i) => changed.facilities[i] ?? unbought),
	};
	renderWithStore(<Game />, harness.store);
	await act(() => harness.fake.loads[0]?.answer({ ok: true, farm: { ...envelope, state } }));
	return user;
}
