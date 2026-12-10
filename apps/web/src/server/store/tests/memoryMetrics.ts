import type { BatchReport } from "@/contract";

import type { LatencySample, MetricsStore, Unlocked } from "../index";

/** What the in-memory metrics store was asked to write, in order, per table. */
export interface MemoryMetrics extends MetricsStore {
	readonly latency: LatencySample[];
	readonly reports: { readonly farmId: string; readonly report: BatchReport }[];
	readonly unlocks: { readonly farmId: string; readonly unlocked: Unlocked }[];
}

/**
 * A `MetricsStore` in memory (#966): a Fake that keeps each write as it was asked for, so a test
 * sees which metrics a request wrote. The database's part (checks, grants) is `metrics.db.test.ts`'s.
 */
export function createMemoryMetrics(): MemoryMetrics {
	const latency: LatencySample[] = [];
	const reports: MemoryMetrics["reports"] = [];
	const unlocks: MemoryMetrics["unlocks"] = [];
	return {
		latency,
		reports,
		unlocks,
		recordLatency: (sample) => {
			latency.push(sample);
			return Promise.resolve();
		},
		recordReport: (farmId, report) => {
			reports.push({ farmId, report });
			return Promise.resolve();
		},
		recordUnlocks: (farmId, unlocked) => {
			unlocks.push({ farmId, unlocked });
			return Promise.resolve();
		},
	};
}
