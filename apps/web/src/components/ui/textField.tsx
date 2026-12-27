import { TextField as AriaTextField, Input, Label } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface TextFieldProps {
	/** Shown above the field, and its accessible name. */
	readonly label: string;
	readonly value: string;
	readonly onChange: (value: string) => void;
	/** The browser's autofill hint, such as `"nickname"`. */
	readonly autoComplete?: string;
	readonly autoFocus?: boolean;
}

/**
 * One line of text (#872): a bold label above an oatmeal field, 44 px tall like an `md` button,
 * with the buttons' focus ring. A 1 px `muted` border outlines it, since the oatmeal fill alone is
 * under 3:1 on linen (WCAG 1.4.11) and the `edge` seam is decorative only; it turns `CanvasText` in
 * forced colours. Pattern: Adapter over React Aria's TextField, as the other atoms; rejected: a bare
 * `<input>` in the feature, which would carry its own look and lose the label's wiring.
 */
export function TextField({ label, ...rest }: TextFieldProps) {
	const styles = textField();
	return (
		<AriaTextField {...rest} className={styles.root()}>
			<Label className={styles.label()}>{label}</Label>
			<Input className={styles.input()} />
		</AriaTextField>
	);
}

const textField = tv({
	slots: {
		root: "grid gap-1.5",
		label: "text-sm font-bold text-ink",
		input: `h-11 w-full rounded-md border border-muted bg-inset px-3 text-ink placeholder:text-muted forced-colors:border-[CanvasText] ${focusRing}`,
	},
});
