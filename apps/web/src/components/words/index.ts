// The one owner of player-facing phrasing (#1002, Q4; ADR-0005): names of goods and crops, their
// plurals, list joining and time left. Content holds ids only, so the names are copy and live here,
// not in the rules package (GLOSSARY.md, "Goods").
// Pattern: a shared kernel by concept (ADR-0005, section 3). Rejected: names in sim content (copy
// in the rules package), a `utils/` drawer, a copy per feature (three good-name tables drifted).

/** A good's (or crop's) name for `count` of it, in lower case; an id with no name reads as itself. */
export function nameGood(good: string, count: number): string {
	if (!isNamed(good)) return good;

	return goodNames[good][pluralRules.select(count) === "one" ? "one" : "other"];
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

function isNamed(good: string): good is keyof typeof goodNames {
	return Object.hasOwn(goodNames, good);
}
