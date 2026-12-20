import type { Ref } from "react";

import { Sprite } from "@/client/sprites";
import { Meter, PickTile, UpgradeMark } from "@/components/ui";

import type { StoragePick, StoreCard } from "./view";

export interface StoreCardsProps {
	readonly cards: readonly StoreCard[];
	readonly pick: StoragePick;
	readonly onPick: (pick: StoragePick) => void;
	readonly ref?: Ref<HTMLUListElement>;
}

/**
 * The barn's and the silo's cards side by side (#1146): picture, name, "n / cap" and the meter,
 * which warns as the store fills, with the UpgradeMark on the corner. Each is picked like a good,
 * and its name says its fill and upgrade, so colour is never the only signal.
 */
export function StoreCards({ cards, pick, onPick, ref }: StoreCardsProps) {
	return (
		<ul ref={ref} aria-label="Stores" className="grid grid-cols-2 gap-2 @xl:gap-6">
			{cards.map((card) => {
				const isPicked = pick.kind === "store" && pick.id === card.id;
				return (
					<li key={card.id} className="grid">
						<PickTile
							layout="card"
							label={card.label}
							isPicked={isPicked}
							corner={<UpgradeMark state={card.mark} />}
							onPress={() => {
								onPick({ kind: "store", id: card.id });
							}}
						>
							<span className="flex items-center gap-2 @xl:gap-3">
								<Sprite
									id={card.id}
									alt=""
									className="size-7 shrink-0 object-contain @xs:size-9 @xl:size-12"
								/>
								<span className="min-w-0 flex-1">
									{/* Picked, the card is linen, so its track stays oatmeal; else it is linen (#1264). */}
									<Meter
										label={card.name}
										value={card.used}
										max={card.capacity}
										valueLabel={card.value}
										warn
										grows
										surface={isPicked ? "card" : "inset"}
									/>
								</span>
							</span>
						</PickTile>
					</li>
				);
			})}
		</ul>
	);
}
