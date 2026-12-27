import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useIsPhone } from "../phone";

afterEach(() => {
	vi.unstubAllGlobals();
});

/** A `matchMedia` whose one query starts at `isPhone` and can change, as a phone turning does. */
function stubMatchMedia(isPhone: boolean) {
	const listeners = new Set<() => void>();
	const query = {
		matches: isPhone,
		addEventListener: (_: string, listener: () => void) => listeners.add(listener),
		removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
	};
	vi.stubGlobal("matchMedia", () => query);
	return {
		listeners,
		change(isNowPhone: boolean) {
			query.matches = isNowPhone;
			for (const listener of listeners) listener();
		},
	};
}

describe("useIsPhone", () => {
	it("has the desktop layout where there is no matchMedia", () => {
		vi.stubGlobal("matchMedia", undefined);
		const { result } = renderHook(() => useIsPhone());
		expect(result.current).toBe(false);
	});

	it("follows the phone query as the screen changes, and stops listening once unmounted (#1230)", () => {
		const media = stubMatchMedia(true);
		const { result, unmount } = renderHook(() => useIsPhone());
		expect(result.current).toBe(true);

		act(() => {
			media.change(false);
		});
		expect(result.current).toBe(false);

		unmount();
		expect(media.listeners.size).toBe(0);
	});
});
