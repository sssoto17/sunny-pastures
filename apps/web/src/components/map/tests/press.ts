import { screen } from "@testing-library/react";

/**
 * The part of a lot's button that always takes a press: its tile (#699). jsdom reads no picture, so
 * the sprite's own hit area (#1207) never appears there, and a test presses the tile, as a player's
 * tap would.
 */
export function getLotTile(name: string | RegExp): HTMLElement {
	const tile = screen.getByRole("button", { name }).querySelector<HTMLElement>("[data-lot-tile]");
	if (tile === null) throw new Error(`The lot "${String(name)}" has no tile to press.`);

	return tile;
}
