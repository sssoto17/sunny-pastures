"use client";

import { cloneElement, useState, type ReactElement } from "react";

import { selectFacility } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { Button, GoodPicture, Popover, RingBadge } from "@/components/ui";

import { FacilityDialog } from "./dialog";
import { FacilityQueue } from "./queue";
import { findHead } from "./view";

/**
 * A bought facility's popover and dialog (ADR-0010, "a button for a dialog"; MUST-03): the popover
 * shows the queue and an "Open" button, which opens a `Dialog` with the recipes, "Start" and
 * "Collect". Pattern: a container component over the store's selectors and `act`; the dialog's
 * state lives here, outside the popover, so closing the popover doesn't close the dialog. Finished
 * goods show beside the building as the map's attention cue (#608). While a job runs, the building
 * breathes and a badge shows what it makes, ringed by its progress (#1144). Rejected: the dialog
 * inside the popover, which would unmount it with the popover.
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

	const isWorking = facility.jobs.some((job) => job.status === "running");
	const button = isWorking
		? cloneElement(trigger as ReactElement<{ motion?: "breathe" }>, { motion: "breathe" })
		: trigger;
	return (
		<span className="relative block">
			{isWorking && <WorkingBadge index={index} />}
			<Popover trigger={button} title={label}>
				{(close) => (
					<>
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
		</span>
	);
}

/**
 * The working building's badge, over its top right (#1055): what the running job makes, ringed by
 * its progress. Its own leaf, as the only part of the lot that reads the clock (#1002, decision 3).
 */
function WorkingBadge({ index }: Pick<FacilityPopoverProps, "index">) {
	const facility = useFarm(selectFacility(index));
	const now = useFarm((s) => s.now);
	const head = facility === null ? null : findHead(facility, index, now);
	if (head?.good === null || head === null) return null;

	return (
		<span className="pointer-events-none absolute right-0 bottom-full z-10 translate-x-1/4">
			<RingBadge picture={<GoodPicture id={head.good} size="xs" />} progress={head.progress} />
		</span>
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
