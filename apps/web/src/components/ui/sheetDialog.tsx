import { X } from "lucide-react";
import type { ReactNode } from "react";
import {
	Button as AriaButton,
	Dialog as AriaDialog,
	Heading,
	Modal,
	ModalOverlay,
} from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { overlay } from "./shared";
import { folderTab, sheetFrame } from "./tabbedDialog";

export interface SheetDialogProps {
	/** Shown on the dialog's one folder tab, as its heading and accessible name. */
	title: string;
	/** The tab's picture, hidden from assistive tech. */
	icon: ReactNode;
	children: ReactNode;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/**
 * A modal in TabbedDialog's frame with a single folder tab, its heading (#914): one sheet height,
 * whose content scrolls inside it, and the same visible close.
 */
export function SheetDialog({ title, icon, children, isOpen, onOpenChange }: SheetDialogProps) {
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
					<div className={styles.frame()}>
						<div className={styles.bar()}>
							<div className={styles.title()}>
								<span aria-hidden className="contents">
									{icon}
								</span>
								<Heading slot="title">{title}</Heading>
							</div>
							<AriaButton slot="close" aria-label={`Close ${title}`} className={styles.close()}>
								<X size={20} aria-hidden="true" />
							</AriaButton>
						</div>
						<div className={styles.sheet()}>
							<div className={styles.body()}>{children}</div>
						</div>
					</div>
				</AriaDialog>
			</Modal>
		</ModalOverlay>
	);
}

/**
 * TabbedDialog's frame with one folder tab, which is the dialog's heading, so the order board looks
 * like the storage dialog without pretending to have tabs.
 */
const sheetDialog = tv({
	slots: {
		overlay,
		...sheetFrame,
		frame: "grid min-h-0 grid-rows-[auto_minmax(0,1fr)]",
		title: `${folderTab} z-10 -mb-px h-14 bg-card px-4 text-ink forced-colors:border-[CanvasText]`,
		// A little taller than TabbedDialog's sheet: its side panel holds an order of up to three goods
		// with both buttons (#914).
		body: "h-[min(32rem,calc(100dvh-6.5rem))] max-sm:h-[min(38rem,calc(100dvh-6.5rem))] overflow-auto overscroll-contain outline-none",
	},
});
