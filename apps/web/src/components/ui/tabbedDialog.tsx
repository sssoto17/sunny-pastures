import type { ReactNode } from "react";
import { Tab, TabList, TabPanel, Tabs } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { Dialog } from "./dialog";
import { focusRing } from "./shared";

export interface DialogTab {
	id: string;
	/** The tab's name: always its accessible name, shown only while the tab is selected. */
	label: string;
	/** The tab's picture, hidden from assistive tech. */
	icon: ReactNode;
	content: ReactNode;
}

export interface TabbedDialogProps {
	/** Shown in the shared header, as the dialog's heading and accessible name. */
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
 * A modal of tabs (#911) in the `Dialog` frame, under its header (#1051): the title with the ×
 * close, then a row of tabs and the selected tab's panel. React Aria's Tabs give the arrow keys and
 * the tab and panel roles. Pattern: composition over `Dialog`, so its frame and header can't drift
 * from the other dialogs'.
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
		<Dialog title={title} isOpen={isOpen} onOpenChange={onOpenChange}>
			<Tabs defaultSelectedKey={defaultTab} className={styles.tabs()}>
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
				{tabs.map((tab) => (
					<TabPanel key={tab.id} id={tab.id} className={styles.panel()}>
						{tab.content}
					</TabPanel>
				))}
			</Tabs>
		</Dialog>
	);
}

/**
 * The tabs sit in an oatmeal well, like pieces in a tray: an unselected tab shows only its picture
 * in muted ink; the selected one is a raised linen piece that shows its name in Fredoka too.
 */
const tabbedDialog = tv({
	slots: {
		tabs: "grid min-h-0 gap-3",
		list: "flex gap-1 justify-self-start rounded-lg bg-inset p-1",
		tab: [
			"flex h-11 min-w-14 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent px-3 font-display text-lg font-semibold text-muted select-none",
			"transition-[background-color,color] duration-(--duration-base) ease-out data-hovered:text-ink",
			"data-selected:bg-card data-selected:text-ink data-selected:shadow-flat",
			"forced-colors:border-[CanvasText] forced-colors:data-selected:border-[Highlight]",
			focusRing,
		].join(" "),
		// One height for every tab, so switching tabs never resizes the dialog and the centred dialog
		// never moves; the tab's content scrolls inside it.
		panel: "h-[min(28rem,calc(100dvh-12rem))] overflow-auto overscroll-contain outline-none",
	},
});
