import {
	currentContent,
	type AddOn,
	type Recipe,
	type Refusal,
	type StoreId,
} from "@sunny-pastures/sim";

import type { HintStep } from "@/client/store";

// The one owner of player-facing phrasing (#1002, Q4; ADR-0005): names of goods, crops, lots,
// facilities, pens, animals and add-ons, their plurals, list joining and time left. Content holds
// ids only, so the names are copy and live here, not in the rules package (GLOSSARY.md, "Goods",
// "Facility").
// Pattern: a shared kernel by concept (ADR-0005, section 3). Rejected: names in sim content (copy
// in the rules package), a `utils/` drawer, a copy per feature (three good-name tables drifted).

/** A good's (or crop's) name for `count` of it, in lower case; an id with no name reads as itself. */
export function nameGood(good: string, count: number): string {
	if (!isNamed(good)) return good;

	return goodNames[good][pluralRules.select(count) === "one" ? "one" : "other"];
}

export interface NamedCount {
	readonly id: string;
	readonly name: string;
	readonly count: number;
}

/**
 * The goods a store holds, named for their count and in production order; a good with no name here
 * keeps its id as its name, uncapitalised, and comes last, so content added before its copy still
 * shows.
 */
export function listGoods(goods: Readonly<Record<string, number>>): readonly NamedCount[] {
	return Object.entries(goods)
		.map(([id, count]) => ({ id, name: isNamed(id) ? capitalise(nameGood(id, count)) : id, count }))
		.sort((a, b) => rankGood(a.id) - rankGood(b.id));
}

/** A facility's or pen's name by its content id ("Feed mill"); an unknown id reads as itself. */
export function nameFacilityOrPen(id: string): string {
	const names: Readonly<Record<string, string>> = facilityAndPenNames;
	return Object.hasOwn(names, id) ? (names[id] ?? id) : id;
}

/**
 * The name of lot `index` of `kind`, in content order: a plot is numbered from 1 ("Plot 1"), a
 * facility or pen named by its content entry ("Feed mill"), or numbered past the content's.
 */
export function nameLot(kind: "plot" | "facility" | "pen", index: number): string {
	const entries = { plot: [], facility: currentContent.facilities, pen: currentContent.pens }[kind];
	const id = entries[index]?.id;
	return id === undefined ? `${capitalise(kind)} ${String(index + 1)}` : nameFacilityOrPen(id);
}

/**
 * A lot for sale's accessible name (#1288). While its Level is reached it starts with "Buy", the
 * word its tag shows, so voice control's "click Buy" finds it (WCAG 2.5.3, #1344): "Buy Feed mill,
 * 30 coins". Else it holds the Level that opens it: "Bakery, for sale, opens at Level 3".
 */
export function nameLotForSale(lot: string, price: number | null, opensAt: number | null): string {
	if (price !== null) {
		return `Buy ${lot}, ${formatCount(price)} ${price === 1 ? "coin" : "coins"}`;
	}
	if (opensAt !== null) return `${lot}, for sale, opens at Level ${String(opensAt)}`;

	return `${lot}, for sale`;
}

/** What a tap on a locked lot says (#1240's Resolution): "Bakery opens at Level 3". */
export function phraseLotOpens(lot: string, level: number): string {
	return `${lot} opens at Level ${String(level)}`;
}

/** What a lot makes, for a screen reader (#1288): "Makes chicken feed from wheat". */
export function phraseLotMakes(from: string, to: string): string {
	return `Makes ${nameGood(to, 2)} from ${nameGood(from, 2)}`;
}

/** A lot's Buy, for a screen reader, since its price shows as a coin and a number: "Buy for 30 coins". */
export function nameBuy(price: number): string {
	return `Buy for ${formatCount(price)} ${price === 1 ? "coin" : "coins"}`;
}

/** Why a lot's Buy is off (#1240's Resolution): "You need 10 more coins. Deliver orders to earn them." */
export function phraseShortOfCoins(missing: number): string {
	const coins = missing === 1 ? "coin" : "coins";
	return `You need ${formatCount(missing)} more ${coins}. Deliver orders to earn them.`;
}

