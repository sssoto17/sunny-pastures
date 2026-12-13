"use client";

import { useState, type ReactElement } from "react";

import { selectFacility } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { Button, Popover } from "@/components/ui";

import { FacilityDialog } from "./dialog";
import { FacilityQueue } from "./queue";

/**
 * A bought facility's popover and dialog (ADR-0010, "a button for a dialog"; MUST-03): the popover
 * shows the queue and an "Open" button, which opens a `Dialog` with the recipes, "Start" and
 * "Collect". Pattern: a container component over the store's selectors and `act`; the dialog's
 * state lives here, outside the popover, so closing the popover doesn't close the dialog. Finished
 * goods show beside the building as the map's attention cue (#608). Rejected: the dialog inside
 * the popover, which would unmount it with the popover.
 */
export interface FacilityPopoverProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The lot's label ("Feed mill"), which names the popover and the dialog. */
	readonly label: string;
	/** The lot's `Button`, which opens the popover. */
	readonly trigger: ReactElement;
}

export function FacilityPopover({ index, label, trigger }: FacilityPopoverProps) {
	const facility = useFarm(selectFacility(index));
	const [isOpen, setIsOpen] = useState(false);
	if (facility === null) return trigger;

	return (
		<>
			<Popover trigger={trigger} label={label}>
				{(close) => (
					<>
						<h3 className="text-lg">{label}</h3>
						<OpenQueue index={index} />
						<Button
							variant="primary"
							onPress={() => {
								close();
								setIsOpen(true);
							}}
						>
							Open
						</Button>
					</>
				)}
			</Popover>
			<FacilityDialog index={index} label={label} isOpen={isOpen} onOpenChange={setIsOpen} />
		</>
	);
}

/**
 * The queue in the open popover. Only it reads the clock, so a closed popover's lot doesn't redraw
 * every second (#1002, decision 3).
 */
function OpenQueue({ index }: Pick<FacilityPopoverProps, "index">) {
	const facility = useFarm(selectFacility(index));
	const now = useFarm((s) => s.now);
	if (facility === null) return null;

	return <FacilityQueue facility={facility} index={index} now={now} />;
}
