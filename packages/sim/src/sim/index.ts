// The rules as a function of content (ADR-0003, section 1, D5): createSim closes over the content,
// so keeping an old rules version means keeping an old content object (#31).
import { advanceFarm, assertTime } from "../advance/index.js";
import type { StepSource } from "../advance/index.js";
import type { Content } from "../content/index.js";
import {
	buyAddOn,
	buyFacility,
	buyTier,
	collect,
	createCollecting,
	createLooping,
	jobFinishing,
	newFacilities,
	prepareFacilityRules,
	startJob,
} from "../facilities/index.js";
import { claimGift, prepareGiftRules, sendGift } from "../gifts/index.js";
import {
	createRefilling,
	deliver,
	discard,
	fillNewBoard,
	prepareOrderRules,
} from "../orders/index.js";
import {
	addAnimal,
	buyPen,
	collectProducts,
	createProducing,
	feed,
	newPens,
	preparePenRules,
	upgradeTrough,
} from "../pens/index.js";
import { buyPlot, harvest, plant, preparePlotRules, ripening } from "../plots/index.js";
import { prepareProgressRules } from "../progress/index.js";
import { streamSeed } from "../random/index.js";
import { refuse } from "../state/index.js";
import type { Action, ApplyResult, Attempt, FarmState } from "../state/index.js";
import { prepareStorageRules } from "../storage/index.js";
import { summarizeAdvance } from "../summary/index.js";
import type { Summarized } from "../summary/index.js";

/** The simulation for one content. Pure: time arrives as an argument (ADR-0003, "The interface"). */
export interface Sim {
	/** A new farm (spec decision 5) at time 0, its streams seeded from `farmId` (D9). */
	newFarm(farmId: string): FarmState;
	/**
	 * Advances the farm to `at`, applies `action`, then runs the steps it made due at `at` (such as
	 * the order slots a Level it crosses adds, MUST-04.1). A refusal is returned, never thrown, and
	 * carries no state (D15); an `at` before the farm's time is refused (D7, MUST-14.7). Throws a
	 * RangeError if `at` isn't a safe integer.
	 */
	apply(state: FarmState, action: Action, at: number): ApplyResult;
	/**
	 * `apply`, with a refusal's `Refusal`: the data the client phrases for the player (#1052).
	 * `apply` keeps its sentence-only result, which the 422 body and replay read (MUST-12.3).
	 */
	attempt(state: FarmState, action: Action, at: number): Attempt;
	/**
	 * Runs every automated step up to and including `to` (D6). Returns `state` itself if `to` is
	 * before its time (D7). Throws a RangeError if `to` isn't a safe integer.
	 */
	advance(state: FarmState, to: number): FarmState;
	/**
	 * Advances as `advance` does and says what it did: the away summary (MUST-07.3), in the order
	 * the steps ran (MUST-10.6). Its farm is the one `advance` returns, so summarizing to `t1` and
	 * then from that farm to `t2` gives the summary to `t2`, split in two (MUST-14.1). An empty
	 * summary for a `to` before the farm's time. Throws a RangeError if `to` isn't a safe integer.
	 */
	summarize(state: FarmState, to: number): Summarized;
}

export function createSim(content: Content): Sim {
	const progress = prepareProgressRules(content);
	const storage = prepareStorageRules(content);
	const plotRules = preparePlotRules(content, progress, storage);
	const facilityRules = prepareFacilityRules(content, progress, storage);
	const penRules = preparePenRules(content, progress, storage);
	const orderRules = prepareOrderRules(content, progress, storage);
	const giftRules = prepareGiftRules(content, storage);
	// Every feature's automated steps. advance/'s tie key orders them, and this list's order never
	// matters: two steps with the same key are a programmer error, which advanceFarm throws on as a
	// RangeError. Each new kind must keep its keys unique (MUST-10.6).
	const sources: readonly StepSource<FarmState>[] = [
		ripening,
		jobFinishing,
		createProducing(penRules),
		createCollecting(facilityRules),
		createRefilling(orderRules),
		createLooping(facilityRules),
	];
	const advance = (state: FarmState, to: number): FarmState => advanceFarm(state, to, sources);

	return {
		newFarm: (farmId) =>
			fillNewBoard(
				{
					time: 0,
					coins: content.start.coins,
					xp: 0,
					silo: {},
					barn: {},
					plots: Array.from({ length: content.start.plots }, () => ({ status: "empty" }) as const),
					facilities: newFacilities(facilityRules),
					pens: newPens(penRules),
					board: [],
					streams: { yields: streamSeed(farmId, "yields"), orders: streamSeed(farmId, "orders") },
				},
				orderRules,
			),
		apply: (state, action, at) => {
			const result = attempt(state, action, at);
			return result.ok ? result : { ok: false, reason: result.reason };
		},
		attempt,
		advance,
		summarize: (state, to) => summarizeAdvance(state, to, sources, content),
	};

	function attempt(state: FarmState, action: Action, at: number): Attempt {
		assertTime(at);
		if (at < state.time) {
			return refuse(
				`The action is at ${String(at)} ms, before the farm's time of ${String(state.time)} ms.`,
				{ kind: "unknown" },
			);
		}

		// An action can make automated steps due at its own time, such as the order slots a Level it
		// crosses adds, or a Loop restarting into the slot a collect freed or a tier added, so the
		// farm is advanced to `at` again after it: every farm the rules return has run its steps up
		// to its time (D6; MUST-04.1; ADR-0003, sections 15 and 16).
		const result = applyAction(advance(state, at), action);
		return result.ok ? { ok: true, state: advance(result.state, at) } : result;
	}

	function applyAction(farm: FarmState, action: Action): Attempt {
		switch (action.type) {
			case "plant":
				return plant(farm, action.plot, action.crop, plotRules);
			case "harvest":
				return harvest(farm, action.plot, plotRules);
			case "buyPlot":
				return buyPlot(farm, action.plot, plotRules);
			case "buyFacility":
				return buyFacility(farm, action.facility, facilityRules);
			case "startJob":
				return startJob(farm, action.facility, action.recipe, facilityRules);
			case "buyPen":
				return buyPen(farm, action.pen, penRules);
			case "feed":
				return feed(farm, action.pen, penRules);
			case "collectProducts":
				return collectProducts(farm, action.pen, penRules);
			case "upgradeTrough":
				return upgradeTrough(farm, action.pen, penRules);
			case "addAnimal":
				return addAnimal(farm, action.pen, penRules);
			case "collect":
				return collect(farm, action.facility, facilityRules);
			case "buyAddOn":
				return buyAddOn(farm, action.facility, action.addOn, facilityRules);
			case "buyTier":
				return buyTier(farm, action.facility, action.tier, facilityRules);
			case "deliver":
				return deliver(farm, action.slot, orderRules);
			case "discard":
				return discard(farm, action.slot, orderRules);
			case "sendGift":
				return sendGift(farm, action.goods, giftRules);
			case "claimGift":
				return claimGift(farm, action.goods, giftRules);
		}
	}
}
