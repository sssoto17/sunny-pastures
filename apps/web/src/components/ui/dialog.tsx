import { useState, type ReactNode, type RefObject } from "react";
import { Dialog as AriaDialog, Modal, ModalOverlay } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { useScrimPress } from "./beside";
import { BesideCard } from "./besideCard";
import { useMediaQuery } from "./mediaQuery";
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
	/** Called when the player closes it; a dialog that can't be dismissed needs none. */
	onOpenChange?: (isOpen: boolean) => void;
	/**
	 * False for a question the player must answer before the game goes on (the first visit's name,
	 * #872): no ×, and neither Escape nor the scrim closes it. @default true
	 */
	isDismissable?: boolean;
	/**
	 * `beside` keeps the map in view (#1144, #1359): on a desktop a 400 px card beside its `anchor`,
	 * with no scrim, which leaves the page around it as usable as before, so its owner closes it for
	 * what the player does there; on a phone a modal sheet up from the bottom, at most 64% of the
	 * screen, on a lighter scrim.
	 * @default "centre"
	 */
	placement?: "centre" | "beside";
	/**
	 * What a `beside` dialog stands by and follows on a desktop: the building's box on the map.
	 * Without one, it stands in the top right corner.
	 */
	anchor?: RefObject<HTMLElement | null> | undefined;
	/** A picture before the title, as `ModalHeader` takes it. */
	picture?: ReactNode;
	/** A muted line under the title, as `ModalHeader` takes it. */
	subtitle?: string;
}

/** Below Tailwind's `sm`, where a `beside` dialog is a sheet: the classes below change there too. */
const sheetQuery = "(width < 40rem)";

/**
 * A modal: focus stays inside while it is open, and Escape closes it unless it can't be dismissed.
 * Beside its anchor it is no modal, but on a phone.
 */
export function Dialog({
	title,
	children,
	isOpen,
	onOpenChange,
	isDismissable = true,
	placement = "centre",
	anchor,
	picture,
	subtitle,
}: DialogProps) {
	const isSheet = useMediaQuery(sheetQuery);
	const styles = dialog({ placement });
	const handleClose = () => {
		if (isDismissable) onOpenChange?.(false);
	};
	const scrim = useScrimPress(handleClose);
	const isCard = placement === "beside" && !isSheet;
	const content = (
		<AriaDialog className={styles.dialog()}>
			<ModalHeader
				title={title}
				canClose={isDismissable}
				{...(picture === undefined ? {} : { picture })}
				{...(subtitle === undefined ? {} : { subtitle })}
				{...(isCard ? { onClose: handleClose } : {})}
			/>
			{children}
		</AriaDialog>
	);
	if (isCard) {
		return (
			<BesideCard className={besideCard} anchor={anchor} isOpen={isOpen} onClose={handleClose}>
				{content}
			</BesideCard>
		);
	}

	return (
		<ModalOverlay
			isOpen={isOpen}
			{...(onOpenChange === undefined ? {} : { onOpenChange })}
			isDismissable={isDismissable}
			isKeyboardDismissDisabled={!isDismissable}
			className={styles.overlay()}
			{...(placement === "beside" ? scrim : {})}
		>
			<Modal className={styles.modal()}>{content}</Modal>
		</ModalOverlay>
	);
}

/**
 * The card beside its lot, on a tablet and a desktop: `useBeside` writes its place, and without a
 * lot it stands in the top right corner. It slides in and fades as the sheet does.
 */
const besideCard = `${raised} fixed top-[var(--beside-top,4.75rem)] right-4 left-(--beside-left) z-50 w-full max-w-100 rounded-xl shadow-float transition-[opacity,translate] duration-(--duration-slow) ease-out starting:opacity-0 motion-safe:starting:translate-x-8 data-exiting:pointer-events-none data-exiting:opacity-0`;

const dialog = tv({
	slots: {
		overlay: "",
		modal: `${raised} w-full shadow-float transition-[scale,translate] duration-(--duration-slow) ease-out`,
		dialog: "grid overflow-auto outline-none",
	},
	variants: {
		placement: {
			centre: {
				overlay,
				modal: "max-w-md rounded-xl motion-safe:data-entering:scale-95",
				dialog: "max-h-[calc(100dvh-2rem)] gap-4 p-6",
			},
			beside: {
				// The phone's sheet, on a lighter scrim than a centred dialog's, so the building stays in
				// view over it. From `sm` up the frame is `besideCard`'s.
				overlay:
					"fixed inset-0 z-50 flex items-end bg-ink/15 transition-opacity duration-(--duration-slow) ease-out data-entering:opacity-0 data-exiting:opacity-0",
				modal: "rounded-t-xl motion-safe:data-entering:translate-y-8",
				// The prototype's spacing (#1055): 16 px at the sides, 14 px between sections.
				dialog: "max-h-[64dvh] gap-3.5 px-4 pt-3 pb-4 sm:max-h-[calc(100dvh-6rem)]",
			},
		},
	},
});
