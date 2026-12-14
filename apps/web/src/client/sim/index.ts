import {
	createSim,
	currentContent,
	type Action,
	type FarmState,
	type Sim,
} from "@sunny-pastures/sim";

// The client's one sim (#1002, decision 1): the store predicts with it and every "can I do X" asks
// it, so no component creates its own. Its rules are `currentContent`, the content of the rules
// version the client runs (ADR-0006, "The client"). The sim is pure and holds no farm, so one per
// content serves every farm. Rejected: a sim per component (three before #1014), and restating a
// rule in the UI, which drifts from the sim (MUST-12).

export const clientSim: Sim = createSim(currentContent);

/** Whether an action can apply, and if not, the sim's own sentence. */
export type ActionCheck = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/**
 * Dry-runs `action` on `farm` at the farm's own time, so a disabled button shows the sim's reason
 * and the client never restates a rule (MUST-12).
 */
export function checkAction(farm: FarmState, action: Action): ActionCheck {
	const result = clientSim.apply(farm, action, farm.time);
	return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

/** How many of a run of actions apply, in order, before the first refusal. */
export interface RunCheck {
	readonly applied: number;
	/** The first refusal's sentence; null when every action applies. */
	readonly reason: string | null;
}

/**
 * Dry-runs `actions` one after another from `farm`, each on the state the one before left, so a
 * tap that sends several (collecting a facility's finished jobs, #1054) sends only those the sim
 * accepts: whether the barn has room is the sim's answer, never the client's (MUST-12).
 */
export function checkRun(farm: FarmState, actions: readonly Action[]): RunCheck {
	let state = farm;
	for (const [applied, action] of actions.entries()) {
		const result = clientSim.apply(state, action, state.time);
		if (!result.ok) return { applied, reason: result.reason };

		({ state } = result);
	}
	return { applied: actions.length, reason: null };
}
