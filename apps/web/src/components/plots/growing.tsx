import { Clock } from "lucide-react";
import type { ReactElement } from "react";

import { currentContent, growMsOf, type Crop } from "@sunny-pastures/sim";

import { selectLevel, selectPlot } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { Badge, GoodPicture, Meter, Popover } from "@/components/ui";
import { formatTimeLeft } from "@/components/words";

import { nameCrop } from "./view";

/** The crops by id, as a record a plot's crop id can index. */
const cropTable: Readonly<Record<string, Crop | undefined>> = currentContent.crops;

interface GrowingProps {
	readonly index: number;
}

/** How long the plot's crop has left, in ms, from the store's clock; null unless it grows. */
function useTimeLeft(index: number): { crop: string; left: number; total: number } | null {
	const plot = useFarm(selectPlot(index));
	const now = useFarm((s) => s.now);
	const level = useFarm(selectLevel);
	if (plot?.status !== "growing") return null;

	const crop = cropTable[plot.crop];
	const total = crop === undefined ? 0 : growMsOf(crop, level ?? 1);
	const left = Math.max(0, plot.readyAt - now);
	// A crop planted before the quick first wheat (#1439) can have more left than it takes now.
	return { crop: plot.crop, left, total: Math.max(total, left) };
}

interface GrowingPopoverProps extends GrowingProps {
	/** The lot's label ("Plot 1"). */
	readonly label: string;
	/** The lot's `SpriteButton`, which opens it. */
	readonly trigger: ReactElement;
	readonly onOpenChange: (isOpen: boolean) => void;
}

/**
 * A growing plot's popover: only its status, with no heading and no ×, as the crop strip (#1139),
 * since the plot just tapped needs no name on screen; it closes on a press outside it or Escape. Its
 * accessible name says what it shows, "Wheat on plot 1" (#1290, admin 20 Dec 2026).
 */
export function GrowingPopover({ index, label, trigger, onOpenChange }: GrowingPopoverProps) {
	const plot = useFarm(selectPlot(index));
	const crop = plot?.status === "growing" ? `${nameCrop(plot.crop)} on ` : "";
	return (
		<Popover
			trigger={trigger}
			title={`${crop}${label.toLowerCase()}`}
			placement="top"
			isHeadingHidden
			onOpenChange={onOpenChange}
		>
			<GrowingStatus index={index} />
		</Popover>
	);
}

/**
 * A growing plot's status (#1091): the crop's picture and name, and a Meter that fills as it
 * grows, "ready in 1 min 10 s". A clock leaf: only it reads `now`.
 */
function GrowingStatus({ index }: GrowingProps) {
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
