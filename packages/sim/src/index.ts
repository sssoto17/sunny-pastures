// The sim's public interface (ADR-0003, "The interface"). Exports land here as the tickets under
// #72 build them; each new export meets CONSTRAINTS.md's "Interface change" row.
export { currentContent, currentRulesVersion, sliceContent } from "./content/index.js";
export type {
	AddOn,
	Content,
	Crop,
	Facility,
	FacilityTier,
	GoodCount,
	LevelRow,
	OrderGood,
	Pen,
	PenUpgrade,
	PenUpgradeStep,
	Recipe,
	Store,
	StoreId,
	TierRow,
} from "./content/index.js";
export { isOn } from "./facilities/index.js";
export type { FacilityAction, Job, OwnedFacility } from "./facilities/index.js";
export type { GiftAction } from "./gifts/index.js";
export { stateHash } from "./hash/index.js";
export type { Order, OrderAction, OrderSlot } from "./orders/index.js";
export { createSim } from "./sim/index.js";
export type { Sim } from "./sim/index.js";
export { findNextUpgrade, troughCapacityOf } from "./pens/index.js";
export type { Animal, OwnedPen, PenAction } from "./pens/index.js";
export { growMsOf } from "./plots/index.js";
export type { Plot, PlotAction } from "./plots/index.js";
export { capacityOf, findNextStorageUpgrade } from "./storage/index.js";
export type { StorageAction } from "./storage/index.js";
export { mulberry32 } from "./random/index.js";
export { levelOf } from "./progress/index.js";
export type { Action, ApplyResult, Attempt, FarmState, Refusal } from "./state/index.js";
