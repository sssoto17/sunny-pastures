// The art bucket's address (ADR-0010, section 7), apart from the sprites so that the root layout, a
// server component, can point the page's icons at it (#1366): the sprites module uses React's client
// hooks, which Next refuses in a server component.

import { artFiles } from "./files";

/**
 * Where the picture the game calls `path`, with its extension (`props/tree_3.webp`), is served from:
 * its file in `artFiles`, in the folder of the art bucket this code was built for; null while the art
 * is unset. For pictures with no placeholder, the map's decorations (#1179), which draw nothing
 * without the art.
 * Pattern: a lookup table between the game's names and the bucket's files, so sorting the bucket
 * changes one table and no picture. Rejected: renaming every use, which would also rename the
 * placeholders that share the sprites' names.
 */
export function findArtUrl(path: string): string | null {
	if (!isArtSet()) return null;

	return `${readArtFolder()}/${artFiles[path] ?? path}`;
}

/**
 * Whether the real art is served: `NEXT_PUBLIC_ART_BASE_URL` is set and not empty. The map draws
 * real sprites at their natural size × `readSpriteScale` and placeholders in a fixed box, so it asks
 * this (#950).
 */
export function isArtSet(): boolean {
	return readArtBase() !== "";
}

/**
 * The art's address without a trailing slash. A base that ends in a version's folder (`…/v3`), as the
 * bucket's does, ends in this code's version instead, so a deployment and its art switch together,
 * rolling the code back brings its art back, and no Vercel setting changes with them. A base without
 * one, a local folder, is used as it is.
 */
function readArtFolder(): string {
	return readArtBase()
		.replace(/\/$/, "")
		.replace(/\/v\d+$/, `/${artVersion}`);
}

/** The bucket's folder this code's `artFiles` describes. The earlier ones stay for older deployments. */
const artVersion = "v4";

function readArtBase(): string {
	return process.env["NEXT_PUBLIC_ART_BASE_URL"] ?? "";
}
