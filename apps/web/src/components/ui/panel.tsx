import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

import { raised } from "./shared";

export interface PanelProps {
	/** The region's accessible name. */
	label: string;
	children: ReactNode;
}

export function Panel({ label, children }: PanelProps) {
	return (
		<section aria-label={label} data-panel="" className={panel()}>
			{children}
		</section>
	);
}

const panel = tv({ base: `${raised} grid content-start gap-3 rounded-lg p-4 shadow-raised` });
