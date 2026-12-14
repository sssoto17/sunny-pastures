import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LayoutProvider, useHudInset, usePublishHudInset, type HudInset } from "../index";
import { PublishHudInset } from "./publish";

let renders = 0;

/** Shows the inset the layout context holds, and counts its renders. */
function ShowInset() {
	const inset = useHudInset();
	renders += 1;
	return <p>{inset === null ? "none" : `${String(inset.top)} ${String(inset.left)}`}</p>;
}

/** Publishes `inset` on a press, as the HUD does from its measured box. */
function PublishOnPress({ inset }: { readonly inset: HudInset }) {
	const publish = usePublishHudInset();
	return (
		<button
			type="button"
			onClick={() => {
				publish?.(inset);
			}}
		>
			Publish
		</button>
	);
}

describe("the layout context", () => {
	it("holds no HUD inset until the HUD publishes one", () => {
		render(
			<LayoutProvider>
				<ShowInset />
			</LayoutProvider>,
		);

		expect(screen.getByText("none")).toBeDefined();
	});

	it("gives every reader the inset the HUD last published", () => {
		const { rerender } = render(
			<LayoutProvider>
				<PublishHudInset inset={{ top: 120, left: 0 }} />
				<ShowInset />
			</LayoutProvider>,
		);
		expect(screen.getByText("120 0")).toBeDefined();

		rerender(
			<LayoutProvider>
				<PublishHudInset inset={{ top: 0, left: 340 }} />
				<ShowInset />
			</LayoutProvider>,
		);
		expect(screen.getByText("0 340")).toBeDefined();
	});

	it("re-renders no reader when the HUD publishes the same inset again", () => {
		render(
			<LayoutProvider>
				<PublishOnPress inset={{ top: 80, left: 0 }} />
				<ShowInset />
			</LayoutProvider>,
		);
		act(() => {
			screen.getByRole("button", { name: "Publish" }).click();
		});
		const before = renders;

		act(() => {
			screen.getByRole("button", { name: "Publish" }).click();
		});

		expect(screen.getByText("80 0")).toBeDefined();
		expect(renders).toBe(before);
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
