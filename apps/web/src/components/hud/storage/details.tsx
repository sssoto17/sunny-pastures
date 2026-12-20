import { Sprite } from "@/client/sprites";
import { Details, GoodPicture, Note } from "@/components/ui";
import { upgradeWords } from "@/components/words";

import type { GoodDetails, StoreDetails } from "./view";

/** A good's details (#1146): where it comes from, what it makes or feeds, and what orders ask. */
export function GoodDetailsPanel({ details }: { readonly details: GoodDetails }) {
	const { id, name, count, origin, feeds, makes, orders } = details;
	return (
		<Details
			label={name}
			picture={<GoodPicture id={id} />}
			title={name}
			value={`×${String(count)}`}
			subtitle={origin}
			facts={[
				...(feeds === null ? [] : [{ term: "Feeds", detail: feeds }]),
				...(makes.length === 0
					? []
					: [
							{
								term: "Makes",
								detail: null,
								pictures: makes.map((made) => ({
									key: made.id,
									picture: <GoodPicture id={made.id} size="xs" />,
									name: made.name,
								})),
							},
						]),
				{
					term: "Orders",
					detail:
						orders.tone === "none" ? orders.words : <Note tone={orders.tone}>{orders.words}</Note>,
				},
			]}
		/>
	);
}

export interface StoreDetailsPanelProps {
	readonly details: StoreDetails;
}

/**
 * A store's details (#1146, C1): its fill, what lands there and one wide Upgrade with its price,
 * the capacity it reaches 6 px under it; or why it can't be bought, or that it is fully upgraded.
 * Upgrade asks in place. Whether it can be bought, and why not, is the sim's (MUST-12).
 */
export function StoreDetailsPanel({ details }: StoreDetailsPanelProps) {
	const { id, name, value, contents, offer } = details;
	return (
		<Details
			label={name}
			picture={<Sprite id={id} alt="" />}
			title={name}
			value={value}
			subtitle={contents}
		>
			{offer.kind === "max" && <Note tone="done">{upgradeWords.doneLine}</Note>}
		</Details>
	);
}
