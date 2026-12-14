import { useLayoutEffect } from "react";

import { usePublishHudInset, type HudInset } from "../index";

// A test seam for the features that read the HUD's inset (#1017): it publishes as the HUD does,
// before the first paint, without the HUD's measuring.

/** Publishes `inset` to the layout context above it, and again whenever `inset` changes. */
export function PublishHudInset({ inset }: { readonly inset: HudInset | null }) {
	const publish = usePublishHudInset();
	useLayoutEffect(() => {
		if (inset !== null) publish?.(inset);
	}, [inset, publish]);
	return null;
}
