import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button as AriaButton, Heading } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { iconButton } from "./button";

export interface ModalHeaderProps {
	/** The overlay's title: its heading and its accessible name. */
	readonly title: string;
	/** False for an overlay the player must answer, which has no × (#872). @default true */
	readonly canClose?: boolean;
	/** A 40 px picture before the title: the facility's building in its panel (#1144). */
	readonly picture?: ReactNode;
	/** One muted line under the title: "Tier 1 of 3 · 2 slots" (#1144). */
	readonly subtitle?: ReactNode;
	/** The × of a frame that is no React Aria overlay, which has none of its own to close (`BesideCard`). */
	readonly onClose?: () => void;
}

/**
 * The one header every overlay shares (#1051): `Popover`, `Dialog`, `SheetDialog` and
 * `TabbedDialog` keep their own frames but open on the same title in the same style, the `h3` the
 * pen and facility popovers used, with the same quiet × close in the top corner, since Escape
 * doesn't exist on touch (#611 critique). React Aria's Dialog fills the slots: the heading names the
 * dialog and the button closes it. Pattern: a private part the frames compose, not exported from the
 * facade; rejected: a `header` prop on each frame, which would let the four drift apart again.
 */
export function ModalHeader({
	title,
	canClose = true,
	picture,
	subtitle,
	onClose,
}: ModalHeaderProps) {
	const styles = modalHeader({ hasPicture: picture !== undefined });
	const heading = (
		<Heading slot="title" level={3} className={styles.heading()}>
			{title}
		</Heading>
	);
	return (
		<div className={styles.root()}>
			{picture === undefined && subtitle === undefined ? (
				heading
			) : (
				<div className={styles.lead()}>
					{picture !== undefined && (
						<span aria-hidden className={styles.picture()}>
							{picture}
						</span>
					)}
					<div className="min-w-0">
						{heading}
						{subtitle !== undefined && <p className={styles.subtitle()}>{subtitle}</p>}
					</div>
				</div>
			)}
			{canClose && (
				<AriaButton
					slot="close"
					aria-label={`Close ${title}`}
					{...(onClose === undefined ? {} : { onPress: onClose })}
					className={iconButton({ variant: "quiet", size: "md" })}
				>
					<X size={20} aria-hidden="true" />
				</AriaButton>
			)}
		</div>
	);
}

const modalHeader = tv({
	slots: {
		// The close button is pulled into the frame's padding, so the title keeps its line.
		root: "-mt-2 -mr-2 flex justify-between gap-3",
		heading: "text-lg",
		lead: "flex min-w-0 items-center gap-2.5",
		picture:
			"grid size-10 shrink-0 grid-rows-1 place-items-center *:max-h-full *:max-w-full *:object-contain",
		subtitle: "text-xs font-bold text-muted tabular-nums",
	},
	variants: {
		// Beside a picture, the title sits on its line with the subtitle under it, centred on the picture.
		hasPicture: {
			true: { root: "items-center", heading: "truncate leading-tight" },
			false: { root: "items-start", heading: "pt-2.5" },
		},
	},
});
