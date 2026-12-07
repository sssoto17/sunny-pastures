// The recorded logs of every released rules version (ADR-0006, section 10), one file per
// version beside this one, and a steered one for some (#948). Written by
// `node .github/scripts/record-rules-version.mjs <N> [steered]` when version N is released,
// never edited by hand: the rules-version check replays each one.
import type { Recording } from "./record.js";
import { rulesVersion1 } from "./rulesVersion1.js";
import { rulesVersion2 } from "./rulesVersion2.js";
import { rulesVersion2Steered } from "./rulesVersion2Steered.js";

export const recordings: readonly Recording[] = [
	rulesVersion1,
	rulesVersion2,
	rulesVersion2Steered,
];