/** What pen `pen` (its content id) calls `count` of its animals; an unknown pen's are "animals". */
export function nameAnimal(pen: string, count: number): string {
	const names: Readonly<Record<string, { readonly one: string; readonly other: string }>> =
		animalNames;
	const name = names[pen] ?? { one: "animal", other: "animals" };
	return name[pluralRules.select(count) === "one" ? "one" : "other"];
}

/** An add-on's name, as the glossary spells it ("Loop", "Auto Collect"). */
export function nameAddOn(addOn: AddOn): string {
	return addOnNames[addOn];
}

/**
 * `ms` of time left as a player reads it: "1 h 5 min", "1 min 31 s", "45 s"; rounded up to the
 * second, never below "0 s". Two units are precise enough for a calm countdown (PRODUCT.md,
 * principle 4), and a zero second unit is left out ("2 min", not "2 min 0 s").
 */
export function formatTimeLeft(ms: number): string {
	const seconds = Math.max(0, Math.ceil(ms / 1000));
	const parts = [
		{ value: Math.floor(seconds / 3600), unit: "h" },
		{ value: Math.floor((seconds % 3600) / 60), unit: "min" },
		{ value: seconds % 60, unit: "s" },
	];
	const first = parts.findIndex((part) => part.value > 0);
	if (first === -1) return "0 s";

	return parts
		.slice(first, first + 2)
		.filter((part, i) => i === 0 || part.value > 0)
		.map((part) => `${String(part.value)} ${part.unit}`)
		.join(" ");
}

/**
 * The sim's refusal as one short line a player reads, with names, never content ids (#1052): what
 * is short, how many, and for a good, where it comes from. It has no subject, since it shows beside
 * the button it explains, or as a toast just after the press.
 */
export function phraseRefusal(refusal: Refusal): string {
	switch (refusal.kind) {
		case "locked":
			return refusal.level === null
				? "No Level unlocks this yet."
				: `Unlocks at Level ${String(refusal.level)}.`;
		case "coins":
			return `Needs ${formatCount(refusal.short)} more ${refusal.short === 1 ? "coin" : "coins"}.`;
		case "goods":
			return phraseShortGood(refusal.good, refusal.short);
		case "room":
			return `Needs room for ${formatCount(refusal.short)} more in the ${refusal.store}.`;
		case "full":
			return `The ${refusal.what} is full.`;
		case "order":
			return `Buy ${refusal.what} ${String(refusal.next)} first.`;
		case "tier":
			return `Needs tier ${String(refusal.tier)}.`;
		case "bought":
		case "notBought":
		case "off":
		case "maxed":
		case "nothingToCollect":
		case "notEmpty":
		case "notReady":
		case "noOrder":
		case "unknown":
			return refusalLines[refusal.kind];
	}
}

/**
 * A refusal in a plate's few words over the building (#1144): "Full!", "No wheat!", or "Can't
 * start!"; the live region says the sentence `phraseRefusal` gives.
 */
export function shortenRefusal(refusal: Refusal): string {
	if (refusal.kind === "full") return "Full!";

	return refusal.kind === "goods" ? `No ${nameGood(refusal.good, 2)}!` : "Can't start!";
}

/**
 * The player panel's name for assistive tech (#1177): "Robin, Level 3, 12 XP to Level 4", or "…,
 * the top Level" when `xpLeft` is null.
 */
export function phrasePlayer(name: string, level: number, xpLeft: number | null): string {
	const next =
		xpLeft === null
			? "the top Level"
			: `${xpLeft.toLocaleString("en")} XP to Level ${String(level + 1)}`;
	return `${name}, Level ${String(level)}, ${next}`;
}

/** The XP card's nudge (#1177): "Earn 12 XP more to reach Level 4!" */
export function phraseXpToLevel(xpLeft: number, level: number): string {
	return `Earn ${xpLeft.toLocaleString("en")} XP more to reach Level ${String(level)}!`;
}

/** What a Level brings besides the pictures on the XP card, as the card counts it (#1177). */
export interface MoreUnlocks {
	readonly coins: number;
	readonly plots: number;
	readonly orderSlots: number;
	readonly hasOrderGoods: boolean; // orders may ask for a new good (#1425)
	readonly upgrades: number; // tiers, add-ons, pen and storage steps
}

