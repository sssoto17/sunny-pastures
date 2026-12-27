import { describe, expect, it } from "vitest";

import { currentContent, type LevelRow } from "@sunny-pastures/sim";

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
	const row = (level: number): LevelRow => currentContent.levels[level - 1] as LevelRow;

	it("pictures the Level's crops, facilities and pens and puts its coins in the line (#1177)", () => {
		const next = viewNextLevel(4);
		const level4 = row(4);

		expect(next?.pictures).toHaveLength(
			level4.crops.length + level4.facilities.length + level4.pens.length,
		);
		expect(next?.pictures.map((p) => p.name)).toEqual(["Strawberries", "Dairy", "Cow pen"]);
		// The art has no picture of a whole pen, so its animal stands for it.
		expect(next?.pictures.map((p) => p.id)).toEqual(["strawberries", "dairy", "cow"]);
		expect(next?.more).toContain(`Plus ${String(level4.coins)} coins`);
		expect(next?.more).toContain("new orders"); // Level 4's orders may ask for new goods (#1425)
		expect(viewNextLevel(currentContent.levels.length + 1)).toBeNull();
	});

	it("pictures a Level's add-ons when it has no crop, facility or pen, and names its tiers", () => {
		const addOnsOnly: LevelRow = {
			...row(2),
			crops: [],
			facilities: [],
			pens: [],
			addOns: ["loop"],
			tiers: [{ facility: "feedMill", tier: 2 }],
			penUpgrades: [],
			storageUpgrades: [],
		};
		const next = viewNextLevel(2, [row(1), addOnsOnly]);

		expect(next?.pictures).toEqual([{ kind: "addOn", id: "loop", name: nameAddOn("loop") }]);
		expect(next?.more).toContain("new tiers");
		expect(next?.more).not.toContain("upgrades");
	});
});
