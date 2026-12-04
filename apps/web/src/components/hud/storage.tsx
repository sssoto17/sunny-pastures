import type { FarmStorage } from "@/client/store";
import { Button, Meter, Popover } from "@/components/ui";

import { listGoods } from "./goods";

type StoredGoods = FarmStorage["silo"];

export interface StorageProps {
	readonly storage: FarmStorage;
}

/** The silo's and the barn's fill as meters, side by side. */
export function StorageMeters({ storage }: StorageProps) {
	return (
		<div className="grid grid-cols-2 gap-3">
			<FillMeter label="Silo" stored={storage.silo} />
			<FillMeter label="Barn" stored={storage.barn} />
		</div>
	);
}

/** The Storage button, whose popover lists what the silo and the barn hold. */
export function StorageButton({ storage }: StorageProps) {
	return (
		<Popover trigger={<Button>Storage</Button>} label="Storage">
			<GoodsList label="Silo" stored={storage.silo} />
			<GoodsList label="Barn" stored={storage.barn} />
		</Popover>
	);
}

interface StoredProps {
	readonly label: string;
	readonly stored: StoredGoods;
}

function FillMeter({ label, stored }: StoredProps) {
	return (
		<Meter
			label={label}
			value={stored.used}
			max={stored.capacity}
			valueLabel={`${String(stored.used)} of ${String(stored.capacity)}`}
		/>
	);
}

function GoodsList({ label, stored }: StoredProps) {
	const goods = listGoods(stored.goods);
	return (
		<div className="grid gap-1">
			<h2 className="text-lg">{label}</h2>
			<ul aria-label={label} className="grid gap-0.5 text-sm tabular-nums">
				{goods.length === 0 && <li className="text-muted">Empty</li>}
				{goods.map((good) => (
					<li key={good.id}>
						{good.name}: {good.count}
					</li>
				))}
			</ul>
		</div>
	);
}
