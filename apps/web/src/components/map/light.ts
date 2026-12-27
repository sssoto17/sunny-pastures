import type { Decoration } from "./decorations";
import type { Lot } from "./lots";

// A composed lot's light (#1291, admin 20 Dec 2026): a pen or the dairy (#1497), with the art set, is
// drawn as its parts, props in the scenery layer, while its button holds only their hit boxes, so
// the button's own brightening shows nothing. The map keeps which lot the pointer is over and which
// has keyboard focus, and the scenery gives that lot's parts the button's brightening, so the whole
// lot lights as one building.
// Pattern: a pure state with its transitions, held in the map's `useState`, so the rule is tested
// without a layout. Rejected: a CSS `:has()` over the map, keyed per lot, which writes each lot's
// selector into the stylesheet, and the parts reading the button's DOM, an effect on every hover.

/** The lot each cause lights: the one the pointer is over, and the one with keyboard focus. */
export interface Light {
	readonly hovered: Lot | null;
	readonly focused: Lot | null;
}

/** What lights a lot: a mouse or pen over it, or keyboard focus on it. */
export type LightCause = keyof Light;

/** Nothing lit: the map's first state. */
export const unlit: Light = { hovered: null, focused: null };

/**
 * `light` once `cause` turns on or off for `lot`. Off only puts out the lot it lit, so the leave
 * of a lot the pointer has already passed never puts out the one it entered since. Unchanged
 * light comes back as the same object, so React skips the render.
 */
export function changeLight(light: Light, cause: LightCause, lot: Lot, isOn: boolean): Light {
	if (isOn) return light[cause] === lot ? light : { ...light, [cause]: lot };

	return light[cause] === lot ? { ...light, [cause]: null } : light;
}

/**
 * Whether `decoration` is lit: a part of a lit lot. Scenery that isn't a part takes no press, so
 * it never lights (ADR-0010, "Hit areas").
 */
export function isLit(light: Light, decoration: Decoration): boolean {
	if (!decoration.isPart) return false;

	return [light.hovered, light.focused].some((lot) => lot?.sprite === decoration.owner);
}
