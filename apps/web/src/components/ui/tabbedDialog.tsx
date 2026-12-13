import { X } from "lucide-react";
import type { ReactNode } from "react";
import {
	Button as AriaButton,
	Dialog as AriaDialog,
	Modal,
	ModalOverlay,
	Tab,
	TabList,
	TabPanel,
	Tabs,
} from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing, folderTab, overlay, sheetFrame } from "./shared";

export interface DialogTab {
	id: string;
	/** The tab's name: always its accessible name, shown only while the tab is selected. */
	label: string;
	/** The tab's picture, hidden from assistive tech. */
	icon: ReactNode;
	content: ReactNode;
}

export interface TabbedDialogProps {
	/** The dialog's accessible name; it has no visible heading, the tabs are its title. */
	title: string;
	/** The tab list's name, apart from the dialog's so it isn't said twice ("Stores"). */
	tabsLabel: string;
	tabs: readonly DialogTab[];
	/** The tab it opens on. */
	defaultTab: string;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/**
 * A modal of tabs (#911): folder tabs on the sheet's top edge and a visible close at the end of
 * their row. React Aria's Tabs give the arrow keys and the tab and panel roles.
 */
export function TabbedDialog({
	title,
	tabsLabel,
	tabs,
	defaultTab,
	isOpen,
	onOpenChange,
}: TabbedDialogProps) {
	const styles = tabbedDialog();
	return (
		<ModalOverlay
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isDismissable
			className={styles.overlay()}
		>
			<Modal className={styles.modal()}>
				<AriaDialog aria-label={title} className={styles.dialog()}>
					<Tabs defaultSelectedKey={defaultTab} className={styles.tabs()}>
						<div className={styles.bar()}>
							<TabList aria-label={tabsLabel} className={styles.list()}>
								{tabs.map((tab) => (
									<Tab key={tab.id} id={tab.id} aria-label={tab.label} className={styles.tab()}>
										{({ isSelected }) => (
											<>
												<span aria-hidden className="contents">
													{tab.icon}
												</span>
												{isSelected && <span aria-hidden>{tab.label}</span>}
											</>
										)}
									</Tab>
								))}
							</TabList>
							<AriaButton slot="close" aria-label={`Close ${title}`} className={styles.close()}>
								<X size={20} aria-hidden="true" />
							</AriaButton>
						</div>
						<div className={styles.sheet()}>
							{tabs.map((tab) => (
								<TabPanel key={tab.id} id={tab.id} className={styles.panel()}>
									{tab.content}
								</TabPanel>
							))}
						</div>
					</Tabs>
				</AriaDialog>
			</Modal>
		</ModalOverlay>
	);
}

/**
 * Modelled on a game's inventory: folder tabs stand on the sheet's top edge, with the close button
 * at the far end of their row. An unselected tab is oatmeal, sits a little lower and shows only its
 * picture; the selected one is linen, taller, joins the sheet and shows its name too.
 */
const tabbedDialog = tv({
	slots: {
		overlay,
		...sheetFrame,
		tabs: "grid min-h-0 grid-rows-[auto_minmax(0,1fr)]",
		list: "flex items-end gap-1.5",
		tab: [
			`${folderTab} h-11 min-w-14 cursor-pointer bg-inset px-3 text-muted`,
			"transition-[height,background-color,color] duration-(--duration-base) ease-out data-hovered:text-ink",
			"data-selected:z-10 data-selected:-mb-px data-selected:h-14 data-selected:bg-card data-selected:px-4 data-selected:text-ink",
			"forced-colors:border-[CanvasText] forced-colors:data-selected:border-[Highlight]",
			focusRing,
		].join(" "),
		// One height for every tab, so switching tabs never resizes the sheet and the centred dialog
		// never moves; the tab's content scrolls inside it.
		panel: "h-[min(28rem,calc(100dvh-6.5rem))] overflow-auto overscroll-contain outline-none",
	},
});
