// Recording a released rules version's logs (ADR-0006, section 10, "Recorded logs"): the property
// harness's generator, at a fixed seed, plays a set of farms under the version, and each log keeps
// the state hash after every row and after an offline day. The recording script
// (`.github/scripts/record-rules-version.mjs`) runs this when a version is released; the
// rules-version check replays the recording ever after.
import fc from "fast-check";

import { stateHash } from "../../index.js";
import type { Action, Sim } from "../../index.js";
import { play, timedActions } from "../../state/tests/farms.js";
import type { Run, TimedAction } from "../../state/tests/farms.js";
import { createVersions, listVersions } from "../index.js";
import type { Registry } from "../index.js";
import { steerFarm } from "./steer.js";

/** The logs recorded for one released version. */
export interface Recording {
	readonly rulesVersion: number;
	readonly logs: readonly RecordedLog[];
}

/** One farm's log under the recording's version, with the hashes today's code must still reach. */
export interface RecordedLog {
	readonly farmId: string;
	/** Seq 1, 2, 3 in order, each with the state hash of the farm after it (its answer's hash). */
	readonly rows: readonly RecordedRow[];
	/** A server time after the last row: the farm advanced to it offline hashes to `hash`. */
	readonly to: number;
	readonly hash: string;
}

export interface RecordedRow {
	readonly seq: number;
	readonly at: number;
	readonly action: Action;
	readonly hash: string;
}

/** The generated runs a version records; runs the rules accept no action of aren't kept. */
const runs = 8;
/** The offline time after each log's last row, so the recording covers `advance` too. */
const offlineMs = 24 * 3_600_000;

/**
 * Records `rulesVersion`'s logs from the first runs `settings` samples: the same recording every
 * time for the same content and seed. Tests pass `inject("fastCheck")`; the recording script passes
 * the root config's fixed seed.
 */
export function recordLogs(
	registry: Registry,
	rulesVersion: number,
	settings: fc.Parameters<TimedAction[]>,
): Recording {
	const sim = createVersions(registry).getSim(rulesVersion);
	const sampled = fc.sample(timedActions, settings).slice(0, runs);
	const logs = sampled.flatMap((played, i) => {
		const farmId = `recorded-v${String(rulesVersion)}-${String(i + 1)}`;
		const run = play(sim, farmId, played);
		return run.transitions.length === 0 ? [] : [buildRecordedLog(sim, farmId, run)];
	});
	return { rulesVersion, logs };
}

/**
 * Records `rulesVersion`'s steered log (steer.ts; #948): one farm played toward everything its
 * content makes, so the recording reaches the features the generated runs miss. The same recording
 * every time for the same content. Throws if the steered farm can't reach them all.
 */
export function recordSteered(registry: Registry, rulesVersion: number): Recording {
	const sim = createVersions(registry).getSim(rulesVersion);
	const content = listVersions(registry)[rulesVersion - 1]?.content;
	if (content === undefined) {
		throw new Error(`The registry has no rules version ${String(rulesVersion)}.`);
	}

	const farmId = `recorded-v${String(rulesVersion)}-steered`;
	return { rulesVersion, logs: [buildRecordedLog(sim, farmId, steerFarm(sim, content, farmId))] };
}

/** A played farm's log: each row with its farm's hash, then the farm a day offline after it. */
function buildRecordedLog(
	sim: Sim,
	farmId: string,
	{ transitions, final }: Pick<Run, "transitions" | "final">,
): RecordedLog {
	const rows = transitions.map(({ action, at, after }, j) => ({
		seq: j + 1,
		at,
		action,
		hash: stateHash(after),
	}));
	const to = final.time + offlineMs;
	return { farmId, rows, to, hash: stateHash(sim.advance(final, to)) };
}
