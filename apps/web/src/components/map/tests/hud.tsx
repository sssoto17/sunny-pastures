import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";

import type { FarmState } from "@sunny-pastures/sim";

import { FarmProvider } from "@/client/store/context";
import { createHeldStore } from "@/client/store/tests/held";
import { LayoutProvider, type HudInset } from "@/components/layout";
import { PublishHudInset } from "@/components/layout/tests/publish";

import { FarmMap } from "../index";

/**
 * Renders the map on `farm` under the layout context `Game` provides, with the HUD's inset at none;
 * `publish` publishes a new one, as the HUD does when its box changes (#1017).
 */
export function renderMapWithHud(farm: FarmState) {
	const store = createHeldStore(farm);
	const wrapper = ({ children }: { readonly children: ReactNode }) => (
		<FarmProvider value={store}>
			<LayoutProvider>{children}</LayoutProvider>
		</FarmProvider>
	);
	const showMap = (inset: HudInset | null) => (
		<>
			<FarmMap level={1} onBuy={vi.fn()} onOpen={vi.fn()} />
			<PublishHudInset inset={inset} />
		</>
	);
	const { rerender } = render(showMap(null), { wrapper });
	const publish = (inset: HudInset) => {
		rerender(showMap(inset));
	};
	return { map: screen.getByRole("group", { name: "Farm map" }), publish };
}
