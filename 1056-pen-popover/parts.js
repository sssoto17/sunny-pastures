// (globals: browser)
// PROTOTYPE, throwaway (#1056), draft 2. The map at the game's own sizes (main at dbf07292):
// - a tile is 128 × 74 px (lots.ts `tileSize`); a prop's bottom centre stands at the middle of
//   its tile, `((col - row) × 64 + 64, (col + row) × 37 + 37)` (decorations.ts `findPoint`);
// - a prop is drawn at its natural size × 1/6 × its `size` (decorations.ts `placeProp`);
// - the pens are their parts since #952: the props table, copied as it is on main.
// - the camera is the game's starting view: the starting frame (plots, barn, order stall; 768 ×
//   461 px, centred on (224, 277.5)) fills 0.875 of the part the HUD leaves the map, clamped to
//   0.6 to 3 (view.ts `frameRect`): 0.964 at 1024 × 680, 0.6 at 360 × 720.
// Natural sizes are the real files' pixel sizes, so the stand-ins take the same room as the art.
{
	const tile = { w: 128, h: 74 };
	const point = (col, row) => ({ x: (col - row) * (tile.w / 2) + tile.w / 2, y: (col + row) * (tile.h / 2) + tile.h / 2 });
	const natural = {
		grain_bin_1: [607, 565], feed_trough_1: [643, 482], haystack_1: [750, 573], empty_sack_1: [434, 292],
		filled_sack_1: [229, 224], stone_wall_straight_1: [862, 733], water_tank_1: [326, 340],
		stone_wall_corner_1: [909, 506], wooden_fence_1: [431, 389], pitchfork_1: [484, 519],
		manure_pile_1: [859, 575], straw_cart_1: [447, 481], milk_can_1: [274, 310], hay_storehouse_2: [1738, 1433],
	};
	// decorations.ts, "The chicken pen's parts, then its decorations" and the cow pen's: all are
	// drawn once the pen is bought. The sixth field marks a decoration: drawn with the pen, but never
	// part of it, so it takes no press (no `isPart`).
	const table = {
		chicken: { col: 5, row: 5, props: [
			["grain_bin_1", 5.78125, 5.09375, 0.9], ["feed_trough_1", 5.15625, 6.46875, 0.99], ["haystack_1", 6.9375, 5.375, 0.89],
			["empty_sack_1", 6, 6.75, 0.66], ["filled_sack_1", 4.90625, 5.53125, 1], ["stone_wall_straight_1", 4.9375, 6.4375, 0.81, false, true],
			["water_tank_1", 4.734375, 5.234375, 1, false, true]] },
		cow: { col: 7, row: -2, props: [
			["stone_wall_corner_1", 8.875, -0.1875, 0.9], ["wooden_fence_1", 6.5, -0.5, 1], ["wooden_fence_1", 6.59375, -1.28125, 1],
			["wooden_fence_1", 7.75, -2.25, 1, true], ["feed_trough_1", 7, -1, 0.9], ["pitchfork_1", 7.6875, -2.1875, 0.66],
			["manure_pile_1", 9.25, -2, 1, false, true], ["straw_cart_1", 8.34375, 0.40625, 1, false, true], ["milk_can_1", 6.09375, -0.21875, 0.98, false, true],
			["hay_storehouse_2", 7, -3.5, 1, true, true]] },
	};
	// A stand-in for a prop with no art in the kit: a soft block of the prop's size, no real art.
	const tints = { grain_bin_1: "#c9a46a", feed_trough_1: "#a8784a", haystack_1: "#e3c36b", empty_sack_1: "#d9c8a4", filled_sack_1: "#cdb387",
		stone_wall_straight_1: "#a9a39a", water_tank_1: "#8fb3c4", stone_wall_corner_1: "#a9a39a", wooden_fence_1: "#b48a5e", pitchfork_1: "#8a6a4a",
		manure_pile_1: "#7d6248", straw_cart_1: "#c59a5c", milk_can_1: "#cfd6da", hay_storehouse_2: "#b07a4e" };
	const standIn = (name) => {
		const [w, h] = natural[name];
		return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><ellipse cx="${w / 2}" cy="${h * 0.86}" rx="${w * 0.46}" ry="${h * 0.12}" fill="#000" opacity=".12"/><rect x="${w * 0.08}" y="${h * 0.1}" width="${w * 0.84}" height="${h * 0.78}" rx="${Math.min(w, h) * 0.16}" fill="${tints[name]}" stroke="#665b4d" stroke-width="${Math.max(w, h) * 0.02}"/></svg>`)}`;
	};
	const S = globalThis.SPRITES;
	// The pen's footprint's bottom corner: where a lot's picture stands (lots.ts `findFootprintBox`).
	const corner = ({ col, row }) => point(col + 0.5, row + 1.5);
	// Each pen is laid out round the chicken pen's place, so both show in the same spot.
	const home = corner(table.chicken);
	const layout = (kind) => {
		const { props } = table[kind];
		const at = corner(table[kind]);
		const parts = props.map(([name, col, row, size, flip, isDecor]) => {
			const p = point(col, row);
			const [nw, nh] = natural[name];
			const w = (nw / 6) * size;
			const h = (nh / 6) * size;
			return { name, src: S[`props/${name}`]?.src ?? standIn(name), x: p.x - at.x + home.x - w / 2, y: p.y - at.y + home.y - h, w, h, flip: flip === true, isDecor: isDecor === true, depth: Math.floor(col + row), sum: col + row };
		});
		// The pen's box is round its parts alone; its decorations may stand outside it.
		const own = parts.filter((p) => !p.isDecor);
		const left = Math.min(...own.map((p) => p.x));
		const top = Math.min(...own.map((p) => p.y));
		const right = Math.max(...own.map((p) => p.x + p.w));
		const bottom = Math.max(...own.map((p) => p.y + p.h));
		// As the game (decorations.ts, #1205): by depth, then by the exact `col + row`, then the table's order.
		parts.sort((a, b) => a.depth - b.depth || a.sum - b.sum);
		return { box: { x: left, y: top, w: right - left, h: bottom - top }, parts: parts.map((p) => ({ ...p, x: p.x - left, y: p.y - top })) };
	};
	// The feed mill (col -1, row 4, footprint 1): its art at 1/6 of 788 × 1030, bottom centre on
	// its footprint's bottom corner (picture.tsx). Its placeholder is a square a lot wide.
	const millCorner = corner({ col: -1.5, row: 3.5 });
	const millReal = S["feed-mill"]?.real === true;
	const mill = millReal ? { w: 788 / 6, h: 1030 / 6 } : { w: 128, h: 128 };
	// Two plots of wheat, for the farm round the pen: (4, 3) and (5, 3).
	const plots = [[4, 3], [5, 3], [2, 2], [6, 1]].map(([c, r]) => point(c, r));
	const frame = { cx: 224, cy: 277.5 };
	// What the HUD leaves the map (hud/index.tsx `mapBoxClass`): desktop 84 px top, 88 px bottom;
	// phone 76 px top, 76 px right.
	const cameras = {
		desktop: { s: Math.min(3, Math.max(0.6, 0.875 * Math.min(1024 / 768, (680 - 84 - 88) / 461))), mx: 512, my: 84 + (680 - 84 - 88) / 2 },
		phone: { s: Math.min(3, Math.max(0.6, 0.875 * Math.min((360 - 76) / 768, (720 - 76) / 461))), mx: (360 - 76) / 2, my: 76 + (720 - 76) / 2 },
	};
	for (const c of Object.values(cameras)) Object.assign(c, { x: c.mx - frame.cx * c.s, y: c.my - frame.cy * c.s });
	// Version G (draft 3): where the animals stand, on open ground inside each pen, bottom centre at
	// these tiles, in the order they were bought. Not decided in the game: #1238 asks how many and
	// where. A chicken is drawn 44 px wide, a cow 72 px (the pens' parts are 80 to 120 px).
	const spots = {
		chicken: { w: 44, at: [[5.6, 5.9], [6.4, 5.9], [6, 6.4], [6.7, 6.3], [5.4, 6.2]] },
		cow: { w: 72, at: [[7.6, -1.6], [8.4, -1.2], [7.7, -0.7]] },
	};
	const animals = (kind) => {
		const at = corner(table[kind]);
		return spots[kind].at.map(([col, row]) => {
			const p = point(col, row);
			return { x: p.x - at.x + home.x, y: p.y - at.y + home.y, w: spots[kind].w, depth: col + row };
		});
	};
	globalThis.MAP = { layout, animals, home, mill: { ...mill, x: millCorner.x - mill.w / 2, y: millCorner.y - mill.h }, plots, cameras };
}
