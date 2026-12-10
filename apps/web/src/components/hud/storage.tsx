import { Package } from "lucide-react";

import { spriteManifest, spriteUrl, type SpriteId } from "@/client/sprites";
import type { FarmStorage } from "@/client/store";
import { Meter, TabbedDialog, TileButton, useOpenState, type OpenState } from "@/components/ui";

import { listGoods } from "./goods";

type StoredGoods = FarmStorage["silo"];
type StoreId = "barn" | "silo";

/**
 * The stores in tab order: the barn first, since the button is the barn and opens on it (#911).
 * The labels are the glossary's names (GLOSSARY.md, "Barn", "Silo").
 */
const stores = [
	{ id: "barn", label: "Barn" },
	{ id: "silo", label: "Silo" },
] as const satisfies readonly { id: StoreId; label: string }[];

export interface StorageProps {
	readonly storage: FarmStorage;
	/** Shared with the map's barn, which opens the same dialog (#950); the button's own if left out. */
	readonly open?: OpenState;
}

/**
 * The Storage button, a barn on a HUD tile, and the dialog it opens (#911): a folder tab per store,
 * each with a grid of what it holds and a sidebar with how full it is. The sidebar is where the
 * store's level and upgrade button go with #866. Pattern: a modal over the map, as the order board
 * is, since the player reads it rather than acting on the farm behind it.
 */
export function StorageButton({ storage, open }: StorageProps) {
	const { isOpen, onOpenChange } = useOpenState(open);

	function handleOpen() {
		onOpenChange(true);
	}

	return (
		<>
			<TileButton
				label="Storage"
				icon={<img src={spriteUrl("barn")} alt="" className="size-11" />}
				onPress={handleOpen}
			/>
			<TabbedDialog
				title="Storage"
				tabsLabel="Stores"
				defaultTab="barn"
				isOpen={isOpen}
				onOpenChange={onOpenChange}
				tabs={stores.map((store) => ({
					id: store.id,
					label: store.label,
					icon: <img src={spriteUrl(store.id)} alt="" className="size-8" />,
					content: <StorePanel id={store.id} label={store.label} stored={storage[store.id]} />,
				}))}
			/>
		</>
	);
}

interface StorePanelProps {
	readonly id: StoreId;
	readonly label: string;
	readonly stored: StoredGoods;
}

/**
 * One store: its goods as a grid, and a sidebar the sheet's full height on the right (a band
 * across the top on a phone) with its picture and how full it is.
 */
function StorePanel({ id, label, stored }: StorePanelProps) {
	return (
		<div className="grid min-h-full sm:grid-cols-[minmax(0,1fr)_12rem]">
			<aside
				aria-label={`${label} room`}
				className="grid content-center items-center gap-4 bg-inset p-5 max-sm:grid-cols-[auto_minmax(0,1fr)] sm:order-last sm:justify-items-center"
			>
				<img src={spriteUrl(id)} alt="" className="size-12 sm:size-20" />
				<div className="w-full">
					<Meter
						label={label}
						value={stored.used}
						max={stored.capacity}
						valueLabel={`${String(stored.used)} of ${String(stored.capacity)}`}
					/>
				</div>
			</aside>
			<div className="p-5">
				<GoodsGrid label={label} stored={stored} />
			</div>
		</div>
	);
}

interface GoodsGridProps {
	readonly label: string;
	readonly stored: StoredGoods;
}

/** What a store holds, a tile per good with its picture, name and count, in production order. */
function GoodsGrid({ label, stored }: GoodsGridProps) {
	const goods = listGoods(stored.goods);
	return (
		<ul
			aria-label={label}
			className="grid min-h-40 grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] content-start gap-2"
		>
			{goods.length === 0 && (
				<li className="col-span-full grid min-h-40 place-items-center rounded-lg border-2 border-dashed border-inset text-muted">
					Empty
				</li>
			)}
			{goods.map((good) => (
				<li
					key={good.id}
					className="relative grid justify-items-center gap-1 rounded-lg bg-inset px-1 pt-3 pb-2 text-center"
				>
					<GoodPicture id={good.id} />
					<span className="text-xs leading-tight font-bold">{good.name}</span>
					<span className="sr-only">: </span>
					{/* The × is drawn, not text, so the item reads "Eggs: 9". */}
					<span className="absolute top-1 right-1.5 text-sm font-bold tabular-nums before:content-['×']">
						{good.count}
					</span>
				</li>
			))}
		</ul>
	);
}

interface GoodPictureProps {
	readonly id: string;
	/** 32, 40 or 48 px. @default "md" */
	readonly size?: "xs" | "sm" | "md";
}

/**
 * A good's sprite, or a parcel for a good with no sprite yet, so new content still shows. Hidden
 * from assistive tech: the good's name is always text beside it. The order board shows it too (#914).
 */
export function GoodPicture({ id, size = "md" }: GoodPictureProps) {
	const box = goodPictureSizes[size];
	if (!isSpriteId(id)) return <Package aria-hidden className={`${box} p-1.5 text-muted`} />;

	return <img src={spriteUrl(id)} alt="" className={box} />;
}

const goodPictureSizes = { xs: "size-8", sm: "size-10", md: "size-12" } as const satisfies Record<
	NonNullable<GoodPictureProps["size"]>,
	string
>;

function isSpriteId(id: string): id is SpriteId {
	return Object.hasOwn(spriteManifest, id);
}