/**
 * The XP card's small line under the pictures (#1132's Resolution): "Plus 40 coins, more plots,
 * order slots, new orders and upgrades."; null when the Level brings nothing more.
 */
export function phraseMoreUnlocks(more: MoreUnlocks): string | null {
	const parts = [
		...(more.coins > 0 ? [`${more.coins.toLocaleString("en")} coins`] : []),
		...(more.plots > 0 ? ["more plots"] : []),
		...(more.orderSlots === 1 ? ["an order slot"] : []),
		...(more.orderSlots > 1 ? ["order slots"] : []),
		...(more.hasOrderGoods ? ["new orders"] : []),
		...(more.upgrades === 1 ? ["an upgrade"] : []),
		...(more.upgrades > 1 ? ["upgrades"] : []),
	];
	return parts.length === 0 ? null : `Plus ${joinWords(parts)}.`;
}

/** What the farm still lacks of a good on an order, for its tooltip: "Missing 2 eggs" (#1147). */
export function phraseMissing(good: string, count: number): string {
	return `Missing ${formatCount(count)} ${nameGood(good, count)}`;
}

/** What an order pays, for a screen reader: "Pays 28 coins and 5 XP", or "Pays 1 coin and 1 XP". */
export function phrasePay(coins: number, xp: number): string {
	return `Pays ${formatCount(coins)} ${coins === 1 ? "coin" : "coins"} and ${formatCount(xp)} XP`;
}

/** The order board's summary for `count` orders ready: "2 ready to deliver", or "None ready yet". */
export function phraseReadyOrders(count: number): string {
	return count > 0 ? `${formatCount(count)} ready to deliver` : "None ready yet";
}

/** The order stall's bell: what a tap opens and how many orders wait there (#1275). */
export function phraseStallBell(count: number): string {
	return `Orders: ${formatCount(count)} ${pluralRules.select(count) === "one" ? "order" : "orders"} ready to deliver`;
}

/**
 * When an order comes, `ms` from now: the board's summary ("Next order in 34 s") when every slot
 * waits, a waiting slot ("New order in 48 s") and a discard's question ("New one in 4 min.").
 */
export function phraseOrderWait(kind: "next" | "new" | "discard", ms: number): string {
	const time = formatTimeLeft(ms);
	return {
		next: `Next order in ${time}`,
		new: `New order in ${time}`,
		discard: `New one in ${time}.`,
	}[kind];
}

/** A store's name, as the glossary spells it (GLOSSARY.md, "Barn", "Silo"). */
export function nameStore(store: StoreId): string {
	return capitalise(store);
}

/** What lands in a store, for its details in Storage (#1146's Resolution). */
export function phraseStoreContents(store: StoreId): string {
	return store === "barn"
		? "What your buildings and animals make lands here."
		: "The crops you harvest land here.";
}

/** Where a good comes from and which store keeps it: "From the chicken pen, kept in the barn". */
export function phraseGoodOrigin(good: string, store: StoreId): string {
	const source = findSource(good);
	return source === null ? `Kept in the ${store}` : `From ${source}, kept in the ${store}`;
}

/** A store's upgrade at its last step, and the capacity line's heading (#1146's Resolution). */
export const upgradeWords = {
	done: "Fully upgraded",
	doneLine: "Fully upgraded: it holds as much as it can.",
	capacity: "Increase capacity",
} as const;

/** The animals a feed feeds, as a line of a good's details: "The chickens". */
export function phraseFed(animals: readonly string[]): string {
	return capitalise(`the ${joinWords(animals)}`);
}

/**
 * What the open orders ask of a good, all together, beside what the farm `has` (#1146): "Ask for 3,
 * you have enough", "Ask for 3, you need 2 more"; with none asked, "now" for a good orders can ask
 * for (`isOrdered`) and "yet" for one they never do.
 */
