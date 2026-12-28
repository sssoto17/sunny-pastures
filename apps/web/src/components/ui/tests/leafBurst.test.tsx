import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LeafBurst } from "../index";

const wait = (ms: number) => {
	act(() => {
		vi.advanceTimersByTime(ms);
	});
};

describe("LeafBurst (#1527)", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("bursts as the piece lands, hidden from assistive tech, and ends once", () => {
		const onDone = vi.fn();
		render(
			<LeafBurst at={{ x: 40, y: 60 }} onDone={onDone}>
				+1 cow
			</LeafBurst>,
		);
		const read = () => document.querySelector("[data-burst]");

		wait(319);
		expect(read()).toBeNull();
		wait(1);
		expect(read()?.textContent).toBe("+1 cow");
		expect(read()?.getAttribute("aria-hidden")).toBe("true");
		expect(onDone).not.toHaveBeenCalled();
		wait(2200);
		expect(onDone).toHaveBeenCalledOnce();
	});
});
