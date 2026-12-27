import { GoodPicture } from "./goodPicture";
import { RisingWords } from "./risingWords";

export interface RisingGoodsProps {
	/** The good ids of the pieces that arrived, one per piece, in the order they came. */
	readonly goods: readonly string[];
}

/**
 * What a collect added, rising off the board (#1133, admin 14 Dec 2026): each good's picture, then
 * "+n", with no goods name. The plain RisingWords' look, so it is decoration too: the caller
 * announces the words ("Collected 2 wheat.") in its own live region. Pattern: a composition of two
 * atoms, so the lot and the Storage tile show goods the same way. Rejected: words built by each
 * caller, which named the good ("+2 wheat") and read badly on the art.
 */
export function RisingGoods({ goods }: RisingGoodsProps) {
	return (
		<RisingWords>
			{countPieces(goods).map(([id, count]) => (
				<span key={id} className="inline-flex items-center gap-1">
					<GoodPicture id={id} size="xs" />+{count}
				</span>
			))}
		</RisingWords>
	);
}

/** The pieces counted by good, in the order each good first appears. */
function countPieces(goods: readonly string[]): readonly (readonly [string, number])[] {
	const counts = new Map<string, number>();
	for (const id of goods) counts.set(id, (counts.get(id) ?? 0) + 1);
	return [...counts];
}
