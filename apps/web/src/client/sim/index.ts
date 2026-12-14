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

/** Whether an action can apply, and if not, the sim's refusal as data, which `words/` phrases. */
export type ActionCheck = { readonly ok: true } | { readonly ok: false; readonly refusal: Refusal };

/**
 * Dry-runs `action` on `farm` at the farm's own time, so a disabled button shows the sim's reason
 * and the client never restates a rule (MUST-12).
 */
export function checkAction(farm: FarmState, action: Action): ActionCheck {
	const result = clientSim.attempt(farm, action, farm.time);
	return result.ok ? { ok: true } : { ok: false, refusal: result.refusal };
}
