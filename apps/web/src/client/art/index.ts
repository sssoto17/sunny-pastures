// The art bucket's address (ADR-0010, section 7), apart from the sprites so that the root layout, a
// server component, can point the page's icons at it (#1366): the sprites module uses React's client
// hooks, which Next refuses in a server component.

/**
 * Where `path`, a file in the art bucket with its extension (`props/tree_3.webp`), is served from:
 * `NEXT_PUBLIC_ART_BASE_URL/<path>`; null while the art is unset. For pictures with no placeholder,
 * the map's decorations (#1179), which draw nothing without the art.
 */
export function findArtUrl(path: string): string | null {
	if (!isArtSet()) return null;

	return `${readArtBase().replace(/\/$/, "")}/${path}`;
}

/**
 * Whether the real art is served: `NEXT_PUBLIC_ART_BASE_URL` is set and not empty. The map draws
 * real sprites at their natural size × `readSpriteScale` and placeholders in a fixed box, so it asks
 * this (#950).
 */
export function isArtSet(): boolean {
	return readArtBase() !== "";
}

function readArtBase(): string {
	return process.env["NEXT_PUBLIC_ART_BASE_URL"] ?? "";
}
