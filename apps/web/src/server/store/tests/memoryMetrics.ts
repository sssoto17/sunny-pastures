import type { LatencySample, MetricsStore } from "../index";

/** What the in-memory metrics store was asked to write, in order, per table. */
export interface MemoryMetrics extends MetricsStore {
	readonly latency: LatencySample[];
}

/**
 * A `MetricsStore` in memory (#966): a Fake that keeps each write as it was asked for, so a test
 * sees which metrics a request wrote. The database's part (checks, grants) is `metrics.db.test.ts`'s.
 */
export function createMemoryMetrics(): MemoryMetrics {
	const latency: LatencySample[] = [];
	return {
		latency,
		recordLatency: (sample) => {
			latency.push(sample);
			return Promise.resolve();
		},
	};
}
