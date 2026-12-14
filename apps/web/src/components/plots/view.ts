import { capitalise, nameGood } from "@/components/words";

// The plots' derived values (#1091), pure, so the tests read them without a layout or a clock.

/** "Wheat", the growing crop's name as the popover shows it. */
export function nameCrop(crop: string): string {
	return capitalise(nameGood(crop, 2));
}
