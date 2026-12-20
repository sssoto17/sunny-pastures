import type { Ref } from "react";

import { currentContent, findNextStorageUpgrade, type Action } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { Sprite } from "@/client/sprites";
import type { FarmStorage } from "@/client/store";
import { useFarmPlay } from "@/client/store/context";
import {
	Button,
	Coin,
	GoodPicture,
	Meter,
	Reason,
	RisingGoods,
	TabbedDialog,
	TileButton,
	useOpenState,
	type OpenState,
} from "@/components/ui";
import { listGoods, phraseRefusal } from "@/components/words";

type StoredGoods = FarmStorage["silo"];
type StoreId = "barn" | "silo";

/**
 * The stores in tab order: the barn first, since the button is the barn (#911); the dialog opens
 * on the first that holds goods (#1052).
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
	/** The tile's element, where collected goods fly to (#1054). */
	readonly tileRef?: Ref<HTMLButtonElement>;
	/** Goods that landed on the tile: each landing bumps it and shows each good's picture and "+n". */
	readonly landed?: Landed;
}

/** How many times goods have landed on Storage, and what the last landing brought. */
export interface Landed {
	readonly count: number;
	/** One good id per piece that landed last. */
	readonly goods: readonly string[];
}

/**
 * The Storage button, a barn on a HUD tile, and the dialog it opens (#911): a folder tab per store,
 * each with a grid of what it holds and a sidebar with how full it is and its next upgrade (#866).
 * Pattern: a modal over the map, as the order board is, since the player reads it rather than
 * acting on the farm behind it.
 */
export function StorageButton({ storage, open, tileRef, landed }: StorageProps) {
	const { isOpen, onOpenChange } = useOpenState(open);

	function handleOpen() {
		onOpenChange(true);
	}

	return (
		<>
			<span className="relative">
				<TileButton
					label="Storage"
					icon={<Sprite id="barn" alt="" className="size-11" />}
					onPress={handleOpen}
					bump={landed?.count ?? 0}
					{...(tileRef === undefined ? {} : { ref: tileRef })}
				/>
				{landed !== undefined && landed.count > 0 && (
					// Above the tile in the bottom row, and beside it, toward the map, in a phone's rail at
					// the screen's right edge, so the pictures cross no edge (#1054, #1133, #1177).
					<span className="absolute bottom-full left-0 phone:top-2 phone:right-full phone:bottom-auto phone:left-auto phone:mr-1.5">
						<RisingGoods key={landed.count} goods={landed.goods} />
					</span>
				)}
			</span>
			<TabbedDialog
				title="Storage"
				tabsLabel="Stores"
				defaultTab={findFirstFilled(storage)}
				isOpen={isOpen}
				onOpenChange={onOpenChange}
				tabs={stores.map((store) => ({
					id: store.id,
					label: store.label,
					icon: <Sprite id={store.id} alt="" className="size-8" />,
					content: <StorePanel id={store.id} label={store.label} stored={storage[store.id]} />,
				}))}
			/>
		</>
	);
}

/** The first store in tab order that holds goods, so it opens on them; the barn when both are empty (#1052). */
function findFirstFilled(storage: FarmStorage): StoreId {
	return stores.find((store) => storage[store.id].used > 0)?.id ?? "barn";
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
				<Sprite id={id} alt="" className="size-12 sm:size-20" />
				<div className="w-full">
					<Meter
						label={label}
						value={stored.used}
						max={stored.capacity}
						valueLabel={`${String(stored.used)} of ${String(stored.capacity)}`}
						warn
						surface="inset"
					/>
				</div>
				<StoreUpgrade id={id} label={label} />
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

interface StoreUpgradeProps {
	readonly id: StoreId;
	readonly label: string;
}

/**
 * The store's next upgrade step, a secondary button with its price (MUST-06.4; #866). As in the pen
 * popover, whether it is off is a dry run of the same action on the shared sim, so the reason is
 * the sim's (MUST-12), and the price is the sim's `findNextStorageUpgrade`, the lookup it charges by.
 */
function StoreUpgrade({ id, label }: StoreUpgradeProps) {
	const { farm, isReconnecting, act } = useFarmPlay();
	if (farm === null) return null;

	const action: Action = { type: "upgradeStorage", store: id };
	const tried = checkAction(farm, action);
	const next = findNextStorageUpgrade(farm, id, currentContent[id]);
	const offer = `Larger ${label.toLowerCase()}`;

	function handleUpgrade() {
		act(action);
	}

	return (
		<div className="grid w-full gap-2 max-sm:col-span-2">
			<Button variant="secondary" isDisabled={!tried.ok || isReconnecting} onPress={handleUpgrade}>
				{next === null ? (
					offer
				) : (
					<>
						{offer}, <Coin size="sm" /> {String(next.price)} coins
					</>
				)}
			</Button>
			{!tried.ok && <Reason>{phraseRefusal(tried.refusal)}</Reason>}
		</div>
	);
}
