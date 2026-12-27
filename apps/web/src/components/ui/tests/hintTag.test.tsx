import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HintTag } from "@/components/ui";

describe("HintTag", () => {
	it.each(["under", "over", "tile"] as const)(
		"draws its arrow's foot inside the card, so no seam shows between them (%s)",
		(side) => {
			const { container } = render(<HintTag side={side}>Tap it</HintTag>);
			const arrow = container.querySelector("svg");
			const lowest = Math.max(
				...[...(arrow?.querySelector("path")?.getAttribute("d") ?? "").matchAll(/V(\d+)/g)].map(
					([, y]) => Number(y),
				),
			);

			expect(lowest).toBeGreaterThan(Number(arrow?.getAttribute("height")));
			expect(arrow?.getAttribute("class")).toContain("overflow-visible");
		},
	);
});
