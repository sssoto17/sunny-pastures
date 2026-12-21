// Loading the sprites' pictures ahead of drawing them (#1295): a picture is fetched and decoded off
// screen, so the map never draws grass where a picture is still arriving. Every request carries
// `crossOrigin="anonymous"`, as every sprite's `<img>` does, so the browser's cache serves the later
// `<img>` without a second request (#1207, #1257).
// Pattern: the browser's own image decoder (`new Image()` and `decode()`), behind three functions.
// Rejected: `<link rel="preload">`, which can't say when a picture is decoded, and `fetch`, which
// fills a cache the `<img>` may not read.

/**
 * Fetches and decodes `url` in a detached image, at `priority`. True once it can be drawn in one
 * frame; false if it failed or can't be decoded here, so the caller draws it anyway and the
 * `<img>`'s own error falls back as it does without this (#1036).
 */
export async function decodePicture(
	url: string,
	priority: "high" | "low" = "high",
): Promise<boolean> {
	const image = new Image();
	image.crossOrigin = "anonymous";
	image.fetchPriority = priority;
	image.src = url;
	try {
		await image.decode();
		return true;
	} catch {
		return false;
	}
}