export function phraseOrderAsk(asked: number, has: number, isOrdered = true): string {
	if (asked === 0) return `None ask for it ${isOrdered ? "now" : "yet"}`;

	const need = asked - has;
	const ask = `Ask for ${formatCount(asked)}`;
	return need > 0 ? `${ask}, you need ${formatCount(need)} more` : `${ask}, you have enough`;
}

/**
 * A store's next upgrade, as a screen reader hears its card and its Upgrade: "Upgrade the barn to
 * hold 100 for 150 coins", with why it can't be bought after a colon.
 */
export function phraseUpgrade(
	store: StoreId,
	capacity: number,
	price: number,
	reason: string | null,
): string {
	const upgrade = `Upgrade the ${store} to hold ${formatCount(capacity)} for ${formatCount(price)} coins`;
	return reason === null ? upgrade : `${upgrade}: ${reason}`;
}

/**
 * The upgrade's question asked in place (#1146), up to its price, which the caller shows with the
 * coin: "Upgrade the barn to hold 100 for"; `label` is the whole question for a screen reader.
 */
export function phraseUpgradeQuestion(
	store: StoreId,
	capacity: number,
	price: number,
): { readonly lead: string; readonly label: string } {
	const lead = `Upgrade the ${store} to hold ${formatCount(capacity)} for`;
	return { lead, label: `${lead} ${formatCount(price)} coins?` };
}

/** Why a store's upgrade can't be bought, under its Upgrade: "Reach Level 4 to unlock" (#1146). */
export function phraseUpgradeRefusal(refusal: Refusal): string {
	return refusal.kind === "locked" && refusal.level !== null
		? `Reach Level ${String(refusal.level)} to unlock`
		: phraseRefusal(refusal);
}

/** The capacity line under Upgrade, read aloud (#1146): "Holds 75 now, 100 after". */
export function phraseCapacityStep(now: number, after: number): string {
	return `Holds ${formatCount(now)} now, ${formatCount(after)} after`;
}

/** The question's coin line, read aloud: "240 coins now, 90 after". */
export function phraseCoinStep(now: number, after: number): string {
	return `${formatCount(now)} ${now === 1 ? "coin" : "coins"} now, ${formatCount(after)} after`;
}

/**
 * A pen's line under its name (#1056): "Laying · next in 1 min 20 s" while a product is on its way
 * (`nextMs`), else "Eggs ready to collect" while products wait, else "No eggs on the way".
 */
export function phrasePenLine(pen: string, nextMs: number | null, waiting: number): string {
	const product = findPenProduct(pen);
	if (nextMs !== null) {
		return `${capitalise(findPenWords(pen).doing)} · next in ${formatTimeLeft(nextMs)}`;
	}

	return waiting > 0
		? `${capitalise(nameGood(product, 2))} ready to collect`
		: `No ${nameGood(product, 2)} on the way`;
}

/**
 * An animal on the map, for assistive tech (#1056): "Chicken 2: hungry. Tap to feed, or drag across
 * the chickens to feed each", "…: hungry, no chicken feed left: open the chicken pen" (#1371), or
 * "Chicken 2: laying, 2 min left" (`readyMs`).
 */
export function phraseAnimal(
	pen: string,
	slot: number,
	readyMs: number | "feed" | "short",
): string {
	const name = `${capitalise(nameAnimal(pen, 1))} ${String(slot + 1)}`;
	const feed = nameGood(findPenFeed(pen), 2);
	if (readyMs === "short") return `${name}: hungry, no ${feed} left: ${phraseOpenPen(pen)}`;

	return readyMs === "feed"
		? `${name}: hungry. Tap to feed, or drag across the ${nameAnimal(pen, 2)} to feed each`
		: `${name}: ${findPenWords(pen).doing}, ${formatTimeLeft(readyMs)} left`;
}

/**
 * The feed bubble over the trough, for assistive tech (#1056): "Feed the chickens: 4 chicken feed
 * in the barn. Tap to feed, or drag it across the chickens.", or, with none (`null`), "No chicken
 * feed left: open the chicken pen." (#1371)
 */
