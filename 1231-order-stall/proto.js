/* global document, addEventListener, requestAnimationFrame */
// PROTOTYPE, throwaway (#1231): the order stall's bell marker on the farm map. Approved: A, the
// gold handbell tilted left in the goods token's shape, on the stall's upper left corner. The map's places and the
// starting zoom copy main at e51d8356: lots.ts (`lots`, `findFootprintBox`, `findStartingFrame`),
// view.ts (0.875 of the map's box, 0.6 to 3) and hud/index.tsx (the map's box).
{
	const S = globalThis.SPRITES;
	const src = (n) => S[n]?.src ?? "";

	// ---------- the map ----------
	const tile = { w: 128, h: 74 };
	const LOTS = [
		{ kind: "plot", col: 3, row: 1, fp: 1, sprite: "wheat-3" },
		{ kind: "plot", col: 4, row: 1, fp: 1, sprite: "wheat-2" },
		{ kind: "plot", col: 6, row: 1, fp: 1, sprite: "plot-empty" },
		{ kind: "plot", col: 2, row: 2, fp: 1, sprite: "wheat-3" },
		{ kind: "plot", col: 4, row: 3, fp: 1, sprite: "plot-empty" },
		{ kind: "plot", col: 5, row: 3, fp: 1, sprite: "wheat-1" },
		{ kind: "bakery", col: 3, row: -1, fp: 2, sprite: "bakery", label: "Bakery" },
		{ kind: "barn", col: 0, row: 1, fp: 2, sprite: "barn-building", label: "Barn" },
		{ kind: "stall", col: 1, row: 6, fp: 1, sprite: "order-stall", label: "Order stall" },
		// Bought a few levels in; here for its goods token beside the stall, to tell the two apart.
		{ kind: "mill", col: -1, row: 4, fp: 1, sprite: "feed-mill", label: "Feed mill" },
	];
	// Every lot on main, for the starting frame (findStartingFrame centres on all of them).
	const ALL = [...LOTS, { col: 5, row: 5, fp: 2 }, { col: 7, row: -2, fp: 2 }, { col: 9, row: 3, fp: 2 }];
	const box = (l) => ({ x: ((l.col - (l.row + l.fp - 1)) * tile.w) / 2, y: ((l.col + l.row) * tile.h) / 2, w: tile.w * l.fp, h: tile.h * l.fp });
	const bounds = (bs) => {
		const x = Math.min(...bs.map((b) => b.x));
		const y = Math.min(...bs.map((b) => b.y));
		return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
	};
	const starting = bounds(LOTS.filter((l) => ["plot", "barn", "stall"].includes(l.kind)).map(box));
	const all = bounds(ALL.map(box));
	const frameH = starting.h + tile.w; // half a tile's width of headroom above and below
	const frame = { cx: all.x + all.w / 2, cy: all.y + (all.h - frameH) / 2 + frameH / 2, w: starting.w, h: frameH };
	// What the HUD leaves the map: desktop 84 px top, 88 px bottom; phone 76 px top and right.
	const mapBox = (phone) => (phone ? { x: 0, y: 76, w: 360 - 76, h: 720 - 76 } : { x: 0, y: 84, w: 1024, h: 680 - 84 - 88 });
	const camera = (phone) => {
		const m = mapBox(phone);
		const s = Math.min(3, Math.max(0.6, 0.875 * Math.min(m.w / frame.w, m.h / frame.h)));
		return { s, x: m.x + m.w / 2 - frame.cx * s, y: m.y + m.h / 2 - frame.cy * s };
	};

	// ---------- state ----------
	const COUNTS = { none: 0, one: 1, two: 2, three: 3 };
	const ORDERS = [
		{ goods: ["bread", "bread", "egg"], pay: 40 },
		{ goods: ["wheat", "wheat", "wheat"], pay: 18 },
		{ goods: ["milk", "egg"], pay: 34 },
		{ goods: ["cookies", "butter"], pay: 60 },
	];
	const st = { ready: 2, board: false, coins: 240 };
	const views = new Map();

	// ---------- pictures ----------
	// The handbell (admin, 20 Dec): a simple icon in lucide's style (24 px grid, 2 px round strokes, as
	// the UI's other icons; lucide has no handbell and no art pack we own has a bell). A knob and
	// handle, a flared bell filled with the scene's gold, a clapper below the rim. Tilted 20 deg to the
	// left at rest; the ring (proto.css, bell-ring) swings it about that tilt.
	const bell = `<span class="tilt"><svg class="bell" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		<path d="M12 17v1.5"/><circle cx="12" cy="20.5" r="1.5"/>
		<path fill="var(--color-scene-gold)" d="M5.5 17c1.4-1.6 2.3-3.8 2.3-6.7a4.2 4.2 0 0 1 8.4 0c0 2.9.9 5.1 2.3 6.7Z"/>
		<path d="M12 6.1V4.6"/><circle cx="12" cy="3" r="1.6"/></svg></span>`;
	const ic = {
		info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
		plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg>',
		minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
		locate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
		x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
	};
	const ordersWord = (n) => `${n} ${n === 1 ? "order" : "orders"}`;

	// ---------- drawing ----------
	const scenes = () => [...document.querySelectorAll("#stage .scene")];
	const isPhone = (scene) => scene.closest(".phone") !== null;
	const view = (scene) => views.get(scene) ?? camera(isPhone(scene));
	const applyView = (scene, glide = false) => {
		const v = view(scene);
		const g = scene.querySelector(".ground");
		g.classList.toggle("glide", glide);
		g.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.s})`;
		scene.style.setProperty("--s", String(v.s));
	};
	const artSize = (l, img) => {
		if (S[l.sprite]?.real && img.naturalWidth) return { w: img.naturalWidth / 6, h: img.naturalHeight / 6 };
		return { w: tile.w * l.fp, h: tile.w * l.fp };
	};
	// The grass field as the game lays it (world.ts `findGroundStyle`): the grass tile twice, the
	// second offset by half a tile, so the diamonds interlock. Wider than the farm, for panning.
	const ground = () => {
		const g = { x: -1600, y: -1200, w: 3600, h: 2800 };
		const at = (dx, dy) => `${dx - g.x}px ${dy - g.y}px`;
		const url = `url("${src("grass-tile")}")`;
		return `<div class="grass" style="left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;background-image:${url},${url};background-size:${tile.w}px ${tile.h}px;background-position:${at(0, 0)},${at(tile.w / 2, tile.h / 2)}"></div>`;
	};
	// The order stall's part (decorations.ts): a carrot basket at (1.8125, 5.9375), 0.7 of its art
	// at 1/6, bottom centre on that point (`findPoint`), drawn after the stall (same depth, 7).
	const basket = () => {
		const s = S["props/carrot_basket_1"];
		if (!s) return "";
		const [col, row, size] = [1.8125, 5.9375, 0.7];
		const x = ((col - row) * tile.w) / 2 + tile.w / 2;
		const y = ((col + row) * tile.h) / 2 + tile.h / 2;
		const [w, h] = [(446 / 6) * size, (373 / 6) * size];
		return `<img class="prop" src="${s.src}" alt="" style="left:${x - w / 2}px;top:${y - h}px;width:${w}px;height:${h}px;z-index:7">`;
	};
	const build = (scene) => {
		const phone = isPhone(scene);
		scene.innerHTML = `
			<div class="ground">${ground()}${basket()}
				${LOTS.map((l, i) => {
					const b = box(l);
					const act = l.kind === "stall" ? ' data-act="board" aria-haspopup="dialog"' : "";
					const tag = l.kind === "plot" ? "div" : "button";
					return `<${tag} class="lot ${l.kind}" data-i="${i}"${act} style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;z-index:${l.col + l.row + 2 * (l.fp - 1)}"${l.label ? ` aria-label="${l.label}"` : ""}><img src="${src(l.sprite)}" alt=""></${tag}>`;
				}).join("")}
				<div class="marker-slot" data-of="stall"></div>
				<div class="marker-slot" data-of="bakery"></div>
				<div class="marker-slot" data-of="mill"></div>
			</div>
			<div class="hud">
				<div class="top"><div class="me"><span class="face">P<span class="lvl">3</span></span><span class="me-plate"><span class="me-line"><b>Poppy</b><span>16 / 40 XP</span></span><span class="track"><span class="fill"></span></span></span></div>
				<p class="tally"><span class="hud-piece"><img src="${src("coins")}" alt=""></span><span class="hud-pill coins-n"></span></p></div>
				<div class="tiles"><button class="icon-btn info-btn" aria-label="About this game">${ic.info}</button><button class="tile-btn orders" data-act="board" aria-haspopup="dialog"><span class="tile"><img src="${src("veggie-crate")}" alt=""></span></button><button class="tile-btn" aria-label="Storage"><span class="tile"><img src="${src("barn")}" alt=""></span></button></div>
			</div>
			${phone ? "" : `<span class="tray corner"><button class="icon-btn" data-act="zoom-in" aria-label="Zoom in">${ic.plus}</button><button class="icon-btn" data-act="zoom-out" aria-label="Zoom out">${ic.minus}</button><button class="icon-btn" data-act="recentre" aria-label="Recentre">${ic.locate}</button></span>`}
			<div class="board-slot"></div>`;
		for (const img of scene.querySelectorAll(".lot > img")) {
			const fit = () => {
				const l = LOTS[img.parentElement.dataset.i];
				const a = artSize(l, img);
				Object.assign(img.style, { width: `${a.w}px`, height: `${a.h}px` });
				placeMarkers(scene);
			};
			img.addEventListener("load", fit);
			fit();
		}
		applyView(scene);
		drag(scene);
		scene.addEventListener("click", (e) => onClick(scene, e));
	};
	// Goods tokens: over the art's top, centred, as the goods token stands over its building
	// (collect.tsx). The bell (admin, 20 Dec): its middle on the stall art's upper left corner, 0.1 of
	// the art's width in from its left edge and 0.25 of its height down from its top, so it overlaps
	// the stall a little.
	const placeMarkers = (scene) => {
		for (const slot of scene.querySelectorAll(".marker-slot")) {
			const l = LOTS.find((x) => x.kind === slot.dataset.of);
			const b = box(l);
			const img = scene.querySelector(`.lot.${l.kind} > img`);
			const a = artSize(l, img);
			const corner = l.kind === "stall";
			slot.classList.toggle("corner", corner);
			slot.style.left = `${corner ? b.x + b.w / 2 - a.w / 2 + 0.1 * a.w : b.x + b.w / 2}px`;
			slot.style.top = `${corner ? b.y + b.h - a.h + 0.25 * a.h : b.y + b.h - a.h}px`;
			slot.style.zIndex = String(100 + l.col + l.row);
		}
	};
	const markerHtml = (scene) => {
		if (st.ready === 0) return "";
		const label = `Orders: ${ordersWord(st.ready)} ready to deliver`;
		return `<button class="pill-btn" data-act="board" aria-haspopup="dialog" aria-label="${label}"><span class="pill">${bell}</span></button>`;
	};
	const draw = (scene, { restart = false } = {}) => {
		const slot = scene.querySelector('.marker-slot[data-of="stall"]');
		const html = markerHtml(scene);
		const key = String(st.ready);
		if (slot.dataset.key !== key || restart) {
			const had = slot.querySelector(".pill");
			if (!html && had) {
				// The last ready order went: the marker pops away as the goods token does (#1054, 220 ms).
				had.classList.add("marker-pop");
				had.addEventListener("animationend", () => (slot.innerHTML = ""), { once: true });
			} else {
				const focused = slot.contains(document.activeElement);
				slot.innerHTML = html;
				if (focused) slot.querySelector("button")?.focus();
			}
			slot.dataset.key = key;
		}
		const bakery = scene.querySelector('.marker-slot[data-of="bakery"]');
		if (!bakery.firstChild)
			bakery.innerHTML = `<button class="pill-btn" aria-label="Collect 2 bread from the bakery"><span class="pill"><span class="piece"><img src="${src("bread")}" alt=""></span><span class="piece" style="animation-delay:90ms"><img src="${src("bread")}" alt=""></span><span class="count">×2</span></span></button>`;
		const mill = scene.querySelector('.marker-slot[data-of="mill"]');
		if (!mill.firstChild)
			mill.innerHTML = `<button class="pill-btn" aria-label="Collect 3 chicken feed from the feed mill"><span class="pill">${[0, 90, 180].map((d) => `<span class="piece" style="animation-delay:${d}ms"><img src="${src("chicken-feed")}" alt=""></span>`).join("")}<span class="count">×3</span></span></button>`;
		const stall = scene.querySelector(".lot.stall");
		stall.setAttribute("aria-label", st.ready ? `Order stall: ${ordersWord(st.ready)} ready` : "Order stall");
		const orders = scene.querySelector(".tile-btn.orders");
		orders.setAttribute("aria-label", st.ready ? `Orders, ${st.ready} to deliver` : "Orders");
		const badge = orders.querySelector(".badge");
		if (st.ready && !badge) orders.insertAdjacentHTML("beforeend", `<span class="badge attention">${st.ready}</span>`);
		else if (!st.ready) badge?.remove();
		else badge.textContent = String(st.ready);
		scene.querySelector(".coins-n").textContent = st.coins.toLocaleString("en");
		drawBoard(scene);
		placeMarkers(scene);
	};
	// A stand-in for the order board (#1147 decided its look): the ready slips first, Deliver on each.
	const drawBoard = (scene) => {
		const slot = scene.querySelector(".board-slot");
		if (!st.board) {
			slot.innerHTML = "";
			return;
		}
		if (slot.dataset.ready === String(st.ready) && slot.firstChild) return;
		slot.dataset.ready = String(st.ready);
		slot.innerHTML = `<div class="board-scrim" data-act="close-board"><div class="dialog" role="dialog" aria-modal="true" aria-label="Order board">
			<div class="dialog-head"><h2>Order board</h2><button class="icon-btn" data-act="close-board" aria-label="Close Order board">${ic.x}</button></div>
			<p class="stand-in">A stand-in: the order board's look is #1147's, not part of this prototype.</p>
			<div class="slips">${ORDERS.map((o, i) => {
				const ready = i < st.ready;
				return `<div class="slip${ready ? " ready" : ""}"><span class="goods">${o.goods.map((g) => `<img src="${src(g)}" alt="">`).join("")}</span><span>${o.pay} coins</span>${ready ? `<button class="btn primary sm" data-act="deliver">Deliver</button>` : '<span class="stand-in">Not ready</span>'}</div>`;
			}).join("")}</div></div></div>`;
		slot.querySelector(".btn, .icon-btn")?.focus();
	};

	// ---------- input ----------
	const onClick = (scene, e) => {
		if (scene.dataset.dragged === "1") return;
		const t = e.target.closest("[data-act]");
		if (!t) return;
		const act = t.dataset.act;
		if (act === "board") st.board = true;
		else if (act === "close-board" && (t.tagName === "BUTTON" || e.target === t)) st.board = false;
		else if (act === "deliver") {
			st.coins += ORDERS[0].pay;
			st.ready -= 1;
			if (st.ready === 0) st.board = false;
		} else if (act === "zoom-in" || act === "zoom-out") zoom(scene, act === "zoom-in" ? 1.25 : 0.8);
		else if (act === "recentre") {
			views.delete(scene);
			applyView(scene, true);
		}
		drawAll();
	};
	const zoom = (scene, k) => {
		const v = view(scene);
		const m = mapBox(isPhone(scene));
		const [mx, my] = [m.x + m.w / 2, m.y + m.h / 2];
		const s = Math.min(3, Math.max(0.6, v.s * k));
		const f = s / v.s;
		views.set(scene, { s, x: mx - (mx - v.x) * f, y: my - (my - v.y) * f });
		applyView(scene, true);
	};
	// A drag on the map pans it, past 4 px from the press (view.ts `dragThreshold`).
	const drag = (scene) => {
		scene.addEventListener("pointerdown", (e) => {
			if (e.target.closest(".hud, .tray, .board-scrim")) return;
			const v0 = view(scene);
			const [x0, y0] = [e.clientX, e.clientY];
			const zoomOf = Number(scene.closest(".frame")?.style.zoom || 1);
			scene.dataset.dragged = "0";
			const move = (m) => {
				const [dx, dy] = [(m.clientX - x0) / zoomOf, (m.clientY - y0) / zoomOf];
				if (scene.dataset.dragged === "0" && Math.hypot(dx, dy) < 4) return;
				scene.dataset.dragged = "1";
				scene.classList.add("dragging");
				views.set(scene, { ...v0, x: v0.x + dx, y: v0.y + dy });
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
	// Brings the stall to the middle of the map's box, a little low so its bell clears the HUD.
	const toStall = (scene, glide) => {
		const l = LOTS.find((x) => x.kind === "stall");
		const b = box(l);
		const v = view(scene);
		const m = mapBox(isPhone(scene));
		views.set(scene, { s: v.s, x: m.x + m.w / 2 - (b.x + b.w / 2) * v.s, y: m.y + m.h * 0.6 - (b.y + b.h) * v.s });
		applyView(scene, glide);
	};

	// ---------- page ----------
	const report = () => {
		document.querySelector("#state").innerHTML = `<b>${st.ready ? `${ordersWord(st.ready)} ready` : "No order ready"}</b>. ${st.ready ? "The bell rings every 4 s. " : ""}${st.coins} coins.`;
		for (const b of document.querySelectorAll("[data-state]")) b.setAttribute("aria-pressed", String(COUNTS[b.dataset.state] === st.ready));
	};
	const drawAll = (opts) => {
		for (const s of scenes()) {
			if (!s.firstChild) build(s);
			draw(s, opts);
		}
		report();
	};
	const route = () => {
		const r = globalThis.ROUTE();
		if (r.frame) {
			document.body.dataset.solo = "";
			document.querySelector("#stage").dataset.show = r.frame;
		} else delete document.body.dataset.solo;
		st.ready = COUNTS[r.state];
		st.board = r.board && st.ready >= 0;
		views.clear();
		for (const s of scenes()) s.dataset.v = r.variant;
		drawAll({ restart: true });
		if (r.panned) for (const s of scenes()) toStall(s, false);
	};

	document.querySelector("#states").innerHTML = Object.entries(COUNTS).map(([id, n]) => `<button class="chip" data-state="${id}">${n === 0 ? "None" : n}</button>`).join("");
	document.querySelector("#states").addEventListener("click", (e) => {
		const b = e.target.closest("[data-state]");
		if (b) globalThis.GO({ state: b.dataset.state, board: false });
	});
	document.querySelector(".try").addEventListener("click", (e) => {
		const b = e.target.closest("button");
		if (!b) return;
		// Part of the address, so a change of orders keeps the stall in view.
		if (b.dataset.act === "to-stall") globalThis.GO({ panned: true });
		else if (b.dataset.act === "recentre-all") globalThis.GO({ panned: false });
	});
	document.querySelector("#addresses").innerHTML = `<table><thead><tr><th>Orders ready</th><th>Phone</th><th>Desktop</th></tr></thead><tbody>${Object.keys(COUNTS)
		.map((id) => `<tr><td>${id}</td>${["phone", "desktop"].map((f) => `<td><a href="#a-${f}-${id}">#a-${f}-${id}</a> · <a href="#a-${f}-${id}-panned">panned</a></td>`).join("")}</tr>`)
		.join("")}</tbody></table>`;
	addEventListener("keydown", (e) => {
		if (e.key !== "Escape" || !st.board) return;
		st.board = false;
		drawAll();
	});
	addEventListener("hashchange", route);
	route();
	document.fonts?.ready.then(() => drawAll());
}
