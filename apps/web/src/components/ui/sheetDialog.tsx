import type { ReactNode } from "react";
import { Dialog as AriaDialog, Modal, ModalOverlay } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { ModalHeader } from "./modalHeader";
import { raised } from "./shared";

export interface SheetDialogProps {
	/** Shown in the shared header, as the dialog's heading and accessible name. */
	title: string;
	/** One muted line under the title: "2 ready to deliver", or a clock leaf's "Next order in 34 s". */
	subtitle: ReactNode;
	/** Art standing on the sheet's top left corner, as decoration only: the board's crate. */
	picture: ReactNode;
	children: ReactNode;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/**
 * The order board's frame (#1147's Resolution): a linen sheet over the 40% walnut scrim, 640 px on a
 * wider screen and the screen's width less 16 px a side on a phone, centred between 112 px below the
 * top, so the coin meter stays in view, and 24 px above the bottom. Art stands on its top left
 * corner, clear of the header, and the content sits in an oatmeal well that scrolls inside it. It
 * opens and closes as every dialog does (DESIGN.md, Motion). Pattern: a frame with slots for the
 * picture and the well; rejected: a `placement` on Dialog, whose header and padding it doesn't share.
 */
export function SheetDialog({
	title,
	subtitle,
	picture,
	children,
	isOpen,
	onOpenChange,
}: SheetDialogProps) {
	const styles = sheetDialog();
	return (
		<ModalOverlay
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isDismissable
			className={styles.overlay()}
		>
			<Modal className={styles.modal()}>
				<span aria-hidden className={styles.picture()}>
					{picture}
				</span>
				<AriaDialog className={styles.dialog()}>
					<div className={styles.header()}>
						<ModalHeader title={title} subtitle={subtitle} />
					</div>
					<div className={styles.body()}>{children}</div>
				</AriaDialog>
			</Modal>
		</ModalOverlay>
	);
}

const sheetDialog = tv({
	slots: {
		// The shared scrim, with the Resolution's margins: 112 px at the top, so the coin meter stays in
		// view, and 24 px at the bottom; the sheet is centred between them at every size, as the
		// prototype is, and the dialog's own cap (100dvh less both) keeps it there (#1217).
		overlay:
			"fixed inset-0 z-50 grid place-items-center bg-ink/40 px-4 pt-28 pb-6 transition-opacity duration-(--duration-slow) ease-out data-entering:opacity-0 data-exiting:opacity-0",
		modal:
			"relative grid max-h-full w-full min-h-0 transition-[scale] duration-(--duration-slow) ease-out motion-safe:data-entering:scale-95 sm:w-160 sm:max-w-full",
		// 100 px wide, 32 px above the sheet, over its corner.
		picture:
			"pointer-events-none absolute -top-8 left-4.5 z-10 w-25 drop-shadow-[0_3px_3px_rgb(60_40_20/0.25)] *:h-auto *:w-full",
		dialog: `${raised} grid max-h-[calc(100dvh-8.5rem)] min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-xl shadow-float outline-none`,
		// 132 px on the left, clear of the art; the close sits in the top right corner.
		header: "pt-5.5 pr-4 pb-3 pl-33",
		body: "overflow-x-hidden overflow-y-auto overscroll-contain bg-inset p-3 outline-none",
	},
});