export function phraseFeedCue(pen: string, inBarn: number | null): string {
	const feed = nameGood(findPenFeed(pen), 2);
	if (inBarn === null) return `No ${feed} left: ${phraseOpenPen(pen)}.`;

	const animals = nameAnimal(pen, 2);
	return `Feed the ${animals}: ${formatCount(inBarn)} ${feed} in the barn. Tap to feed, or drag it across the ${animals}.`;
}

/**
 * The feed bubble once every animal has eaten and a larger trough has room (#1527): "Fill the
 * trough: 4 chicken feed in the barn. Tap to fill, or hold it over the pen."
 */
export function phraseFillCue(pen: string, inBarn: number): string {
	const feed = nameGood(findPenFeed(pen), 2);
	return `Fill the trough: ${formatCount(inBarn)} ${feed} in the barn. Tap to fill, or hold it over the pen.`;
}

/** What a larger trough stores (#1527): "The trough holds 2 of 3 portions for the chickens." */
export function phraseStoredFeed(
	pen: string,
	stored: { readonly portions: number; readonly capacity: number },
): string {
	const { portions, capacity } = stored;
	return `The trough holds ${formatCount(portions)} of ${formatPortions(capacity)} for the ${nameAnimal(pen, 2)}.`;
}

/** The same as the panel's meter shows it: "2 / 5". */
export function phraseStoredCount(stored: {
	readonly portions: number;
	readonly capacity: number;
}): string {
	return `${formatCount(stored.portions)} / ${formatCount(stored.capacity)}`;
}

/** The same in short, beside the feed's picture: "Trough 2/3". */
export function phraseStoredShort(stored: {
	readonly portions: number;
	readonly capacity: number;
}): string {
	return `Trough ${formatCount(stored.portions)}/${formatCount(stored.capacity)}`;
}

/** The pen panel's hint (#1056): "1 chicken is hungry: drag the feed across it on the map." */
export function phraseFeedHint(pen: string, hungry: number): string {
	const [verb, them] = hungry === 1 ? ["is", "it"] : ["are", "them"];
	const animals = `${formatCount(hungry)} ${nameAnimal(pen, hungry)} ${verb} hungry`;
	return `${animals}: drag the feed across ${them} on the map.`;
}

/** The pen panel's reason line while the barn holds no feed (#1056): "No chicken feed left." */
export function phraseNoneLeft(good: string): string {
	return `No ${nameGood(good, 2)} left.`;
}

/** A stop of "Where chicken feed comes from" (#1056), as `phraseChainLabel` names it. */
export type ChainWords =
	| { readonly stop: "crop"; readonly good: string; readonly need: number | null }
	| { readonly stop: "mill"; readonly state: "idle" | "make" | "buy" | number }
	| { readonly stop: "feed"; readonly good: string; readonly isCalling: boolean };

/**
 * A stop's tooltip label (#1056): "Wheat" or "Need 2"; "Feed mill", "Make feed", "Buy the mill" or
 * "Ready in 46 s" (a number, in ms); "Chicken feed", or "Feed!" when the trough waits for it.
 */
export function phraseChainLabel(words: ChainWords): string {
	switch (words.stop) {
		case "crop":
			return words.need === null
				? capitalise(nameGood(words.good, 2))
				: `Need ${formatCount(words.need)}`;
		case "mill":
			return typeof words.state === "number"
				? `Ready in ${formatTimeLeft(words.state)}`
				: millLabels[words.state];
		case "feed":
			return words.isCalling ? "Feed!" : capitalise(nameGood(words.good, 2));
	}
}

/** The pen panel's chain, by the feed it makes (#1056): "Where chicken feed comes from". */
export function phraseChainTitle(feed: string): string {
	return `Where ${nameGood(feed, 2)} comes from`;
}

/** A pen upgrade's offer (MUST-06.3): "Larger trough", or "Add a chicken" in the chicken pen. */
export function phrasePenOffer(pen: string, upgrade: "trough" | "animals"): string {
	return upgrade === "trough" ? "Larger trough" : `Add a ${nameAnimal(pen, 1)}`;
}

/** An upgrade's words in the pen's panel. */
interface PenUpgradeWords {
	readonly title: string;
	/** What it is now and after: "Holds 5 → 10 portions". */
	readonly step: string;
	/** The step read aloud, without the arrow: "Holds 5 now, 10 after". */
	readonly stepLabel: string;
	readonly help: string;
}

