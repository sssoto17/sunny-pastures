/* global document, addEventListener, setTimeout, setInterval, clearInterval, clearTimeout, ResizeObserver, performance */
// The HUD prototype (#1132): fills each frame's scene for the variant kit.js put there, and wires the
// "Try it" buttons. Throwaway: state lives in each frame's scene.
{
	const sprites = globalThis.SPRITES ?? {};
	const icons = {
		x: '<path d="M18 6 6 18M6 6l12 12"/>',
		info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
		alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
		plus: '<path d="M5 12h14M12 5v14"/>',
		minus: '<path d="M5 12h14"/>',
		locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
	};
	const svg = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]}</svg>`;
	const img = (name, cls = "") => `<img class="${cls}" src="${sprites[name]?.src ?? ""}" alt="">`;

	let showBox = false;
	// Level 3 on the real Level table: 30 XP from Level 3 to Level 4.
	const everyday = { level: 3, xp: 18, need: 30, coins: 1234, orders: 2, name: "Robin" };
	// The longest name the game allows (24 characters), at the top Level, where XP still adds up.
	const late = { level: 5, xp: 1240, need: null, coins: 128450, orders: 2, name: "Bartholomew of Greenhill" };
	let farm = { ...everyday };
	let hasPicture = false;
	const NOTE = "Your farm is saved in this browser only, so clearing its data or using another browser starts a new farm.";

	// The player's component: avatar with the Level on it, the name, and the XP toward the next Level.
	const isTop = () => farm.need === null;
	const percent = () => (isTop() ? "100%" : `${(100 * farm.xp) / farm.need}%`);
	const num = (n) => n.toLocaleString("en");
	const left = () => num(farm.need - farm.xp);
	const stat = () => (isTop() ? `${num(farm.xp)} XP` : `${farm.xp} / ${farm.need} XP`);
	const face = () => `<span class="face">${hasPicture ? img("chicken") : farm.name[0]}</span>`;
	// The card's bar: the number sits in it twice, dark on the empty part and white on the green, and the green
	// layer is clipped to the XP, so each digit has its own contrast wherever the green ends.
	const tallBar = () => `<span class="xpbar" data-bar style="--p:${percent()}"><span data-stat>${stat()}</span><span class="on" aria-hidden="true" data-stat>${stat()}</span></span>`;
	const thinBar = () => `<span class="track"><span class="fill" data-fill style="width:${percent()}"></span></span>`;
	const player = () => `<button class="me" data-act="me" aria-label="${farm.name}, Level ${farm.level}, ${isTop() ? "the top Level" : `${left()} XP to Level ${farm.level + 1}`}">
		<span class="who">${face()}<span class="lvl">${farm.level}</span></span>
		<span class="plate"><span class="line"><b>${farm.name}</b><span data-stat>${stat()}</span></span>${thinBar()}</span></button>`;

	// The XP card. Level 4's unlocks and the ways to earn XP are the game's own.
	const pics = (items) => `<ul class="pics">${items.map(([p, t]) => `<li>${img(p)}<span>${t}</span></li>`).join("")}</ul>`;
	const cardHtml = (canClose) => `<div class="xp">${tallBar()}${canClose ? `<button class="icon-btn" aria-label="Close" data-act="close">${svg("x")}</button>` : ""}</div>
		<p class="more">${isTop() ? "You've reached the top Level!" : `Earn ${left()} XP more to reach Level ${farm.level + 1}!`}</p>
		<div class="both">${isTop() ? "" : `<section><h4>Next level unlocks</h4>${pics([["strawberries", "Strawberries"], ["dairy", "Dairy"], ["cow-pen", "Cow pen"]])}<p class="note">Plus 40 coins, more plots, order slots and upgrades.</p></section>
		<section><h4>Earn XP</h4>${pics([["wheat", "Harvest crops"], ["egg", "Collect goods"], ["order-board", "Deliver orders"]])}</section>`}</div>`;

	const coins = () => `<p class="tally coins"><span class="hud-piece">${img("coins")}</span><span class="hud-pill" data-coins>${num(farm.coins)}</span></p>`;
	const tiles = (lead = "") => `<div class="tiles">${lead}
		<button class="tile-btn" aria-label="Orders, ${farm.orders} to deliver" data-act="orders"><span class="tile">${img("order-board")}</span><span class="badge attention">${farm.orders}</span></button>
		<button class="tile-btn" aria-label="Storage" data-act="storage" data-storage><span class="tile">${img("barn")}</span></button></div>`;
	const info = () => `<button class="icon-btn info-btn" aria-label="About this game" data-act="info">${svg("info")}</button>`;

	// Where ⓘ, the order board and Storage stand: a rail in the right corner, or a row along the bottom.
	const layouts = { portrait: "right", landscape: "right", desktop: "bottom" };
	const kindOf = (scene) => ["portrait", "landscape", "desktop"].find((k) => scene.closest(".frame").classList.contains(k));
	const lot = (name, cls, label) => `<button class="lot ${cls}" data-lot aria-label="${label}">${img(name)}</button>`;

	const drawTop = (scene) => { scene.querySelector(".top").innerHTML = player() + coins(); };
	const fill = (scene) => {
		const kind = kindOf(scene);
		const isDesktop = kind === "desktop";
		scene.dataset.l = layouts[kind];
		scene.innerHTML = `
			<div class="map" tabindex="0" role="group" aria-label="Farm map"><div class="world">
				<div class="ground"></div><div class="farm">
				${lot("order-stall", "stall", "Order stall")}${lot("bakery", "bakery", "Bakery")}${lot("chicken-pen", "pen", "Chicken pen")}
				${lot("wheat-3", "plot p0", "Wheat plot")}${lot("corn-3", "plot p1", "Corn plot")}${lot("plot-empty", "plot p2", "Empty plot")}${lot("strawberries-3", "plot p3", "Strawberry plot")}
			</div></div></div>
			<div class="area"><small>The map centres the farm in here</small></div>
			<div class="hud" aria-label="Farm status"><div class="top"></div>${tiles(info())}</div>
			${isDesktop ? `<div class="tray"><button class="icon-btn" aria-label="Zoom in" data-act="in">${svg("plus")}</button><button class="icon-btn" aria-label="Zoom out" data-act="out">${svg("minus")}</button><button class="icon-btn" aria-label="Recentre" data-act="recentre">${svg("locate")}</button></div>` : ""}
			<div class="toasts" role="region" aria-label="Notifications"></div>`;
		drawTop(scene);
		scene.querySelector(".ground").style.backgroundImage = `url("${sprites["grass-tile"]?.src}"), url("${sprites["grass-tile"]?.src}")`;
		scene.classList.toggle("show-box", showBox);
		recentre(scene);
		wireMap(scene, isDesktop);
	};

	// ---- The camera: the game's rules, cut down (map/view.ts, map/gestures.ts) ----
	const views = new WeakMap();
	const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
	const setView = (scene, v) => {
		const w = scene.offsetWidth / 2, h = scene.offsetHeight / 2;
		const next = { s: v.s, x: clamp(v.x, 0, 2 * w), y: clamp(v.y, 0, 2 * h) };
		views.set(scene, next);
		scene.querySelector(".world").style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.s})`;
	};
	// The farm fills 0.875 of the box's tighter side, centred in it, as in the game (#1039).
	const boxOf = (scene) => {
		const a = scene.querySelector(".area");
		return { w: a.offsetWidth, h: a.offsetHeight, x: a.offsetLeft + a.offsetWidth / 2, y: a.offsetTop + a.offsetHeight / 2 };
	};
	const fitScale = (b) => clamp(0.875 * Math.min(b.w / 300, b.h / 320), 0.6, 3);
	const recentre = (scene) => {
		const b = boxOf(scene);
		if (b.w > 0) setView(scene, { s: fitScale(b), x: b.x, y: b.y });
	};
	const zoomAt = (scene, factor, p) => {
		const v = views.get(scene), s = clamp(v.s * factor, 0.6, 3), r = s / v.s;
		setView(scene, { s, x: p.x - (p.x - v.x) * r, y: p.y - (p.y - v.y) * r });
	};
	const glide = (scene) => {
		scene.classList.add("glide");
		setTimeout(() => scene.classList.remove("glide"), 260);
	};
	const step = (scene, factor) => { glide(scene); zoomAt(scene, factor, boxOf(scene)); };
	// The desktop frame may be drawn smaller (CSS zoom), so client px become the scene's own px.
	const local = (scene, e) => {
		const r = scene.getBoundingClientRect(), k = scene.offsetWidth / r.width;
		return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
	};

	const wireMap = (scene, isDesktop) => {
		const map = scene.querySelector(".map");
		const fingers = new Map();
		let start = null, moved = false, lastTap = null;

		map.addEventListener("pointerdown", (e) => {
			if (e.button !== 0) return;

			fingers.set(e.pointerId, local(scene, e));
			if (fingers.size === 1) { start = local(scene, e); moved = false; }
			else moved = true;
		});
		map.addEventListener("pointermove", (e) => {
			const was = fingers.get(e.pointerId);
			if (!was) return;

			const now = local(scene, e);
			const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
			if (other) {
				const gap = (p) => Math.hypot(p.x - other.x, p.y - other.y);
				fingers.set(e.pointerId, now);
				if (gap(was) > 0) zoomAt(scene, gap(now) / gap(was), { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 });
				return;
			}
			// A press is a drag once it is 4 px from where it began, however slowly it got there.
			if (!moved && Math.hypot(now.x - start.x, now.y - start.y) < 4) return;

			if (!moved) map.setPointerCapture(e.pointerId);
			moved = true;
			scene.classList.add("dragging");
			fingers.set(e.pointerId, now);
			const v = views.get(scene);
			setView(scene, { s: v.s, x: v.x + now.x - was.x, y: v.y + now.y - was.y });
		});
		const release = (e) => {
			if (!fingers.delete(e.pointerId)) return;

			if (fingers.size === 0) scene.classList.remove("dragging");
			if (isDesktop || moved || e.type === "pointercancel" || e.target.closest("[data-lot]")) { lastTap = null; return; }

			// Phones: a double tap on the grass brings that spot to the middle, closer; at the closest, back to the whole farm.
			const p = local(scene, e), at = performance.now();
			if (lastTap && at - lastTap.at < 350 && Math.hypot(p.x - lastTap.p.x, p.y - lastTap.p.y) < 30) {
				lastTap = null;
				const v = views.get(scene), b = boxOf(scene);
				glide(scene);
				if (v.s > fitScale(b) * 2) return recentre(scene);

				const s = clamp(v.s * 1.6, 0.6, 3), r = s / v.s;
				setView(scene, { s, x: b.x - (p.x - v.x) * r, y: b.y - (p.y - v.y) * r });
			} else lastTap = { p, at };
		};
		map.addEventListener("pointerup", release);
		map.addEventListener("pointercancel", release);
		map.addEventListener("lostpointercapture", release);
		map.addEventListener("dragstart", (e) => e.preventDefault());
		// The click that ends a drag isn't a click on the lot under it.
		map.addEventListener("click", (e) => {
			const b = e.target.closest("[data-lot]");
			if (!b || (moved && e.detail > 0)) return;

			b.classList.remove("tapped");
			void b.offsetWidth;
			b.classList.add("tapped");
		});
		// The wheel zooms the desktop frame; over a phone frame it scrolls this page (a trackpad pinch zooms).
		map.addEventListener("wheel", (e) => {
			if (!isDesktop && !e.ctrlKey) return;

			e.preventDefault();
			const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1) * (e.ctrlKey ? 4 : 1);
			zoomAt(scene, Math.exp(-px * 0.0015), local(scene, e));
		}, { passive: false });
	};

	// Keys: arrows pan; + and - zoom and 0 recentres. Ctrl and Cmd stay the browser's.
	document.querySelector("#stage").addEventListener("keydown", (e) => {
		const scene = e.target.closest(".scene");
		if (!scene || e.altKey || e.ctrlKey || e.metaKey || scene.querySelector(".scrim")) return;

		const pan = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
		const v = views.get(scene);
		if (pan) { glide(scene); setView(scene, { s: v.s, x: v.x + pan[0], y: v.y + pan[1] }); }
		else if (e.key === "+" || e.key === "=") step(scene, 1.25);
		else if (e.key === "-") step(scene, 1 / 1.25);
		else if (e.key === "0") { glide(scene); recentre(scene); }
		else return;

		e.preventDefault();
	});

	const scenes = () => [...document.querySelectorAll("#stage .scene")];

	// ---- Pieces that come and go ----
	const closePop = (scene) => scene.querySelector(".pop, .scrim")?.remove();
	const pop = (scene, cls, title, body) => {
		closePop(scene);
		const el = document.createElement("div");
		el.className = `popover pop ${cls}`;
		el.setAttribute("role", "dialog");
		el.setAttribute("aria-label", title);
		el.innerHTML = `<div class="head"><h3>${title}</h3><button class="icon-btn" aria-label="Close" data-act="close">${svg("x")}</button></div>${body}`;
		scene.append(el);
		return el;
	};
	const notePop = (scene) => {
		const el = pop(scene, "note-pop", "Where your farm is saved", `<p class="note">${NOTE}</p>`);
		if (scene.dataset.l === "bottom") return;

		const top = scene.querySelector(".tiles").getBoundingClientRect().top - scene.getBoundingClientRect().top;
		el.style.top = `${(top * scene.offsetWidth) / scene.getBoundingClientRect().width}px`;
	};
	// Hover shows the card; a press keeps it open, with a close button. Phones only have the press.
	const mePop = (scene, isPinned) => {
		closePop(scene);
		const el = document.createElement("div");
		el.className = "popover pop me-pop";
		el.dataset.pinned = isPinned ? "yes" : "";
		el.setAttribute("role", isPinned ? "dialog" : "tooltip");
		el.setAttribute("aria-label", "Level and XP");
		el.innerHTML = cardHtml(isPinned);
		scene.append(el);
	};
	const storageDialog = (scene) => {
		closePop(scene);
		const scrim = document.createElement("div");
		scrim.className = "scrim";
		const goods = [["wheat", 6], ["corn", 4], ["egg", 3], ["milk", 2], ["bread", 1]];
		scrim.innerHTML = `<div class="dialog" role="dialog" aria-label="Storage"><div class="dialog-head"><h2>Barn · 16 / 50</h2><button class="icon-btn" aria-label="Close Storage" data-act="close">${svg("x")}</button></div>
			<div class="goods">${goods.map(([g, n]) => `<span>${img(g)}${n}</span>`).join("")}</div>
			</div>`;
		scene.append(scrim);
	};
	const toast = (scene, html, cls = "", ms = 3500) => {
		const t = document.createElement("div");
		t.className = `toast ${cls}`;
		t.innerHTML = html;
		scene.querySelector(".toasts").append(t);
		if (ms) setTimeout(() => t.remove(), ms);
		return t;
	};
	const firstVisit = notePop;
	const collect = (scene) => {
		const tile = scene.querySelector("[data-storage]");
		tile.classList.remove("bump");
		void tile.offsetWidth;
		tile.classList.add("bump");
		tile.querySelector(".rise")?.remove();
		tile.insertAdjacentHTML("beforeend", `<span class="rise"><span class="plus">${img("wheat")}+3</span></span>`);
	};
	const gainXp = (scene) => {
		scene.querySelector("[data-fill]")?.style.setProperty("width", percent());
		scene.querySelector("[data-bar]")?.style.setProperty("--p", percent());
		for (const el of scene.querySelectorAll("[data-stat]")) el.textContent = stat();
		const open = scene.querySelector(".me-pop");
		if (open) mePop(scene, open.dataset.pinned === "yes");
	};
	const countUp = (scene, amount) => {
		const pill = scene.querySelector("[data-coins]");
		let n = farm.coins - amount;
		const timer = setInterval(() => {
			n += 1;
			pill.textContent = n.toLocaleString("en");
			if (n >= farm.coins) clearInterval(timer);
		}, Math.max(16, 900 / amount));
		const tally = pill.closest(".tally");
		tally.querySelector(".rise")?.remove();
		tally.insertAdjacentHTML("beforeend", `<span class="rise"><span class="plus">${img("coins")}+${amount}</span></span>`);
	};

	// ---- Wiring ----
	
	const renderAll = () => scenes().forEach(fill);
	addEventListener("hashchange", renderAll);
	renderAll();

	document.querySelector(".try").addEventListener("click", (e) => {
		const b = e.target.closest("[data-do]");
		if (!b) return;

		const what = b.dataset.do;
		if (what === "inset") {
			showBox = !showBox;
			b.setAttribute("aria-pressed", String(showBox));
			scenes().forEach((s) => s.classList.toggle("show-box", showBox));
			return;
		}
		if (["late", "picture"].includes(what)) {
			const on = b.getAttribute("aria-pressed") !== "true";
			b.setAttribute("aria-pressed", String(on));
			if (what === "late") farm = { ...(on ? late : everyday) };
			if (what === "picture") hasPicture = on;
			redraw();
			return;
		}
		if (what === "coins") {
			farm.coins += 40;
			farm.xp = isTop() ? farm.xp + 4 : Math.min(farm.need - 1, farm.xp + 4);
		}
		for (const s of scenes()) {
			if (what === "first") firstVisit(s);
			if (what === "collect") collect(s);
			if (what === "coins") { countUp(s, 40); gainXp(s); }
			if (what === "refuse") toast(s, `${svg("alert")}<p>2 wheat short: harvest the fields.</p><button class="icon-btn sm" aria-label="Dismiss" data-act="dismiss">${svg("x")}</button>`, "danger");
		}
	});

	document.querySelector("#stage").addEventListener("click", (e) => {
		const b = e.target.closest("[data-act]");
		if (!b) return;

		const scene = b.closest(".scene");
		const act = b.dataset.act;
		if (act === "close") closePop(scene);
		if (act === "dismiss") b.closest(".toast")?.remove();
		if (act === "me") {
			if (scene.querySelector(".me-pop")?.dataset.pinned === "yes") closePop(scene);
			else mePop(scene, true);
		}
		if (act === "info") notePop(scene);
		if (act === "storage") storageDialog(scene);
		if (act === "in") step(scene, 1.25);
		if (act === "out") step(scene, 1 / 1.25);
		if (act === "recentre") { glide(scene); recentre(scene); }
		if (act === "orders") toast(scene, `${svg("info")}<p>The order board opens, as today.</p>`, "", 2000);
	});

	// Hover (a mouse only): the card opens after a short rest on the component and stays while the
	// pointer is on either; Escape closes it.
	let hoverTimer = 0;
	const stageEl = document.querySelector("#stage");
	stageEl.addEventListener("pointerover", (e) => {
		if (e.pointerType !== "mouse" || e.buttons > 0) return;

		const scene = e.target.closest(".scene");
		const open = scene?.querySelector(".me-pop");
		const isOver = e.target.closest(".me, .me-pop") !== null;
		clearTimeout(hoverTimer);
		if (isOver && scene && !open) hoverTimer = setTimeout(() => { if (!scene.querySelector(".me-pop")) mePop(scene, false); }, 250);
		if (!isOver) hoverTimer = setTimeout(() => { for (const el of document.querySelectorAll('.me-pop[data-pinned=""]')) el.remove(); }, 200);
	});
	stageEl.addEventListener("pointerdown", (e) => {
		const scene = e.target.closest(".scene");
		if (scene && !e.target.closest(".me, .me-pop")) scene.querySelector(".me-pop")?.remove();
	});
	document.addEventListener("keydown", (e) => { if (e.key === "Escape") scenes().forEach(closePop); });

	const redraw = () => { for (const s of scenes()) { closePop(s); drawTop(s); } };

	// "Fill my screen": on a real phone, the frame for the way it is held becomes the whole page.
	const setFull = (on) => {
		document.body.classList.toggle("full", on);
		fitDesk();
		scenes().forEach((s) => { closePop(s); recentre(s); });
	};
	document.querySelector("#fill").addEventListener("click", () => setFull(true));
	document.querySelector("#full-bar").addEventListener("click", (e) => {
		if (e.target.closest("button")) setFull(false);
	});
	addEventListener("resize", () => { if (document.body.classList.contains("full")) scenes().forEach((s) => { closePop(s); recentre(s); }); });

	// The desktop frame sits on its own row, so it may use the stage's whole width (kit.js assumes beside).
	const stage = document.querySelector("#stage");
	const fitDesk = () => {
		const isFull = document.body.classList.contains("full");
		for (const [kind, width] of [["desktop", 1024], ["landscape", 720]])
			stage.querySelector(`.frame.${kind}`).style.zoom = isFull ? "1" : String(Math.min(1, stage.clientWidth / width));
	};
	new ResizeObserver(fitDesk).observe(stage);
	document.querySelector("#widths").addEventListener("click", () => setTimeout(() => { fitDesk(); scenes().forEach(recentre); }));
}
