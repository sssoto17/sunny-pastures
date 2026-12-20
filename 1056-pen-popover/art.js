/* global console, location, Image, URL, URLSearchParams, dispatchEvent, Event */
// The pens' own art, beside ../kit/sprites.js: with ?art=<base URL> the props are
// <base URL>/props/<name>.webp, as in the game (decorations.ts), and the chicken is the
// Farm Animals HD chicken, <base URL>/farm-animals-hd/chicken.webp (the admin's choice for #1056).
// Without ?art= nothing is added: parts.js draws each prop as a soft block of its real size, and the
// chicken is the kit's placeholder. A file that fails to load falls back the same way. No art is in
// this file or this branch (README.md, "Art and fonts").
{
	const props = [
		"grain_bin_1", "feed_trough_1", "haystack_1", "empty_sack_1", "filled_sack_1", "stone_wall_straight_1", "water_tank_1",
		"stone_wall_corner_1", "wooden_fence_1", "pitchfork_1", "manure_pile_1", "straw_cart_1", "milk_can_1", "hay_storehouse_2",
	];
	const given = new URLSearchParams(location.search).get("art");
	const url = given && URL.canParse(given) ? new URL(given) : null;
	if (given && (!url || !/^https?:$/.test(url.protocol))) console.warn("?art= is not an http(s) URL: showing stand-ins.");
	if (url && /^https?:$/.test(url.protocol)) {
		const art = (url.origin + url.pathname).replaceAll("'", "%27").replace(/\/$/, "");
		const sprites = globalThis.SPRITES;
		const add = (name, path, fallback) => {
			const src = `${art}/${path}`;
			sprites[name] = { real: true, src };
			const probe = new Image();
			probe.addEventListener("error", () => {
				if (fallback) sprites[name] = fallback;
				else delete sprites[name];
				dispatchEvent(new Event("hashchange"));
			});
			probe.src = src;
		};
		for (const name of props) add(`props/${name}`, `props/${name}.webp`, null);
		add("chicken", "farm-animals-hd/chicken.webp", sprites.chicken);
	}
}
