import { currentRulesVersion, type Action } from "@sunny-pastures/sim";

import type { FarmEnvelope } from "@/contract";

import type {
	ActionRequest,
	ActionResult,
	Api,
	ApiFailure,
	LoadResult,
	NameResult,
} from "../../api";
import { clientSim as sim } from "../../sim";

// A fake `api/` for the store's tests: every call waits until the test answers it, so a test can
// look at the store while a request is in flight.

/** One call the store made, answered by the test with `answer`. */
interface Call<Request, Result> {
	readonly request: Request;
	answer(result: Result): Promise<void>;
}

/**
 * A load's answer; a farm with no `name` comes from a player who already picked one, so the tests
 * that aren't about the first visit's name prompt (#872) never see it.
 */
export type LoadAnswer =
	ApiFailure | { readonly ok: true; readonly farm: FarmEnvelope; readonly name?: string | null };

export interface FakeApi {
	readonly api: Api;
	readonly loads: Call<null, LoadAnswer>[];
	readonly sends: Call<ActionRequest, ActionResult>[];
	readonly names: Call<string, NameResult>[];
}

/** The display name a fake load answers with when the test names none. */
export const fakeName = "Test farmer";

export function createFakeApi(): FakeApi {
	const loads: Call<null, LoadResult>[] = [];
	const sends: Call<ActionRequest, ActionResult>[] = [];
	const names: Call<string, NameResult>[] = [];
	return {
		loads,
		sends,
		names,
		api: {
			loadFarm: async () => withName(await wait(loads, null)),
			sendAction: (request) => wait(sends, request),
			setName: (name) => wait(names, name),
		},
	};
}

function wait<Request, Result>(calls: Call<Request, Result>[], request: Request): Promise<Result> {
	return new Promise((resolve) => {
		calls.push({
			request,
			answer: async (result) => {
				resolve(result);
				await flush();
			},
		});
	});
}

function withName(answer: LoadAnswer): LoadResult {
	return answer.ok
		? { ...answer, name: answer.name === undefined ? fakeName : answer.name }
		: answer;
}

/** Lets the store's awaits run, without moving the fake clock. */
async function flush(): Promise<void> {
	for (let i = 0; i < 5; i++) await Promise.resolve();
}

/** A new farm's envelope, at `at` ms with `seq` 0. */
export function newEnvelope(at: number, rulesVersion = currentRulesVersion): FarmEnvelope {
	return { seq: 0, at, state: sim.advance(sim.newFarm("farm-test"), at), rulesVersion };
}

/** What the server would answer for `action` at `at` on `farm`: the next seq. */
export function accept(farm: FarmEnvelope, action: Action, at: number): ActionResult {
	const result = sim.apply(farm.state, action, at);
	if (!result.ok) throw new Error(`The test's action was refused: ${result.reason}`);
	return {
		ok: true,
		answer: { seq: farm.seq + 1, hash: "fake-hash", rebased: false, retries: 0 },
		farm: { seq: farm.seq + 1, at, state: result.state, rulesVersion: farm.rulesVersion },
	};
}

export function failure(
	error: ApiFailure["error"],
	retryAfterMs: number | null = null,
): ApiFailure {
	return { ok: false, error, message: `The server said ${error}.`, retryAfterMs };
}
