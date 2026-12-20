import { Sprite } from "@/client/sprites";
import { GoodPicture, PickTile } from "@/components/ui";

import type { GridGood, StoragePick } from "./view";

export interface GoodsGridProps {
	readonly goods: readonly GridGood[];
	readonly pick: StoragePick;
	readonly onPick: (pick: StoragePick) => void;
}

/**
 * Every good in one grid on the oatmeal well (#1146): its picture, its count, and the picture of
 * the store that keeps it in the corner. A good the farm has none of is faded with 0. Five across,
 * so a phone's tiles stay above 44 px.
 */
export function GoodsGrid({ goods, pick, onPick }: GoodsGridProps) {
	return (
		<ul aria-label="Goods" className="grid grid-cols-5 gap-1.5 @xl:gap-2">
			{goods.map((good) => (
				<li key={good.id} className="grid">
					<PickTile
						label={good.label}
						isPicked={pick.kind === "good" && pick.id === good.id}
						isFaded={good.count === 0}
						corner={<Sprite id={good.store} alt="" />}
						onPress={() => {
							onPick({ kind: "good", id: good.id });
						}}
					>
						<GoodPicture id={good.id} size="sm" />
						<span className="text-sm leading-tight font-extrabold tabular-nums">{good.count}</span>
					</PickTile>
				</li>
			))}
		</ul>
	);
}