/**
 * What a pen has and what its next upgrade brings (#1527; admin, 28 Dec 2026), from how many
 * portions or animals there are `now` and `after` it. At the most (`after` null), what it has.
 */
export function phrasePenUpgrade(
	pen: string,
	upgrade: "trough" | "animals",
	now: number,
	after: number | null,
): PenUpgradeWords {
	const shown = after === null ? formatCount(now) : `${formatCount(now)} → ${formatCount(after)}`;
	if (upgrade === "trough") {
		return {
			title: "Trough",
			step: `Holds ${shown} ${(after ?? now) === 1 ? "portion" : "portions"}`,
			stepLabel:
				after === null ? `Holds ${formatPortions(now)}.` : `${phraseCapacityStep(now, after)}.`,
			help: "Feeds them while you're away.",
		};
	}

	const product = nameGood(findPenProduct(pen), 2);
	return {
		title: capitalise(nameAnimal(pen, 2)),
		step: `${shown} in the pen`,
		stepLabel:
			after === null
				? `${formatCount(now)} in the pen.`
				: `${formatCount(now)} in the pen now, ${formatCount(after)} after.`,
		help: after === null ? `Each makes its own ${product}.` : `More ${product}, one more to feed.`,
	};
}

/**
 * What stands in a pen upgrade's price's place (#1056): "Level 3" while locked, or, with nothing
 * more to buy, "Largest" for the trough and "Full pen" for the animals; null while it has a price.
 */
export function phraseUpgradeTag(
	refusal: Refusal | null,
	upgrade: "trough" | "animals",
): string | null {
	if (refusal?.kind === "locked" && refusal.level !== null) return `Level ${String(refusal.level)}`;

	if (refusal?.kind === "maxed") return upgrade === "trough" ? "Largest" : "Full pen";

	return null;
}

/** What rises off the pen as an upgrade lands (#1527): "Holds 5 portions" or "+1 chicken". */
export function phrasePenUpgraded(pen: string, upgrade: "trough" | "animals", now: number): string {
	return upgrade === "trough" ? `Holds ${formatPortions(now)}` : `+1 ${nameAnimal(pen, 1)}`;
}

/** How many animals a pen has, read aloud in its panel (#1527): "The pen has 4 chickens." */
export function phrasePenSize(pen: string, animals: number): string {
	return `The pen has ${formatCount(animals)} ${nameAnimal(pen, animals)}.`;
}

/** A trough's size, read aloud in the pen's panel (#1241): "The trough holds 2 portions of feed." */
export function phraseTroughSize(portions: number): string {
	return `The trough holds ${formatPortions(portions)} of feed.`;
}

/**
 * A chain stop's name for assistive tech (#1263): "Wheat: 8. Need 2.", "Chicken feed: 3. Feed!", or
 * the facility's "Feed mill: Make feed. Go to the feed mill." (`picture` is the stop's good or
 * facility, `count` null on the facility).
 */
export function phraseChainName(picture: string, count: number | null, label: string): string {
	if (count === null) {
		const facility = nameFacilityOrPen(picture);
		const state = label === facility ? "" : `: ${label}`;
		return `${facility}${state}. Go to the ${facility.toLowerCase()}.`;
	}

	const good = capitalise(nameGood(picture, 2));
	const said = `${good}: ${formatCount(count)}.`;
	if (label === good) return said;

	return /[.!?]$/.test(label) ? `${said} ${label}` : `${said} ${label}.`;
}

/** The pen panel's one red when short of feed (#1056), as `phraseMillCall` names it. */
export type MillCall =
	| { readonly kind: "buy" | "make"; readonly facility: string; readonly good: string }
	| { readonly kind: "coming"; readonly amount: number; readonly ms: number }
	| { readonly kind: "ready"; readonly amount: number; readonly facility: string };

/**
 * "Buy the feed mill", "Make chicken feed", "2 ready in 46 s" or "2 ready at the feed mill" (#1056).
 */
