import {
	createSim,
	currentContent,
	type Action,
	type FarmState,
	type Refusal,
	type Sim,
} from "@sunny-pastures/sim";

// The client's one sim (#1002, decision 1): the store predicts with it and every "can I do X" asks
// it, so no component creates its own. Its rules are `currentContent`, the content of the rules
// version the client runs (ADR-0006, "The client"). The sim is pure and holds no farm, so one per
// content serves every farm. Rejected: a sim per component (three before #1014), and restating a
// rule in the UI, which drifts from the sim (MUST-12).

export const clientSim: Sim = createSim(currentContent);

/**
 * Whether an action can apply: if so, the farm it would leave, which the next check of a run starts
 * from (a swipe across the field, #1091); if not, the sim's refusal as data, which `words/` phrases.
 */
export type ActionCheck =
	| { readonly ok: true; readonly state: FarmState }
	| { readonly ok: false; readonly refusal: Refusal };

/**
 * Dry-runs `action` on `farm` at the farm's own time, so a disabled button shows the sim's reason
 * and the client never restates a rule (MUST-12).
 */
export function checkAction(farm: FarmState, action: Action): ActionCheck {
	const result = clientSim.attempt(farm, action, farm.time);
	return result.ok ? { ok: true, state: result.state } : { ok: false, refusal: result.refusal };
}

/** How many of a run of actions apply, in order, before the first refusal. */
export interface RunCheck {
	readonly applied: number;
	/** The first refusal as data, which `words/` phrases; null when every action applies. */
	readonly refusal: Refusal | null;
	/** The farm the applied actions leave. */
	readonly state: FarmState;
}

/**
 * Dry-runs `actions` one after another from `farm`, each on the state the one before left, so a
 * tap that sends several (collecting a facility's finished jobs, #1054) sends only those the sim
 * accepts: whether the barn has room is the sim's answer, never the client's (MUST-12).
 */
export function checkRun(farm: FarmState, actions: readonly Action[]): RunCheck {
	let state = farm;
	for (const [applied, action] of actions.entries()) {
		const result = clientSim.attempt(state, action, state.time);
		if (!result.ok) return { applied, refusal: result.refusal, state };

		({ state } = result);
	}
	return { applied: actions.length, refusal: null, state };
}
