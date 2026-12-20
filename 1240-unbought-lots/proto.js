/* global document, addEventListener, requestAnimationFrame, setTimeout, clearTimeout */
// PROTOTYPE, throwaway (#1240), approved: C with the tag below the lot (admin, 20 Dec 2026). Lots for
// sale on the farm map: a lot you can buy at your Level shows a ghost of its building inside a dashed,
// round-cornered outline, and a "Buy · price" tag under its front corner that opens downward into a
// small offer card; a locked lot is only a faint outline, and a tap on it says which Level opens it.
// The map's places, zoom and HUD copy main at d5f54ed8 (lots.ts, view.ts, hud/index.tsx) through
// #1231's prototype: stand-ins, don't build them from here. Prices, Levels and recipes are the game's
// content (packages/sim/src/content).
{
	const S = globalThis.SPRITES;
	const src = (n) => S[n]?.src ?? "";

	// ---------- the map ----------
	const tile = { w: 128, h: 74 };
	const FIXED = [
		{ kind: "plot", col: 3, row: 1, fp: 1, sprite: "wheat-3" },
		{ kind: "plot", col: 4, row: 1, fp: 1, sprite: "wheat-2" },
		{ kind: "plot", col: 6, row: 1, fp: 1, sprite: "plot-empty" },
		{ kind: "plot", col: 2, row: 2, fp: 1, sprite: "wheat-3" },
		{ kind: "plot", col: 4, row: 3, fp: 1, sprite: "plot-empty" },
		{ kind: "plot", col: 5, row: 3, fp: 1, sprite: "wheat-1" },
		{ kind: "barn", col: 0, row: 1, fp: 2, sprite: "barn-building", label: "Barn" },
		{ kind: "stall", col: 1, row: 6, fp: 1, sprite: "order-stall", label: "Order stall" },
	];
	// The five lots for sale, in content order. `makes` is the first recipe or the pen's feed and
	// product; `more` is the one fact the dialog adds.
	const SALE = {
		mill: { col: -1, row: 4, fp: 1, sprite: "feed-mill", name: "Feed mill", price: 30, level: 2, makes: ["wheat", "chicken-feed"], words: "Makes chicken feed from wheat", more: "2 slots. Cow feed from corn at Level 3." },
		chicken: { col: 5, row: 5, fp: 2, sprite: "chicken-pen", name: "Chicken pen", price: 30, level: 2, makes: ["chicken-feed", "egg"], words: "Chickens lay eggs when fed chicken feed", more: "3 chickens, an egg each every 3 min." },
		bakery: { col: 3, row: -1, fp: 2, sprite: "bakery", name: "Bakery", price: 50, level: 3, makes: ["wheat", "bread"], words: "Bakes bread from wheat", more: "2 slots. Cookies once it's upgraded." },
		cow: { col: 7, row: -2, fp: 2, sprite: "cow-pen", name: "Cow pen", price: 80, level: 4, makes: ["cow-feed", "milk"], words: "Cows give milk when fed cow feed", more: "2 cows, milk each every 5 min." },
		dairy: { col: 9, row: 3, fp: 2, sprite: "dairy", name: "Dairy", price: 80, level: 4, makes: ["milk", "cream"], words: "Makes cream from milk", more: "2 slots. Butter and cheese once it's upgraded." },
	};
	const GOOD = { wheat: "wheat", "chicken-feed": "chicken feed", egg: "eggs", bread: "bread", "cow-feed": "cow feed", milk: "milk", cream: "cream" };
	const box = (l) => ({ x: ((l.col - (l.row + l.fp - 1)) * tile.w) / 2, y: ((l.col + l.row) * tile.h) / 2, w: tile.w * l.fp, h: tile.h * l.fp });
	const bounds = (bs) => {
		const x = Math.min(...bs.map((b) => b.x));
		const y = Math.min(...bs.map((b) => b.y));
		return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
	};
	const starting = bounds(FIXED.map(box));
	const all = bounds([...FIXED, ...Object.values(SALE)].map(box));
	const frameH = starting.h + tile.w;
	const frame = { cx: all.x + all.w / 2, cy: all.y + (all.h - frameH) / 2 + frameH / 2, w: starting.w, h: frameH };
	const mapBox = (phone) => (phone ? { x: 0, y: 76, w: 360 - 76, h: 720 - 76 } : { x: 0, y: 84, w: 1024, h: 680 - 84 - 88 });
	const camera = (phone) => {
		const m = mapBox(phone);
		const s = Math.min(3, Math.max(0.6, 0.875 * Math.min(m.w / frame.w, m.h / frame.h)));
		return { s, x: m.x + m.w / 2 - frame.cx * s, y: m.y + m.h / 2 - frame.cy * s };
	};
	const artSize = (l, img) => {
		if (S[l.sprite]?.real && img?.naturalWidth) return { w: img.naturalWidth / 6, h: img.naturalHeight / 6 };
		return { w: tile.w * l.fp, h: tile.w * l.fp };
	};

	// ---------- state ----------
	const STATES = {
		l1: { label: "Level 1, 40 coins", level: 1, coins: 40, owned: [] },
		l2: { label: "Level 2, 240 coins", level: 2, coins: 240, owned: [] },
		short: { label: "Level 2, 20 coins", level: 2, coins: 20, owned: [] },
		l4: { label: "Level 4, 300 coins, three bought", level: 4, coins: 300, owned: ["mill", "chicken", "bakery"] },
	};
	const st = { level: 2, coins: 240, owned: new Set(), open: null, tip: null, popped: null };
	const views = new Map();
	const isOpen = (id) => st.level >= SALE[id].level; // its Level is reached: it can be bought now
	const reason = (id) => {
		const l = SALE[id];
		if (st.level < l.level) return `Reach <b>Level ${l.level}</b> to buy this.`;
		const short = l.price - st.coins;
		if (short > 0) return `You need <b>${short} more ${short === 1 ? "coin" : "coins"}</b>. Deliver orders to earn them.`;
		return null;
	};

	// ---------- pictures ----------
	const ic = {
		lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
		arrow: '<svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
		info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
		plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg>',
		minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
		locate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
		x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
	};
	const coin = () => `<img class="coin" src="${src("coins")}" alt="">`;
	const makes = (id) => {
		const [from, to] = SALE[id].makes;
		return `<p class="makes"><span class="sr">${SALE[id].words}.</span><span class="flow" aria-hidden="true"><img src="${src(from)}" alt="">${GOOD[from]}</span>${ic.arrow}<span class="flow" aria-hidden="true"><img src="${src(to)}" alt="">${GOOD[to]}</span></p>`;
	};
	const lotName = (id) => {
		const l = SALE[id];
		if (!isOpen(id)) return `${l.name}, for sale, opens at Level ${l.level}`;
		return `${l.name}, for sale: ${l.price} coins`;
	};

	// ---------- drawing ----------
	const scenes = () => [...document.querySelectorAll("#stage .scene")];
	const isPhone = (scene) => scene.closest(".phone") !== null;
	const view = (scene) => views.get(scene) ?? camera(isPhone(scene));
	const applyView = (scene, glide = false) => {
		const c = view(scene);
		const g = scene.querySelector(".ground");
		g.classList.toggle("glide", glide);
		g.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.s})`;
		scene.style.setProperty("--s", String(c.s));
	};
	const ground = () => {
		const g = { x: -1600, y: -1200, w: 3600, h: 2800 };
		const at = (dx, dy) => `${dx - g.x}px ${dy - g.y}px`;
		const url = `url("${src("grass-tile")}")`;
		return `<div class="grass" style="left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;background-image:${url},${url};background-size:${tile.w}px ${tile.h}px;background-position:${at(0, 0)},${at(tile.w / 2, tile.h / 2)}"></div>`;
	};
	const basket = () => {
		const s = S["props/carrot_basket_1"];
		if (!s) return "";
		const [col, row, size] = [1.8125, 5.9375, 0.7];
		const x = ((col - row) * tile.w) / 2 + tile.w / 2;
		const y = ((col + row) * tile.h) / 2 + tile.h / 2;
		const [w, h] = [(446 / 6) * size, (373 / 6) * size];
		return `<img class="prop" src="${s.src}" alt="" style="left:${x - w / 2}px;top:${y - h}px;width:${w}px;height:${h}px;z-index:7">`;
	};
	const depth = (l) => l.col + l.row + 2 * (l.fp - 1);
	const lotTag = (l, attrs, label) => {
		const b = box(l);
		return `<button class="lot ${attrs.cls}" ${attrs.data} style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;z-index:${depth(l)}"${label ? ` aria-label="${label}"` : ""}><img src="${src(l.sprite)}" alt=""></button>`;
	};
	// The footprint's diamond with rounded corners (admin, round 2): each corner is cut `k` of the way
	// along both its edges and joined by a curve through the corner.
	const diamond = (w, h, k = 0.2) => {
		const p = [[w / 2, 1], [w - 1, h / 2], [w / 2, h - 1], [1, h / 2]];
		const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
		const parts = p.map((c, i) => {
			const [a, b] = [along(c, p[(i + 3) % 4], k), along(c, p[(i + 1) % 4], k)];
			return `${i ? "L" : "M"}${a.join(" ")} Q${c.join(" ")} ${b.join(" ")}`;
		});
		return `${parts.join(" ")} Z`;
	};

	const build = (scene) => {
		const phone = isPhone(scene);
		scene.innerHTML = `
			<div class="ground">${ground()}<div class="outlines"></div>${basket()}
				${FIXED.map((l, i) => lotTag(l, { cls: l.kind, data: `data-fixed="${i}"` }, l.label)).join("")}
				${Object.entries(SALE).map(([id, l]) => lotTag(l, { cls: "sale", data: `data-lot="${id}" data-act="lot" aria-haspopup="dialog"` }, "")).join("")}
				<div class="labels"></div>
			</div>
			<div class="hud">
				<div class="top"><div class="me"><span class="face">P<span class="lvl"></span></span><span class="me-plate"><span class="me-line"><b>Poppy</b><span>16 / 40 XP</span></span><span class="track"><span class="fill"></span></span></span></div>
				<p class="tally"><span class="hud-piece"><img src="${src("coins")}" alt=""></span><span class="hud-pill coins-n"></span></p></div>
				<div class="tiles"><button class="icon-btn info-btn" aria-label="About this game">${ic.info}</button><button class="tile-btn orders" aria-label="Orders"><span class="tile"><img src="${src("veggie-crate")}" alt=""></span></button><button class="tile-btn" aria-label="Storage"><span class="tile"><img src="${src("barn")}" alt=""></span></button></div>
			</div>
			${phone ? "" : `<span class="tray corner"><button class="icon-btn" data-act="zoom-in" aria-label="Zoom in">${ic.plus}</button><button class="icon-btn" data-act="zoom-out" aria-label="Zoom out">${ic.minus}</button><button class="icon-btn" data-act="recentre" aria-label="Recentre">${ic.locate}</button></span>`}`;
		for (const img of scene.querySelectorAll(".lot > img")) {
			const fit = () => {
				const btn = img.parentElement;
				const l = btn.dataset.lot ? SALE[btn.dataset.lot] : FIXED[btn.dataset.fixed];
				const a = artSize(l, img);
				Object.assign(img.style, { width: `${a.w}px`, height: `${a.h}px` });
			};
			img.addEventListener("load", fit);
			fit();
		}
		applyView(scene);
		drag(scene);
		scene.addEventListener("click", (e) => onClick(scene, e));
	};

	// The tag's place: its top 4 map px under the footprint's front (bottom) corner (admin, round 2).
	const labelAt = (id) => {
		const b = box(SALE[id]);
		return { x: b.x + b.w / 2, y: b.y + b.h + 4 };
	};
	// Only a lot whose Level is reached has a tag; a locked lot is its faint outline alone.
	const labelHtml = (id) => {
		const l = SALE[id];
		if (!isOpen(id)) return "";
		const at = labelAt(id);
		return `<span class="label buy-pill" style="left:${at.x}px;top:${at.y}px"><button data-act="lot" data-lot="${id}" tabindex="-1" aria-hidden="true"><span class="badge lifted"><b>Buy</b>${coin()}${l.price}</span></button></span>`;
	};
	const draw = (scene) => {
		// Outlines, under every lot, in a layer of their own (#952).
		scene.querySelector(".outlines").innerHTML = Object.entries(SALE)
			.filter(([id]) => !st.owned.has(id))
			.map(([id, l]) => {
				const b = box(l);
				return `<svg class="outline ${isOpen(id) ? "open" : "locked"}" width="${b.w}" height="${b.h}" style="left:${b.x}px;top:${b.y}px" aria-hidden="true"><path d="${diamond(b.w, b.h)}"/></svg>`;
			})
			.join("");
		for (const btn of scene.querySelectorAll(".lot[data-lot]")) {
			const id = btn.dataset.lot;
			const owned = st.owned.has(id);
			btn.classList.toggle("sale", !owned);
			btn.classList.toggle("open", !owned && isOpen(id));
			btn.classList.toggle("pop", st.popped === id);
			btn.dataset.act = owned ? "" : "lot";
			btn.setAttribute("aria-label", owned ? SALE[id].name : lotName(id));
			if (owned) {
				btn.removeAttribute("aria-haspopup");
				btn.removeAttribute("aria-expanded");
			} else btn.setAttribute("aria-expanded", String(st.open === id));
		}
		scene.querySelector(".labels").innerHTML = Object.keys(SALE)
			.filter((id) => !st.owned.has(id) && st.open !== id)
			.map(labelHtml)
			.join("") + offerHtml() + tipHtml();
		scene.querySelector(".lvl").textContent = String(st.level);
		scene.querySelector(".coins-n").textContent = st.coins.toLocaleString("en");
		// Keyboard users land on Buy (or the close when Buy is off); a press with a pointer moves no focus.
		const offer = scene.querySelector(".offer");
		if (offer && st.byKey && !offer.contains(document.activeElement)) (offer.querySelector(".btn.primary:not(:disabled)") ?? offer.querySelector(".close")).focus({ preventScroll: true });
	};

	// The tag opened into the offer, downward from the tag's place, in map space (never below real size).
	const offerHtml = () => {
		const id = st.open;
		if (!id) return "";
		const l = SALE[id];
		const at = labelAt(id);
		const why = reason(id);
		return `<div class="offer" style="left:${at.x}px;top:${at.y}px"><div class="card" role="dialog" aria-label="${l.name}">
			<div class="head"><h3>${l.name}</h3><button class="icon-btn sm close" data-act="close" aria-label="Close ${l.name}">${ic.x}</button></div>
			${makes(id)}
			<button class="btn primary" data-act="buy" data-lot="${id}"${why ? " disabled" : ""}>Buy ${coin()} ${l.price}</button>
			${why ? `<p class="reason">${why}</p>` : ""}</div></div>`;
	};
	const tipHtml = () => {
		if (!st.tip) return "";
		const l = SALE[st.tip];
		const at = labelAt(st.tip);
		return `<span class="tip" role="status" style="left:${at.x}px;top:${at.y}px">${ic.lock}${l.name} opens at Level ${l.level}</span>`;
	};
	// Brings a lot in: its middle across and 0.3 down the map's box, so the offer opening under it has
	// room and the lot stays in view above it.
	const toLot = (scene, id) => {
		const l = SALE[id];
		const b = box(l);
		const c = view(scene);
		const m = mapBox(isPhone(scene));
		const tall = 0.3;
		views.set(scene, { s: c.s, x: m.x + m.w / 2 - (b.x + b.w / 2) * c.s, y: m.y + m.h * tall - (b.y + b.h / 2) * c.s });
		applyView(scene, true);
	};

	// ---------- input ----------
	let tipTimer = 0;
	const onClick = (scene, e) => {
		if (scene.dataset.dragged === "1") return;
		st.byKey = e.detail === 0;
		const t = e.target.closest("[data-act]");
		if (!t) {
			if (st.open) close();
			return;
		}
		const act = t.dataset.act;
		if (act === "lot") {
			const id = t.dataset.lot;
			if (!isOpen(id)) {
				st.open = null;
				st.tip = id;
				clearTimeout(tipTimer);
				tipTimer = setTimeout(() => {
					st.tip = null;
					drawAll();
				}, 2400);
			} else {
				st.tip = null;
				st.open = st.open === id ? null : id;
				if (st.open) toLot(scene, id);
			}
		} else if (act === "close" && (t.tagName === "BUTTON" || e.target === t)) st.open = null;
		else if (act === "buy") {
			const id = t.dataset.lot;
			st.coins -= SALE[id].price;
			st.owned.add(id);
			st.open = null;
			st.popped = id;
		} else if (act === "zoom-in" || act === "zoom-out") zoom(scene, act === "zoom-in" ? 1.25 : 0.8);
		else if (act === "recentre") {
			views.delete(scene);
			applyView(scene, true);
		}
		drawAll();
	};
	const close = () => {
		st.open = null;
		drawAll();
	};
	const zoom = (scene, k) => {
		const c = view(scene);
		const m = mapBox(isPhone(scene));
		const [mx, my] = [m.x + m.w / 2, m.y + m.h / 2];
		const s = Math.min(3, Math.max(0.6, c.s * k));
		const f = s / c.s;
		views.set(scene, { s, x: mx - (mx - c.x) * f, y: my - (my - c.y) * f });
		applyView(scene, true);
	};
	const drag = (scene) => {
		scene.addEventListener("pointerdown", (e) => {
			if (e.target.closest(".hud, .tray, .buy-scrim, .pop-slot, .offer")) return;
			const c0 = view(scene);
			const [x0, y0] = [e.clientX, e.clientY];
			const zoomOf = Number(scene.closest(".frame")?.style.zoom || 1);
			scene.dataset.dragged = "0";
			const move = (m) => {
				const [dx, dy] = [(m.clientX - x0) / zoomOf, (m.clientY - y0) / zoomOf];
				if (scene.dataset.dragged === "0" && Math.hypot(dx, dy) < 4) return;
				scene.dataset.dragged = "1";
				scene.classList.add("dragging");
				views.set(scene, { ...c0, x: c0.x + dx, y: c0.y + dy });
				applyView(scene);
			};
			const up = () => {
				scene.classList.remove("dragging");
				scene.removeEventListener("pointermove", move);
				requestAnimationFrame(() => (scene.dataset.dragged = "0"));
			};
			scene.addEventListener("pointermove", move);
			scene.addEventListener("pointerup", up, { once: true });
			scene.addEventListener("pointercancel", up, { once: true });
		});
	};

	// ---------- page ----------
	const report = () => {
		const r = globalThis.ROUTE();
		const forSale = Object.keys(SALE).filter((id) => !st.owned.has(id));
		const now = forSale.filter(isOpen);
		document.querySelector("#state").innerHTML = `<b>Level ${st.level}, ${st.coins.toLocaleString("en")} coins.</b> ${forSale.length} lots for sale, ${now.length} at your Level${now.length ? ` (${now.map((id) => SALE[id].name.toLowerCase()).join(", ")})` : ""}.${st.open ? ` ${SALE[st.open].name} open.` : ""}`;
		for (const b of document.querySelectorAll("[data-state]")) b.setAttribute("aria-pressed", String(b.dataset.state === r.state));
	};
	const drawAll = () => {
		for (const s of scenes()) {
			if (!s.firstChild) build(s);
			draw(s);
		}
		st.popped = null;
		report();
	};
	const route = () => {
		const r = globalThis.ROUTE();
		if (r.frame) {
			document.body.dataset.solo = "";
			document.querySelector("#stage").dataset.show = r.frame;
		} else delete document.body.dataset.solo;
		const s = STATES[r.state];
		Object.assign(st, { level: s.level, coins: s.coins, owned: new Set(s.owned), open: null, tip: null });
		if (r.open && !st.owned.has(r.open) && isOpen(r.open)) st.open = r.open;
		views.clear();
		drawAll();
		if (st.open) {
			for (const sc of scenes()) toLot(sc, st.open);
			for (const sc of scenes()) sc.querySelector(".ground").classList.remove("glide");
			drawAll();
		}
	};

	document.querySelector("#states").innerHTML = Object.entries(STATES).map(([id, x]) => `<button class="chip" data-state="${id}">${x.label}</button>`).join("");
	document.querySelector("#states").addEventListener("click", (e) => {
		const b = e.target.closest("[data-state]");
		if (b) globalThis.GO({ state: b.dataset.state, open: null });
	});
	document.querySelector(".try").addEventListener("click", (e) => {
		if (!e.target.closest('[data-act="recentre-all"]')) return;
		for (const s of scenes()) {
			views.delete(s);
			applyView(s, true);
		}
	});
	document.querySelector("#addresses").innerHTML = `<table><thead><tr><th>Farm</th>${["c", "c1"].map((x) => `<th>${x.toUpperCase()} phone</th><th>${x.toUpperCase()} desktop</th>`).join("")}</tr></thead><tbody>${Object.keys(STATES)
		.map((id) => `<tr><td>${id}</td>${["c", "c1"].map((x) => ["phone", "desktop"].map((f) => `<td><a href="#${x}-${f}-${id}">#${x}-${f}-${id}</a></td>`).join("")).join("")}</tr>`)
		.join("")}</tbody></table>`;
	addEventListener("keydown", (e) => {
		if (e.key === "Escape" && st.open) close();
	});
	addEventListener("hashchange", route);
	route();
	document.fonts?.ready.then(() => drawAll());
}
