import { describe, expect, it } from "vitest";

import { viewPlayer } from "../view";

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
