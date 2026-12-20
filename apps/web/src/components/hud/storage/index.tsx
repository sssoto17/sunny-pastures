import { useMemo, useState, type Ref } from "react";

import {
	currentContent,
	findNextStorageUpgrade,
	type Action,
	type StoreId,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { Sprite } from "@/client/sprites";
import { selectCoins, selectLevel, selectStorage, type FarmStorage } from "@/client/store";
import { useFarm, useFarmPlay, useProvidedFarm } from "@/client/store/context";
import {
	Button,
	Coin,
	GoodPicture,
	Reason,
	RisingGoods,
	SheetDialog,
	TileButton,
	useOpenState,
	type OpenState,
} from "@/components/ui";
import { listGoods, phraseRefusal } from "@/components/words";

import { StoreCards } from "./cards";
import { findFirstPick, findOffer, listGrid, listStoreCards, type StoragePick } from "./view";

type StoredGoods = FarmStorage["silo"];

export interface StorageProps {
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
 * The Storage button, a barn on a HUD tile, and the dialog it opens (#1265, decided in #1146, C1):
 * the order board's frame over the map, which never moves, with the barn's and the silo's cards on
 * top, every good in one grid, and the details of what is picked, a good or a store, beside the
 * grid on a wider screen and under it on a phone. A store's details hold its upgrade, which asks
 * in place. Pattern: master and detail in one sheet, the store cards picked like goods. Rejected:
 * a tab per store (#911), which hid one store's fill behind the other, and an upgrade button on
 * each card (#1146, C2), which put two buttons where the player only reads.
 */
export function StorageButton({ open, tileRef, landed }: StorageProps) {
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
			{/* The sheet closes at once, as SheetDialog does for the order board (#1146's choice). */}
			<SheetDialog
				title="Storage"
				subtitle={null}
				picture={<Sprite id="barnBuilding" alt="" />}
				isOpen={isOpen}
				onOpenChange={onOpenChange}
			>
				<StorageSheet />
			</SheetDialog>
		</>
	);
}

/**
 * The sheet's content, mounted while it is open, so each opening starts on the first good again.
 * It reads the predicted farm, so an upgrade shows at once and rolls back if the server refuses
 * (MUST-12).
 */
function StorageSheet() {
	const view = useSheetView();
	return view === null ? null : <SheetBody view={view} />;
}

type SheetView = NonNullable<ReturnType<typeof useSheetView>>;

/** The slices the sheet shows, each read through its selector, and what the view derives from them. */
function useSheetView() {
	const store = useProvidedFarm();
	const storage = useFarm(selectStorage);
	const level = useFarm(selectLevel);
	const coins = useFarm(selectCoins);
	// The sim's dry runs read the farm, but their answer turns only on the slices they read: the
	// coins, the Level and the stores' capacities. So they run when those change, never on the
	// clock's tick, which renews the farm each second (code-style, "Memoise selectors on farm
	// slices"; #1265 review).
	const offers = useMemo(() => {
		const farm = store?.getState().predicted ?? null;
		if (farm === null || coins === null) return null;

		return { barn: findOffer(farm, "barn"), silo: findOffer(farm, "silo") };
	}, [store, coins, level, storage]);
	const grid = useMemo(
		() => (storage === null || level === null ? [] : listGrid(storage, level)),
		[storage, level],
	);
	const cards = useMemo(
		() => (storage === null || offers === null ? [] : listStoreCards(storage, offers)),
		[storage, offers],
	);
	if (storage === null || level === null || offers === null) return null;

	return { storage, level, coins: coins ?? 0, offers, grid, cards };
}

/** The sheet's content once the farm is there: the pick and what it shows. */
function SheetBody({ view }: { readonly view: SheetView }) {
	const { storage, grid, cards } = view;
	// The first good the farm holds, picked once as the sheet opens, so goods landing while it is
	// open don't move the details (#1265 review).
	const [pick, setPick] = useState<StoragePick>(() => findFirstPick(grid));
	const handlePick = (next: StoragePick) => {
		setPick(next);
	};

	return (
		<div className="@container grid gap-3">
			<StoreCards cards={cards} pick={pick} onPick={handlePick} />
			{/* Each store's upgrade (#866) stays under its card until the store's details hold it. */}
			<div className="grid grid-cols-2 gap-2 @xl:gap-6">
				{cards.map((card) => (
					<StoreUpgrade key={card.id} id={card.id} label={card.name} />
				))}
			</div>
			<div className="grid items-start gap-3 @xl:grid-cols-5">
				{/* Each store's goods keep a list of their own until one grid holds every good. */}
				<div className="grid gap-3 @xl:col-span-3">
					{cards.map((card) => (
						<GoodsGrid key={card.id} label={card.name} stored={storage[card.id]} />
					))}
				</div>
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
