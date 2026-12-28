import { describe, expect, it } from "vitest";

import { currentContent } from "@sunny-pastures/sim";

import { nameAddOn } from "@/components/words";

import { viewNextLevel, viewPlayer } from "../view";

const levelThree = { level: 3, xp: 48, levelXp: 30, nextLevelXp: 60 };

describe("viewPlayer", () => {
	it("shows the XP gained since the Level's threshold out of the XP between it and the next (#1177)", () => {
		const player = viewPlayer("robin", levelThree);

		expect(player.value).toBe("18 / 30 XP");
		expect(player.progress).toBeCloseTo(0.6);
		expect(player.xpLeft).toBe(12);
		expect(player.label).toBe("robin, Level 3, 12 XP to Level 4");
	});

	it("puts the name's first letter on the avatar in upper case, a letter outside the BMP whole", () => {
		expect(viewPlayer("robin", levelThree).initial).toBe("R");
		expect(viewPlayer(" 𝒜lma", levelThree).initial).toBe("𝒜");
		expect(viewPlayer(null, levelThree).initial).toBe("");
	});

	it("shows the farm's whole XP, a full bar and no XP left at the top Level", () => {
		const player = viewPlayer("Bartholomew of Greenhill", {
			level: 5,
			xp: 1240,
			levelXp: 100,
			nextLevelXp: null,
		});

		expect(player.value).toBe("1,240 XP");
		expect(player.progress).toBe(1);
		expect(player.xpLeft).toBeNull();
		expect(player.label).toBe("Bartholomew of Greenhill, Level 5, the top Level");
	});
});

describe("viewNextLevel", () => {
	const read = (level: number) => {
		const next = viewNextLevel(level);
		return { pictures: next?.pictures.map((p) => [p.id, p.name]), more: next?.more };
	};

	it("pictures the Level's crops, facilities and pens and puts the rest in the line (#1177)", () => {
		expect(read(2)).toEqual({
			// The art has no picture of a whole pen, so its animal stands for it.
			pictures: [
				["feedMill", "Feed mill"],
				["chicken", "Chicken pen"],
			],
			more: "Plus 20 coins, an order slot and new orders.",
		});
		expect(read(4)).toEqual({
			pictures: [["corn", "Corn"]],
			more: "Plus 30 coins, new orders and an upgrade.",
		});
		expect(read(7).pictures).toEqual([["cow", "Cow pen"]]);
		expect(read(11).pictures).toEqual([["strawberries", "Strawberries"]]);
		expect(viewNextLevel(currentContent.levels.length + 1)).toBeNull();
	});

	it("pictures the add-on, the new good or the extra animal of a Level with nothing new to build (#1533)", () => {
		expect(read(6)).toEqual({
			pictures: [["collector", nameAddOn("collector")]],
			more: "Plus 40 coins and an upgrade.",
		});
		expect(read(8)).toEqual({
			pictures: [["cookies", "Cookies"]],
			more: "Plus 50 coins, new orders and an upgrade.",
		});
		expect(read(12)).toEqual({
			pictures: [["strawberryCake", "Strawberry cake"]],
			more: "Plus 90 coins, new orders and an upgrade.",
		});
		expect(read(14)).toEqual({
			pictures: [["cow", "One more cow"]],
			more: "Plus 120 coins, an order slot and an upgrade.",
		});
	});

	it("counts no upgrade the farm already has (#1566)", () => {
		expect(viewNextLevel(10)?.more).toBe("Plus 70 coins and upgrades.");
		expect(viewNextLevel(10, ["cowPen animals 1"])?.more).toBe("Plus 70 coins and an upgrade.");
	});

	it("pictures something at every Level from 2 up", () => {
		const levels = currentContent.levels.map((_row, i) => i + 1).slice(1);

		expect(levels.filter((level) => viewNextLevel(level)?.pictures.length === 0)).toEqual([]);
	});
});
