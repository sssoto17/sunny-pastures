import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

export interface TextLinkProps {
	readonly href: string;
	/** Words that say where it leads, read on their own. */
	readonly children: ReactNode;
}

/**
 * A link inside a sentence (#1362): the accent as ink, always underlined, at the size of the words
 * around it. It opens in the same tab. Pattern: a presentational atom over the browser's own `<a>`,
 * its hover and focus ring in CSS, so both show on a page read without JavaScript (WCAG 2.4.7).
 * Rejected: React Aria's `Link` with the shared `focusRing`, which shows only once its script runs,
 * and a `Button` variant, which would announce a page to go to as an action.
 */
export function TextLink({ href, children }: TextLinkProps) {
	return (
		<a href={href} className={textLink()}>
			{children}
		</a>
	);
}

const textLink = tv({
	base: [
		"rounded-sm text-accent-ink underline underline-offset-2 hover:text-ink",
		// The buttons' ring (shared.ts), from `:focus-visible` in place of React Aria's attribute.
		"outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:ring-2 focus-visible:ring-card forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:ring-0",
	].join(" "),
});
