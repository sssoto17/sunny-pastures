/* global console, document, location, Image, URL, URLSearchParams */
// Sprite name -> { src, real }, as every prototype reads it. This branch is public and the art packs
// may not be shared (CREDITS.md on main), so no art is in it: each sprite is the repo's own
// placeholder SVG, unless the page is opened with ?art=<base URL>. Then it is <base URL>/<name>.webp,
// as in the game, and any file that fails to load falls back to its placeholder.
{
	const names = [
		"bakery", "barn-building", "barn", "bread", "butter", "cheese", "chicken-feed", "chicken-pen", "chicken",
		"coins", "cookies", "corn-1", "corn-2", "corn-3", "corn", "cow-feed", "cow-pen", "cream", "dairy", "egg",
		"feed-mill", "grass-tile", "milk", "order-board", "order-stall", "plot-empty", "silo", "strawberries-1",
		"strawberries-2", "strawberries-3", "strawberries", "strawberry-cake", "veggie-crate", "wheat-1", "wheat-2", "wheat-3",
		"wheat", "xp",
	];
	const kitUrl = document.currentScript.src;
	const placeholder = (name) => new URL(`placeholder/${name}.svg`, kitUrl).href;
	// The pages write these addresses into markup, so only a parsed http(s) URL gets through: URL
	// percent-encodes ", < and > in a path, and ' is encoded here.
	const readArt = () => {
		const given = new URLSearchParams(location.search).get("art");
		if (!given) return "";
		const url = URL.canParse(given) ? new URL(given) : null;
		if (!url || !/^https?:$/.test(url.protocol)) {
			console.warn("?art= is not an http(s) URL: showing placeholders.");
			return "";
		}
		return (url.origin + url.pathname).replaceAll("'", "%27").replace(/\/$/, "");
	};
	const art = readArt();
	const fallbacks = new Map();
	const sprites = {};
	for (const name of names) {
		const svg = placeholder(name);
		if (art === "") {
			sprites[name] = { real: false, src: svg };
			continue;
		}
		const src = `${art}/${name}.webp`;
		sprites[name] = { real: true, src };
		fallbacks.set(src, svg);
		const probe = new Image();
		probe.addEventListener("error", () => (sprites[name] = { real: false, src: svg }));
		probe.src = src;
	}
	// Error events don't bubble, so listen in the capture phase, for every <img> the pages draw.
	document.addEventListener(
		"error",
		(e) => {
			const svg = fallbacks.get(e.target.currentSrc || e.target.src);
			if (svg) e.target.src = svg;
		},
		true,
	);
	globalThis.SPRITES = sprites;
}
