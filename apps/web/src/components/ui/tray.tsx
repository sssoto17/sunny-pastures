import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

export interface TrayProps {
	/** The controls on the tray: `IconButton`s. */
	children: ReactNode;
}

/**
 * A small linen tray of controls in the bottom corner of its positioned parent, clear of the home
 * bar, 16 px in (#612, #1177; the map's zoom and recentre). The toasts sit above it (`toast.tsx`),
 * so its offset changes with theirs. Pattern: a presentational atom that owns the look and the corner (#1016);
 * rejected: React Aria's Toolbar, whose arrow keys would take the map's panning keys.
 */
export function Tray({ children }: TrayProps) {
	return <div className={tray()}>{children}</div>;
}

const tray = tv({
	base: "absolute right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-10 flex gap-1 rounded-lg border border-transparent bg-card p-1 shadow-raised forced-colors:border-[CanvasText]",
});
