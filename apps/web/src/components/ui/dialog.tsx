import { useState, type ReactNode } from "react";
import { Dialog as AriaDialog, Modal, ModalOverlay } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { ModalHeader } from "./modalHeader";
import { overlay, raised } from "./shared";

/** A dialog's open state, as its owner holds it. */
export interface OpenState {
	readonly isOpen: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
}

/**
 * The open state a parent `shared`, so two entry points open one dialog (#950: the map's barn and
 * the HUD's Storage), or the component's own when no parent holds it. Pattern: a component that is
 * controlled when given the state and uncontrolled otherwise, as React Aria's own are; rejected: a
 * store slice for dialog state, which would put UI state beside the farm's.
 */
export function useOpenState(shared?: OpenState): OpenState {
	const [isOpen, setIsOpen] = useState(false);
	return shared ?? { isOpen, onOpenChange: setIsOpen };
}

export interface DialogProps {
	/** Shown as the dialog's heading and its accessible name. */
	title: string;
	children: ReactNode;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/** A modal: focus stays inside while it is open, and Escape closes it. */
export function Dialog({ title, children, isOpen, onOpenChange }: DialogProps) {
	const styles = dialog();
	return (
		<ModalOverlay
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isDismissable
			className={styles.overlay()}
		>
			<Modal className={styles.modal()}>
				<AriaDialog className={styles.dialog()}>
					<ModalHeader title={title} />
					{children}
				</AriaDialog>
			</Modal>
		</ModalOverlay>
	);
}

const dialog = tv({
	slots: {
		overlay,
		modal: `${raised} w-full max-w-md rounded-xl shadow-float transition-[scale] duration-(--duration-slow) ease-out motion-safe:data-entering:scale-95`,
		dialog: "grid max-h-[calc(100dvh-2rem)] gap-4 overflow-auto p-6 outline-none",
	},
});
