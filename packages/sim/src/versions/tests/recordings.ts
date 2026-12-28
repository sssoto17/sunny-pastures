// The recorded logs of every released rules version (ADR-0006, section 10), one file per
// version beside this one, and a steered one for some (#948). Written by
// `node .github/scripts/record-rules-version.mjs <N> [steered]` when version N is released,
// never edited by hand: the rules-version check replays each one.
import type { Recording } from "./record.js";
import { rulesVersion1 } from "./rulesVersion1.js";
import { rulesVersion2 } from "./rulesVersion2.js";
import { rulesVersion2Steered } from "./rulesVersion2Steered.js";
import { rulesVersion3 } from "./rulesVersion3.js";
import { rulesVersion3Steered } from "./rulesVersion3Steered.js";
import { rulesVersion4 } from "./rulesVersion4.js";
import { rulesVersion4Steered } from "./rulesVersion4Steered.js";
import { rulesVersion5 } from "./rulesVersion5.js";
import { rulesVersion5Steered } from "./rulesVersion5Steered.js";
import { rulesVersion6 } from "./rulesVersion6.js";
import { rulesVersion6Steered } from "./rulesVersion6Steered.js";
import { rulesVersion7 } from "./rulesVersion7.js";
import { rulesVersion7Steered } from "./rulesVersion7Steered.js";
import { rulesVersion8 } from "./rulesVersion8.js";
import { rulesVersion8Steered } from "./rulesVersion8Steered.js";
import { rulesVersion9 } from "./rulesVersion9.js";
import { rulesVersion9Steered } from "./rulesVersion9Steered.js";
import { rulesVersion10 } from "./rulesVersion10.js";
import { rulesVersion10Steered } from "./rulesVersion10Steered.js";
import { rulesVersion11 } from "./rulesVersion11.js";
import { rulesVersion11Steered } from "./rulesVersion11Steered.js";
import { rulesVersion12 } from "./rulesVersion12.js";
import { rulesVersion12Steered } from "./rulesVersion12Steered.js";
import { rulesVersion13 } from "./rulesVersion13.js";
import { rulesVersion13Steered } from "./rulesVersion13Steered.js";

export const recordings: readonly Recording[] = [
	rulesVersion1,
	rulesVersion2,
	rulesVersion2Steered,
	rulesVersion3,
	rulesVersion3Steered,
	rulesVersion4,
	rulesVersion4Steered,
	rulesVersion5,
	rulesVersion5Steered,
	rulesVersion6,
	rulesVersion6Steered,
	rulesVersion7,
	rulesVersion7Steered,
	rulesVersion8,
	rulesVersion8Steered,
	rulesVersion9,
	rulesVersion9Steered,
	rulesVersion10,
	rulesVersion10Steered,
	rulesVersion11,
	rulesVersion11Steered,
	rulesVersion12,
	rulesVersion12Steered,
	rulesVersion13,
	rulesVersion13Steered,
];
