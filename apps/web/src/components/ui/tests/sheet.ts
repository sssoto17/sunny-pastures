import { screen } from "@testing-library/react";
import { vi } from "vitest";

/** A window under 640 px wide, where a panel is a sheet with a scrim (#1359). */
export function stubSheetWidth() {
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: query === "(width < 40rem)",
		media: query,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	}));
}

/** The scrim behind the open sheet: the page's part outside it. */
export function getScrim(): HTMLElement {
	const scrim = screen.getByRole("dialog").parentElement?.parentElement ?? null;
	if (scrim === null || scrim === document.body) throw new Error("The panel has no scrim.");

	return scrim;
}
