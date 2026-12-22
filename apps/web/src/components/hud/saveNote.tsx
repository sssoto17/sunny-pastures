import { Info, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";

import { createMark } from "@/client/mark";
import { IconButton, useOpenState, type OpenState } from "@/components/ui";

// Whether the save note has opened itself once (#1177), a mark in `localStorage` (#1318). A browser
// that blocks storage reads nothing and keeps nothing, so there the note opens itself on each
// visit, which is the safe side of MUST-09.3.
const openedItself = createMark("save-note-shown");

const title = "Where your farm is saved";

export interface SaveNoteProps {
	readonly placement: "below" | "beside";
	/** After the note's words, while the farm is anonymous: the way to keep it on any device (#1249). */
	readonly children?: ReactNode;
	/** Shared with `Game`, whose onboarding tag waits while the note is open (#1439); its own if left out. */
	readonly open?: OpenState | undefined;
}

/**
 * The ⓘ button and the save note it opens (#1132's Resolution; #1177; MUST-09.3): the farm belongs
 * to the browser until it is linked to Google, so the note says so, with the HUD's way to keep it
 * on any device (MUST-20, #1249). It opens itself on the first visit, then lives behind ⓘ. It opens
 * `below` the ⓘ right of the player panel on a desktop, and `beside` the rail on a phone: left of
 * it, bottom aligned (#1230). Pattern: a disclosure (the button, then its note, next in the
 * tab order); rejected: a `Popover`, which is modal, so a note that opens itself would take the
 * first visit's focus and block the farm, and which places itself by script where CSS places this
 * by the layout.
 */
export function SaveNote({ placement, children, open }: SaveNoteProps) {
	const { isOpen, onOpenChange: setIsOpen } = useOpenState(open);
	const noteId = useId();
	const buttonRef = useRef<HTMLButtonElement>(null);
	const noteRef = useRef<HTMLDivElement>(null);
	// Once per mount: React's strict mode runs the effect twice, and the second would close the note.
	const hasTried = useRef(false);

	useEffect(() => {
		if (hasTried.current) return;

		// Set either way, so an owner knows the note has had its chance to open (#1439).
		hasTried.current = true;
		const isFirstVisit = openedItself.read() === null;
		if (isFirstVisit) openedItself.set();
		setIsOpen(isFirstVisit);
	}, [setIsOpen]);

	const handleClose = useCallback(() => {
		setIsOpen(false);
		buttonRef.current?.focus();
	}, [setIsOpen]);

	// Escape closes the note wherever focus is, as the note that opened itself holds none; focus
	// goes back to ⓘ only from inside the note.
	useEffect(() => {
		if (!isOpen) return undefined;

		const handleKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			if (noteRef.current?.contains(document.activeElement) === true) handleClose();
			else setIsOpen(false);
		};
		document.addEventListener("keydown", handleKey);
		return () => {
			document.removeEventListener("keydown", handleKey);
		};
	}, [isOpen, setIsOpen, handleClose]);
	return (
		<>
			<IconButton
				ref={buttonRef}
				label={title}
				variant="raised"
				aria-expanded={isOpen}
				{...(isOpen ? { "aria-controls": noteId } : {})}
				onPress={() => {
					setIsOpen(!isOpen);
				}}
			>
				<Info aria-hidden size={22} />
			</IconButton>
			{isOpen && (
				<div
					id={noteId}
					role="group"
					aria-label={title}
					ref={noteRef}
					className={noteClass[placement]}
				>
					<div className="-mt-2 -mr-2 flex items-start justify-between gap-3">
						<h3 className="pt-2.5 text-lg">{title}</h3>
						<IconButton label={`Close ${title}`} onPress={handleClose}>
							<X aria-hidden size={20} />
						</IconButton>
					</div>
					<p className="text-sm text-muted">
						Your farm is saved in this browser only, so clearing its data or using another browser
						starts a new farm.
					</p>
					{children}
				</div>
			)}
		</>
	);
}

const noteBase =
	"absolute grid max-w-[calc(100vw-1.5rem)] gap-1.5 rounded-xl border border-transparent bg-card p-4 text-ink shadow-float forced-colors:border-[CanvasText]";

/*
 * `below`: placed in the HUD's top row, which the ⓘ's wrapper leaves it to: 8 px under the ⓘ's
 * 60 px line (`top-17`), 18 rem wide. Its left is the ⓘ's own (left `auto`, the static place) in a
 * row of 42 rem and over: a desktop row is 62 rem at 1024 px. The ⓘ stands at most 24.25 rem in,
 * so there the note ends at most 4 px past the row, inside its 16 px edge. In a narrower row, a
 * desktop window at 320 px or at 400% zoom, it keeps to the row's right end instead, so it never
 * runs off the screen (WCAG 1.4.10; #1249). `beside`: on a phone, 8 px left of the rail with its
 * bottom on the rail's, so the way to keep the farm under the words stays on screen, 260 px wide
 * upright and 18 rem on its side (#1132's Resolution; #1230).
 */
const noteClass = {
	below: `${noteBase} top-17 w-72 @max-2xl:right-0`,
	beside: `${noteBase} right-[calc(100%+0.5rem)] bottom-0 w-65 phone-side:w-72`,
} as const satisfies Record<SaveNoteProps["placement"], string>;