export function phraseMillCall(call: MillCall): string {
	switch (call.kind) {
		case "buy":
			return `Buy the ${nameFacilityOrPen(call.facility).toLowerCase()}`;
		case "make":
			return `Make ${nameGood(call.good, 2)}`;
		case "coming":
			return `${formatCount(call.amount)} ready in ${formatTimeLeft(call.ms)}`;
		case "ready":
			return `${formatCount(call.amount)} ready at the ${nameFacilityOrPen(call.facility).toLowerCase()}`;
	}
}

/** What the live region says as a feed lands: "Chicken 2 is fed." (#1263). */
export function phraseAnimalFed(pen: string, slot: number): string {
	return `${capitalise(nameAnimal(pen, 1))} ${String(slot + 1)} is fed.`;
}

/** What the onboarding tag points at: a step, or the open crop bubbles while one plants (#1439). */
export type HintPlace = HintStep | "bubbles";

/**
 * The onboarding tag's words (#1294's Resolution). `msLeft` is how long the crop it hangs under has
 * left, or the mill's feed, which only `wait` and `cook` show: "Ready in 1 min 53 s".
 */
export function phraseHint(place: HintPlace, msLeft = 0): string {
	if (place === "wait") return `Ready in ${formatTimeLeft(msLeft)}`;

	return place === "cook" ? `Feed ready in ${formatTimeLeft(msLeft)}` : hintTags[place];
}

/** The small line under the tag's countdown (#1294's Resolution). */
export const hintWaitNote = "It grows while you're away too";

/** What a screen reader hears once as a hint starts, with no countdown (#1294's Resolution). */
export function phraseHintStatus(place: HintPlace): string {
	return hintStatuses[place];
}

/** Words joined as a sentence lists them: "a, b and c" (British English, no serial comma). */
export function joinWords(words: readonly string[]): string {
	return listFormat.format(words);
}

