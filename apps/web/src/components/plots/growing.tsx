import { Clock } from "lucide-react";

import { currentContent } from "@sunny-pastures/sim";

import { selectPlot } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { Badge, GoodPicture, Meter } from "@/components/ui";
import { formatTimeLeft } from "@/components/words";

import { nameCrop } from "./view";

/** The crops by id, as a record a plot's crop id can index. */
const cropTable: Readonly<Record<string, { readonly growSeconds: number } | undefined>> =
	currentContent.crops;

interface GrowingProps {
	readonly index: number;
}

/** How long the plot's crop has left, in ms, from the store's clock; null unless it grows. */
function useTimeLeft(index: number): { crop: string; left: number; total: number } | null {
	const plot = useFarm(selectPlot(index));
	const now = useFarm((s) => s.now);
	if (plot?.status !== "growing") return null;

	const total = (cropTable[plot.crop]?.growSeconds ?? 0) * 1000;
	return { crop: plot.crop, left: Math.max(0, plot.readyAt - now), total };
}

/**
 * A growing plot's popover (#1091): the crop's picture and name, and a Meter that fills as it
 * grows, "ready in 1 min 10 s". A clock leaf: only it reads `now`.
 */
export function GrowingStatus({ index }: GrowingProps) {
	const growing = useTimeLeft(index);
	if (growing === null) return null;

	const { crop, left, total } = growing;
	return (
		<div className="flex items-center gap-3">
			<GoodPicture id={crop} size="md" />
			<div className="min-w-40 grow">
				<Meter
					label={nameCrop(crop)}
					value={total - left}
					max={total}
					valueLabel={`ready in ${formatTimeLeft(left)}`}
				/>
			</div>
		</div>
	);
}

/**
 * The time pill over a growing plot (#1091): the clock and the time left, shown only while the
 * pointer is over the plot; the map shows only the crop's stage. Decoration: the popover says it in
 * words, so it is hidden from assistive tech.
 */
export function TimePill({ index }: GrowingProps) {
	const growing = useTimeLeft(index);
	if (growing === null) return null;

	return (
		<span
			aria-hidden
			className="pointer-events-none absolute top-0 left-1/2 hidden -translate-1/2 whitespace-nowrap group-hover:block"
		>
			<Badge isLifted>
				<span className="inline-flex items-center gap-1">
					<Clock aria-hidden size={14} />
					{formatTimeLeft(growing.left)}
				</span>
			</Badge>
		</span>
	);
}
