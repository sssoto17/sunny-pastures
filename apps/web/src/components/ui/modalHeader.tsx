import { X } from "lucide-react";
import { Button as AriaButton, Heading } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { iconButton } from "./button";

export interface ModalHeaderProps {
	/** The overlay's title: its heading and its accessible name. */
	readonly title: string;
	/** False for an overlay the player must answer, which has no × (#872). @default true */
	readonly canClose?: boolean;
}

/**
 * The one header every overlay shares (#1051): `Popover`, `Dialog`, `SheetDialog` and
 * `TabbedDialog` keep their own frames but open on the same title in the same style, the `h3` the
 * pen and facility popovers used, with the same quiet × close in the top corner, since Escape
 * doesn't exist on touch (#611 critique). React Aria's Dialog fills the slots: the heading names the
 * dialog and the button closes it. Pattern: a private part the frames compose, not exported from the
 * facade; rejected: a `header` prop on each frame, which would let the four drift apart again.
 */
export function ModalHeader({ title, canClose = true }: ModalHeaderProps) {
	const styles = modalHeader();
	return (
		<div className={styles.root()}>
			<Heading slot="title" level={3} className={styles.heading()}>
				{title}
			</Heading>
			{canClose && (
				<AriaButton
					slot="close"
					aria-label={`Close ${title}`}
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
		root: "-mt-2 -mr-2 flex items-start justify-between gap-3",
		heading: "pt-2.5 text-lg",
	},
});
