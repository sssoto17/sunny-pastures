import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dropIn, LeafBurst } from "../index";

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

describe("dropIn (#1527)", () => {
	it("waits for a picture that is still loading, then drops it once", () => {
		const picture = document.createElement("img");
		vi.spyOn(picture, "complete", "get").mockReturnValue(false);
		const animate = vi.fn();
		picture.animate = animate;

		dropIn(picture);
		expect(animate).not.toHaveBeenCalled();
		fireEvent.load(picture);
		fireEvent.load(picture);
		expect(animate).toHaveBeenCalledOnce();
	});

	it("leaves an element alone where the browser can't animate it", () => {
		expect(() => {
			dropIn(document.createElement("div"));
		}).not.toThrow();
	});
});
