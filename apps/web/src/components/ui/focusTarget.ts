/**
 * The class for a heading or line a screen moves focus to with `tabIndex={-1}`: its ring shows for
 * keyboard focus only. A class, not a component, since the element is the screen's own (#612).
 * Text that takes focus only after the button that held it went away (a plot's status, an order's
 * heading): no ring for a pointer, but a keyboard player still sees where focus landed (#612 audit).
 */
export const focusTargetClass =
	"rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid forced-colors:focus-visible:outline-[Highlight]";
