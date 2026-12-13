import { X } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
	Button as AriaButton,
	Dialog as AriaDialog,
	Heading,
	Modal,
	ModalOverlay,
} from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { iconButton } from "./button";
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
					{/* A visible close, since Escape doesn't exist on touch (#611 critique). */}
					<div className={styles.header()}>
						<Heading slot="title" className={styles.heading()}>
							{title}
						</Heading>
						<AriaButton
							slot="close"
							aria-label={`Close ${title}`}
							className={iconButton({ variant: "quiet", size: "md" })}
						>
							<X size={20} aria-hidden="true" />
						</AriaButton>
					</div>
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
		// The close button sits in the top corner, pulled into the padding so the title keeps its line.
		header: "-mt-2 -mr-2 flex items-start justify-between gap-3",
		heading: "pt-2 text-xl",
	},
});
