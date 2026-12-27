import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LayoutProvider, useHudInset, usePublishHudInset, type HudInset } from "../index";
import { PublishHudInset } from "./publish";

let renders = 0;

/** Shows the inset the layout context holds, and counts its renders. */
function ShowInset() {
	const inset = useHudInset();
	renders += 1;
	return (
		<p>{inset === null ? "none" : [inset.top, inset.right, inset.bottom, inset.left].join(" ")}</p>
	);
}

function showLayout(inset: HudInset | null) {
	return (
		<LayoutProvider>
			<PublishHudInset inset={inset} />
			<ShowInset />
		</LayoutProvider>
	);
}

describe("the layout context", () => {
	it("holds no HUD inset until the HUD publishes one", () => {
		render(showLayout(null));

		expect(screen.getByText("none")).toBeDefined();
	});

	it("gives every reader the inset the HUD last published", () => {
		const { rerender } = render(showLayout({ top: 84, right: 0, bottom: 88, left: 0 }));
		expect(screen.getByText("84 0 88 0")).toBeDefined();

		rerender(showLayout({ top: 76, right: 76, bottom: 0, left: 0 }));
		expect(screen.getByText("76 76 0 0")).toBeDefined();
	});

	it("re-renders no reader when the HUD publishes the same box again", () => {
		const { rerender } = render(showLayout({ top: 80, right: 76, bottom: 0, left: 0 }));
		const before = renders;

		rerender(showLayout({ top: 80, right: 76, bottom: 0, left: 0 }));

		expect(screen.getByText("80 76 0 0")).toBeDefined();
		// One render from the rerender itself, none from the publish.
		expect(renders).toBe(before + 1);
	});

	it("holds no inset and gives nothing to publish to without a provider, as a feature tested alone", () => {
		let publish: ReturnType<typeof usePublishHudInset> | undefined;
		function ReadPublish() {
			publish = usePublishHudInset();
			return null;
		}

		render(
			<>
				<ReadPublish />
				<ShowInset />
			</>,
		);

		expect(publish).toBeNull();
		expect(screen.getByText("none")).toBeDefined();
	});
});
