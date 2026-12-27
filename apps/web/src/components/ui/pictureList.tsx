import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

export interface PictureListItem {
	readonly key: string;
	/** A picture, 44 × 40 px, hidden from assistive tech: the name says what it is. */
	readonly picture: ReactNode;
	readonly name: string;
}

export interface PictureListProps {
	readonly items: readonly PictureListItem[];
}

/**
 * A row of pictures, each named under it in small bold type, sharing the row's width evenly
 * (#1132's Resolution: the XP card's unlocks and ways to earn XP; #1177). Pattern: a
 * presentational atom, a list for assistive tech.
 */
export function PictureList({ items }: PictureListProps) {
	const styles = pictureList();
	return (
		<ul className={styles.root()}>
			{items.map((item) => (
				<li key={item.key} className={styles.item()}>
					<span aria-hidden className={styles.picture()}>
						{item.picture}
					</span>
					{item.name}
				</li>
			))}
		</ul>
	);
}

const pictureList = tv({
	slots: {
		root: "grid auto-cols-[minmax(0,1fr)] grid-flow-col gap-1",
		item: "grid content-start justify-items-center gap-0.5 text-center text-[12px] leading-tight font-semibold",
		picture:
			// One row of the box's height: an auto row grows to a tall picture, over the name under it.
			"grid h-10 w-11 grid-rows-1 place-items-center [&>*]:max-h-full [&>*]:max-w-full [&>img]:object-contain",
	},
});
