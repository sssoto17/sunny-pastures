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
	return await decodeImage(requestPicture(url, priority));
}

/**
 * Waits until every picture the page draws in view has loaded and decoded, or failed, a frame
 * after the call, once the map has laid its first view out (#1295). At most `pictureWaitCap`: a
 * slow or failed picture never keeps the farm behind the loading screen.
 */
export async function waitForVisiblePictures(): Promise<void> {
	await new Promise((resolve) => requestAnimationFrame(resolve));
	const visible = Array.from(document.images).filter(isInView);
	// Asked for now: a lazy picture in view may never start by itself. Chromium never lazy-loads a
	// road piece, whose 0×0 box lies outside its `clip-path` until its art has loaded (#1244), so the
	// wait would always run to the cap.
	for (const image of visible) image.loading = "eager";
	const timer = { handle: 0 };
	const cap = new Promise((resolve) => {
		timer.handle = window.setTimeout(resolve, pictureWaitCap);
	});
	await Promise.race([Promise.all(visible.map(decodeImage)), cap]);
	window.clearTimeout(timer.handle);
}

/** The longest the loading screen waits for the first view's pictures, in ms (#1295). */
export const pictureWaitCap = 5_000;

/**
 * Fetches and decodes each of `urls` at low priority once the browser is idle, after the first
 * paint, skipping any the page already draws and any listed twice, so no sprite is requested twice
 * in a load (#1295, #1256). Returns a cancel for what hasn't started yet.
 * The preloaded images are held until the cancel: while one is held, the browser keeps its decoded
 * picture in memory, so a sprite that mounts afresh draws it at once, even with the HTTP cache off.
 * A plot's picture mounts afresh when the plot is planted, ripens or is harvested (`plots/`), where
 * `useSprite`'s hold has no old picture to keep (#1295).
 */
export function preloadSprites(urls: readonly string[]): () => void {
	const held: HTMLImageElement[] = [];
	const cancel = whenIdle(() => {
		const drawn = new Set(Array.from(document.images, (image) => image.src));
		const wanted = new Set(urls.map((url) => new URL(url, document.baseURI).href));
		for (const url of wanted) if (!drawn.has(url)) held.push(requestPicture(url, "low"));
		for (const image of held) void decodeImage(image);
	});
	return () => {
		cancel();
		held.length = 0;
	};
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

/** Starts fetching `url` in a detached image, with `crossOrigin`, at `priority`. */
function requestPicture(url: string, priority: "high" | "low"): HTMLImageElement {
	const image = new Image();
	image.crossOrigin = "anonymous";
	image.fetchPriority = priority;
	image.src = url;
	return image;
}

/**
 * `image` decoded: `decode()` waits for it to load first, and fails if it fails to load, if its
 * `src` changes on the way (a fallback to the placeholder) or where there is no decoder.
 */
async function decodeImage(image: HTMLImageElement): Promise<boolean> {
	try {
		await image.decode();
		return true;
	} catch {
		return false;
	}
}

/**
 * Whether any of `image`'s box is in the window. Art not yet loaded has no size, so its box is
 * the point it will grow from; a hidden `<img>` (the ground's tile) is a point at the corner.
 */
function isInView(image: HTMLImageElement): boolean {
	const box = image.getBoundingClientRect();
	return (
		box.right >= 0 &&
		box.bottom >= 0 &&
		box.left <= window.innerWidth &&
		box.top <= window.innerHeight
	);
}
