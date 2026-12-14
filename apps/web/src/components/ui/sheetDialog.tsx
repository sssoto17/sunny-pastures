import type { ReactNode } from "react";
import { Dialog as AriaDialog, Modal, ModalOverlay } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { ModalHeader } from "./modalHeader";
import { overlay, raised } from "./shared";

export interface SheetDialogProps {
	/** Shown in the shared header, as the dialog's heading and accessible name. */
	title: string;
	children: ReactNode;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/**
 * A wide modal of one fixed height (#914), whose content scrolls inside it: the order board's
 * frame. It opens on the header every overlay shares (#1051), the title with the × close in the
 * top corner, above content that runs to the sheet's edges.
 */
export function SheetDialog({ title, children, isOpen, onOpenChange }: SheetDialogProps) {
	const styles = sheetDialog();
	return (
		<ModalOverlay
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isDismissable
			className={styles.overlay()}
		>
			<Modal className={styles.modal()}>
				<AriaDialog className={styles.dialog()}>
					<div className={styles.header()}>
						<ModalHeader title={title} />
					</div>
					<div className={styles.body()}>{children}</div>
				</AriaDialog>
			</Modal>
		</ModalOverlay>
	);
}

const sheetDialog = tv({
	slots: {
		overlay,
		modal: `${raised} w-full max-w-2xl overflow-hidden rounded-xl shadow-float transition-[scale] duration-(--duration-slow) ease-out motion-safe:data-entering:scale-95`,
		dialog: "grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] outline-none",
		// Dialog's padding on the header's three sides, so its close sits in the same corner.
		header: "px-6 pt-6 pb-4",
		// Tall enough for an order of up to three goods with both buttons beside the slots (#914); a
		// phone stacks them, so its sheet is taller, never past the screen.
		body: "h-[min(32rem,calc(100dvh-7rem))] max-sm:h-[min(38rem,calc(100dvh-7rem))] overflow-auto overscroll-contain outline-none",
	},
});
