// The recorded logs of every released rules version (ADR-0006, section 10), one file per
// version beside this one. Written by `node .github/scripts/record-rules-version.mjs <N>` when
// version N is released, never edited by hand: the rules-version check replays each one.
import type { Recording } from "./record.js";
import { rulesVersion1 } from "./rulesVersion1.js";
import { rulesVersion2 } from "./rulesVersion2.js";

export const recordings: readonly Recording[] = [rulesVersion1, rulesVersion2];