/** The text with its first letter in upper case, for a name at the start of a sentence. */
export function capitalise(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

const pluralRules = new Intl.PluralRules("en-GB");
const listFormat = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** The current content's goods (`currentContent`), one and many, in the slice's production order. */
const goodNames = {
	wheat: { one: "wheat", other: "wheat" },
	corn: { one: "corn", other: "corn" },
	strawberries: { one: "strawberry", other: "strawberries" },
	chickenFeed: { one: "chicken feed", other: "chicken feed" },
	cowFeed: { one: "cow feed", other: "cow feed" },
	egg: { one: "egg", other: "eggs" },
	milk: { one: "milk", other: "milk" },
	bread: { one: "bread", other: "bread" },
	cookies: { one: "cookies", other: "cookies" },
	strawberryCake: { one: "strawberry cake", other: "strawberry cakes" },
	cream: { one: "cream", other: "cream" },
	butter: { one: "butter", other: "butter" },
	cheese: { one: "cheese", other: "cheese" },
} as const satisfies Record<string, { readonly one: string; readonly other: string }>;

const goodOrder: readonly string[] = Object.keys(goodNames);

/** The current content's facilities and pens (`currentContent`), by id. */
const facilityAndPenNames = {
	feedMill: "Feed mill",
	bakery: "Bakery",
	dairy: "Dairy",
	chickenPen: "Chicken pen",
	cowPen: "Cow pen",
} as const satisfies Record<string, string>;

/** The current content's pens' animals (`currentContent`), by pen id (#859). */
const animalNames = {
	chickenPen: { one: "chicken", other: "chickens" },
	cowPen: { one: "cow", other: "cows" },
} as const satisfies Record<string, { readonly one: string; readonly other: string }>;

/** What the current content's pens' animals do while they produce (#1056), by pen id. */
const penWords = {
	chickenPen: { doing: "laying" },
	cowPen: { doing: "making milk" },
} as const satisfies Record<string, { readonly doing: string }>;

const addOnNames = {
	loop: "Loop",
	collector: "Auto Collect",
} as const satisfies Record<AddOn, string>;

/** The refusals that carry no numbers, one line each. */
const refusalLines = {
	bought: "Already bought.",
	notBought: "Not bought yet.",
	off: "Switched off.",
	maxed: "No more to buy.",
	nothingToCollect: "Nothing to collect yet.",
	notEmpty: "The plot isn't empty.",
	notReady: "Not ready to harvest yet.",
	noOrder: "No order here yet.",
	unknown: "That can't be done right now.",
} as const satisfies Record<Exclude<Refusal["kind"], WithData>, string>;

type WithData = "locked" | "coins" | "goods" | "room" | "full" | "order" | "tier";

/** "Needs 1 chicken feed from the feed mill.": where a good comes from, read from content. */
function phraseShortGood(good: string, short: number): string {
	const needs = `Needs ${formatCount(short)} ${nameGood(good, short)}`;
	const source = findSource(good);
	return source === null ? `${needs}.` : `${needs} from ${source}.`;
}

/** Where `good` is made: a plot for a crop, else the facility or pen that makes it; null if none. */
function findSource(good: string): string | null {
	if (Object.hasOwn(currentContent.crops, good)) return "a plot";

	const maker =
		currentContent.facilities.find((facility) =>
			Object.values(facility.recipes).some((recipe: Recipe) => recipe.output.good === good),
		) ?? currentContent.pens.find((pen) => pen.product === good);
	return maker === undefined ? null : `the ${nameFacilityOrPen(maker.id).toLowerCase()}`;
}

/** What a tap on the map does short of feed (#1371): "open the chicken pen". */
function phraseOpenPen(pen: string): string {
	return `open the ${nameFacilityOrPen(pen).toLowerCase()}`;
}

function findPenWords(pen: string): { readonly doing: string } {
	const words: Readonly<Record<string, { readonly doing: string }>> = penWords;
	return words[pen] ?? { doing: "producing" };
}

function findPenProduct(pen: string): string {
	return currentContent.pens.find((each) => each.id === pen)?.product ?? "goods";
}

function findPenFeed(pen: string): string {
	return currentContent.pens.find((each) => each.id === pen)?.feed ?? "feed";
}

function formatPortions(count: number): string {
	return `${formatCount(count)} ${count === 1 ? "portion" : "portions"}`;
}

function formatCount(count: number): string {
	return count.toLocaleString("en-GB");
}

function isNamed(good: string): good is keyof typeof goodNames {
	return Object.hasOwn(goodNames, good);
}

function rankGood(id: string): number {
	const index = goodOrder.indexOf(id);
	return index === -1 ? goodOrder.length : index;
}

const hintTags = {
	plant: "Tap a plot to plant wheat",
	bubbles: "Tap the wheat to plant it, or drag it across the field",
	more: "Plant the other plots too",
	harvest: "Ripe! Tap it, or swipe across the field",
	deliver: "You can deliver an order",
	buy: "Buy your first building",
	make: "Make chicken feed here",
	buyPen: "Now buy the chicken pen",
	collect: "The feed is ready. Collect it",
	feed: "Tap a chicken to feed it, or drag the feed across them",
} as const satisfies Record<Exclude<HintPlace, "wait" | "cook">, string>;

/** The toast that ends the onboarding hints (admin, 22 Dec 2026, #1439). */
export const introductionDone =
	"You've finished the introduction. Keep playing to take care of your farm.";

const hintStatuses = {
	plant: "Plant some wheat. Tap an empty plot.",
	bubbles: "Plant some wheat. Tap the wheat, or drag it across the plots.",
	more: "Plant the other plots. Orders ask for several wheat.",
	wait: "Your wheat is growing. It grows while you're away too.",
	harvest: "Harvest your wheat. Tap a ripe plot, or swipe across them.",
	deliver: "Deliver an order. Open Orders and pick a ready one.",
	buy: "Buy your first building.",
	make: "Make chicken feed. Open the feed mill.",
	buyPen: "Buy the chicken pen.",
	cook: "The mill is making your chicken feed.",
	collect: "Your chicken feed is ready. Collect it from the feed mill.",
	feed: "Feed your chickens. Tap a hungry one, or drag the feed across them.",
} as const satisfies Record<HintPlace, string>;

const millLabels = {
	idle: "Feed mill",
	make: "Make feed",
	buy: "Buy the mill",
} as const satisfies Record<"idle" | "make" | "buy", string>;
