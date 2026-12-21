import { describe, expect, it } from "vitest";

import { decorations, listLotParts } from "../decorations";
import { changeLight, isLit, unlit } from "../light";
import { lots } from "../lots";

function findPen(sprite: string) {
	const pen = lots.find((lot) => lot.kind === "pen" && lot.sprite === sprite);
	if (pen === undefined) throw new Error(`There is no pen ${sprite}.`);

	return pen;
}

const chickenPen = findPen("chickenPen");
const cowPen = findPen("cowPen");

describe("changeLight", () => {
	it("lights the lot the pointer is over, and puts it out when the pointer leaves", () => {
		const hovered = changeLight(unlit, "hovered", cowPen, true);

		expect(hovered).toEqual({ hovered: cowPen, focused: null });
		expect(changeLight(hovered, "hovered", cowPen, false)).toEqual(unlit);
	});

	it("keeps the lot the pointer entered when the one it left reports its leave late", () => {
		const entered = changeLight(
			changeLight(unlit, "hovered", chickenPen, true),
			"hovered",
			cowPen,
			true,
		);

		expect(changeLight(entered, "hovered", chickenPen, false)).toBe(entered);
	});

	it("keeps hover and keyboard focus apart, so a blur leaves the hover lit", () => {
		const both = changeLight(
			changeLight(unlit, "focused", cowPen, true),
			"hovered",
			chickenPen,
			true,
		);

		expect(changeLight(both, "focused", cowPen, false)).toEqual({
			hovered: chickenPen,
			focused: null,
		});
	});

	it("gives back the same light when nothing changes, so the map skips the render", () => {
		const hovered = changeLight(unlit, "hovered", cowPen, true);

		expect(changeLight(hovered, "hovered", cowPen, true)).toBe(hovered);
		expect(changeLight(unlit, "focused", cowPen, false)).toBe(unlit);
	});
});

describe("isLit", () => {
	it("lights every part of the hovered pen together, and no other pen's", () => {
		const light = changeLight(unlit, "hovered", cowPen, true);

		expect(listLotParts(cowPen).length).toBeGreaterThan(1);
		expect(listLotParts(cowPen).every((part) => isLit(light, part))).toBe(true);
		expect(listLotParts(chickenPen).some((part) => isLit(light, part))).toBe(false);
	});

	it("lights the focused pen's parts as the hovered one's", () => {
		const light = changeLight(unlit, "focused", chickenPen, true);

		expect(listLotParts(chickenPen).every((part) => isLit(light, part))).toBe(true);
	});

	it("never lights a decoration that takes no press, its pen's own scenery included", () => {
		const light = changeLight(
			changeLight(unlit, "hovered", cowPen, true),
			"focused",
			chickenPen,
			true,
		);
		const scenery = decorations.filter((each) => !each.isPart);

		expect(scenery.some((each) => each.owner === "cowPen")).toBe(true);
		expect(scenery.some((each) => isLit(light, each))).toBe(false);
	});

	it("lights nothing while no lot is lit", () => {
		expect(decorations.some((each) => isLit(unlit, each))).toBe(false);
	});
});
