import { fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { dropIn } from "../index";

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
