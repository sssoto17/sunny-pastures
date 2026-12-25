import { screen } from "@testing-library/react";

import { lots } from "../lots";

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

/** The badge of the lot whose button is called `name`: the box the hover card opens from (#1369). */
export function getLotBadge(name: string | RegExp): HTMLElement {
	const { lotTile: kind = "", lotIndex: index = "" } = getLotTile(name).dataset;
	const badge = document.querySelector<HTMLElement>(
		`[data-${kind}="${index}"] > [data-${kind}-badge]`,
	);
	if (badge === null) throw new Error(`The lot "${String(name)}" has no badge.`);

	return badge;
}

/** The lot called `label` in the map's table. */
export function findLot(label: string): (typeof lots)[number] {
	const lot = lots.find((each) => each.label === label);
	if (lot === undefined) throw new Error(`There is no lot called ${label}.`);

	return lot;
}
