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

/**
 * Fetches and decodes each of `urls` at low priority once the browser is idle, after the first
 * paint, skipping any the page already draws and any listed twice, so no sprite is requested twice
 * in a load (#1295, #1256). Returns a cancel for what hasn't started yet.
 */
export function preloadSprites(urls: readonly string[]): () => void {
	return whenIdle(() => {
		const drawn = new Set(Array.from(document.images, (image) => image.src));
		const wanted = new Set(urls.map((url) => new URL(url, document.baseURI).href));
		for (const url of wanted) if (!drawn.has(url)) void decodePicture(url, "low");
	});
}

/** Runs `run` in the browser's idle time, or after a turn where it has none (Safari). */
function whenIdle(run: () => void): () => void {
	if (typeof window.requestIdleCallback === "function") {
		const handle = window.requestIdleCallback(run);
		return () => {
			window.cancelIdleCallback(handle);
		};
	}

	const handle = window.setTimeout(run, 0);
	return () => {
		window.clearTimeout(handle);
	};
}
