import type { ReactNode } from "react";
import { Link } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface TextLinkProps {
	readonly href: string;
	/** Words that say where it leads, read on their own. */
	readonly children: ReactNode;
}

/**
 * A link inside a sentence (#1362): the accent as ink, always underlined, at the size of the words
 * around it. It opens in the same tab. Pattern: Adapter over React Aria's `Link`, as `Button` is;
 * rejected: a `Button` variant, which would announce a page to go to as an action.
 */
export function TextLink({ href, children }: TextLinkProps) {
	return (
		<Link href={href} className={textLink()}>
			{children}
		</Link>
	);
}

const textLink = tv({
	base: `rounded-sm text-accent-ink underline underline-offset-2 data-hovered:text-ink ${focusRing}`,
});
