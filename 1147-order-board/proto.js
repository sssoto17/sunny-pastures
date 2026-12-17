/* global document, location, addEventListener, setInterval, setTimeout, clearTimeout, ResizeObserver */
// PROTOTYPE, throwaway (#1147): the order board as slips (A3, locked 17 Dec 2026), over one farm both frames share.
// Numbers, delays, pay and phrasing are the current content's and words/'s (rules version 3).
// Addresses: #variant=a1&frame=phone&state=empty, or the same as a plain name, #a1-phone-empty (an
// artifact's link keeps only a plain name). Either shows that one frame alone.
{
	const S = globalThis.SPRITES ?? {};
	const { coin, svg } = globalThis.KIT;
	const line = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
	const ic = {
		trash: line('<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>'),
		glass: line('<path d="M5 22h14M5 2h14M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>'),
		tick: line('<path d="M20 6 9 17l-5-5"/>'),
	};
	const img = (id, cls = "") => `<img class="${cls}" src="${S[id]?.src ?? ""}" alt="">`;

	// ---------- content (packages/sim/src/content, version 3) and words ----------
	const GOODS = {
		wheat: { name: "wheat", from: "a plot", min: 2, max: 6, coins: 3, xp: 1, level: 1 },
		"chicken-feed": { name: "chicken feed", from: "the feed mill", min: 2, max: 4, coins: 4, xp: 1, level: 2 },
		egg: { name: "egg", many: "eggs", from: "the chicken pen", min: 1, max: 3, coins: 8, xp: 2, level: 2 },
		bread: { name: "bread", from: "the bakery", min: 1, max: 2, coins: 15, xp: 4, level: 3 },
		corn: { name: "corn", from: "a plot", min: 2, max: 5, coins: 6, xp: 1, level: 3 },
		"cow-feed": { name: "cow feed", from: "the feed mill", min: 2, max: 4, coins: 9, xp: 1, level: 3 },
		milk: { name: "milk", from: "the cow pen", min: 1, max: 3, coins: 12, xp: 2, level: 4 },
		cream: { name: "cream", from: "the dairy", min: 1, max: 2, coins: 25, xp: 4, level: 4 },
		butter: { name: "butter", from: "the dairy", min: 1, max: 2, coins: 55, xp: 7, level: 5 },
		cheese: { name: "cheese", from: "the dairy", min: 1, max: 2, coins: 45, xp: 8, level: 5 },
	};
	const LEVELS = [
		{ xp: 0, coins: 0, slots: 3, delivered: 120, discarded: 300 },
		{ xp: 10, coins: 20, slots: 4, delivered: 120, discarded: 300 },
		{ xp: 30, coins: 30, slots: 5, delivered: 90, discarded: 240 },
		{ xp: 60, coins: 40, slots: 7, delivered: 90, discarded: 240 },
		{ xp: 100, coins: 50, slots: 9, delivered: 60, discarded: 180 },
	];
	const nameOf = (g, n) => (n === 1 ? GOODS[g].name : (GOODS[g].many ?? GOODS[g].name));
	const timeLeft = (s) => {
		const t = Math.max(0, Math.ceil(s));
		const parts = [[Math.floor(t / 60), "min"], [t % 60, "s"]].filter(([v]) => v > 0);
		return parts.length ? parts.map(([v, u]) => `${v} ${u}`).join(" ") : "0 s";
	};
	const order = (goods) => ({ goods: Object.entries(goods), coins: Object.entries(goods).reduce((a, [g, n]) => a + n * GOODS[g].coins, 0), xp: Object.entries(goods).reduce((a, [g, n]) => a + n * GOODS[g].xp, 0) });
	const open = (goods) => ({ order: order(goods) });
	const wait = (s) => ({ refillIn: s });

	// ---------- the farms the states open on ----------
	const FARMS = {
		mixed: () => ({ coins: 214, xp: 36, store: { wheat: 9, corn: 3, egg: 2, bread: 1, "chicken-feed": 4, "cow-feed": 0 },
			board: [open({ wheat: 4, egg: 2 }), open({ bread: 2, egg: 3 }), open({ corn: 3 }), wait(48), open({ wheat: 6, "cow-feed": 2, corn: 4 })] }),
		short: () => ({ coins: 62, xp: 14, store: { wheat: 3, "chicken-feed": 1, egg: 0 },
			board: [open({ wheat: 5 }), open({ egg: 2, "chicken-feed": 3 }), open({ wheat: 4, egg: 1 }), open({ "chicken-feed": 4, wheat: 6, egg: 3 })] }),
		empty: () => ({ coins: 71, xp: 8, store: { wheat: 5 }, board: [wait(34), wait(72), wait(245)] }),
		full: () => ({ coins: 1486, xp: 268, store: { wheat: 12, corn: 6, egg: 4, milk: 3, bread: 2, cream: 1, butter: 1, cheese: 0, "chicken-feed": 5, "cow-feed": 3 },
			board: [open({ milk: 2, bread: 1 }), open({ cheese: 1, butter: 2 }), open({ wheat: 6, corn: 5, egg: 3 }), open({ cream: 2 }), open({ "cow-feed": 4 }), open({ bread: 2, milk: 3, egg: 2 }), open({ butter: 1 }), open({ "chicken-feed": 4, wheat: 5, cheese: 2 }), open({ corn: 2, cream: 1, milk: 1 })] }),
	};
	const STATES = {
		mixed: { farm: "mixed", label: "Some ready" },
		short: { farm: "short", label: "None ready" },
		empty: { farm: "empty", label: "All slots waiting" },
		full: { farm: "full", label: "Full board, 9 slots" },
		refused: { farm: "mixed", tip: 1 },
		discard: { farm: "mixed", ask: 1 },
		closed: { farm: "mixed", closed: true },
	};

	// ---------- state ----------
	let st = {};
	const load = (name) => {
		const s = STATES[name] ?? STATES.mixed;
		st = { name, ...FARMS[s.farm](), open: !s.closed, ask: s.ask ?? null, good: null, seed: 7, lock: false };
		if (s.tip !== undefined) st.good = `${s.tip}:${needs(st.board[s.tip].order).find((n) => n.short).g}`;
	};
	const level = () => LEVELS.findLastIndex((l) => st.xp >= l.xp) + 1;
	const has = (g) => st.store[g] ?? 0;
	const needs = (o) => o.goods.map(([g, need]) => ({ g, need, have: has(g), short: Math.max(0, need - has(g)) }));
	const isReady = (s) => Boolean(s?.order) && needs(s.order).every((n) => n.short === 0);
	const ready = () => st.board.flatMap((s, i) => (isReady(s) ? [i] : []));
	// As the sim words it (#1052): what is short, how many, where from.
	// The tooltip on one good (#1147): its name, or how many the farm still lacks, not how many the order asks.
	const goodTip = (n) => {
		const name = nameOf(n.g, n.short || n.need);
		return n.short ? `Missing ${n.short} ${name}` : name[0].toUpperCase() + name.slice(1);
	};
	const waits = (key) => timeLeft(LEVELS[level() - 1][key]);
	const summary = () => {
		const n = ready().length;
		if (n) return `${n} ready to deliver`;
		if (st.board.some((s) => s.order)) return "None ready yet";
		return `Next order in ${timeLeft(Math.min(...st.board.map((s) => s.refillIn)))}`;
	};

	const roll = (count) => {
		st.seed = (st.seed * 16807) % 2147483647;
		return st.seed % count;
	};
	const draw = () => {
		const left = Object.keys(GOODS).filter((g) => GOODS[g].level <= level());
		const goods = {};
		for (let k = 1 + roll(Math.min(3, left.length)); k > 0; k--) {
			const [g] = left.splice(roll(left.length), 1);
			goods[g] = GOODS[g].min + roll(GOODS[g].max - GOODS[g].min + 1);
		}
		return open(goods);
	};

	// ---------- actions ----------
	const deliver = (i, scene, from) => {
		const s = st.board[i];
		if (st.lock || !isReady(s)) return;
		const at = centre(scene, from);
		for (const [g, n] of s.order.goods) st.store[g] -= n;
		const was = { coins: st.coins, level: level() };
		st.coins += s.order.coins;
		st.xp += s.order.xp;
		for (let l = was.level; l < level(); l++) st.coins += LEVELS[l].coins;
		st.board[i] = wait(LEVELS[level() - 1].delivered);
		while (st.board.length < LEVELS[level() - 1].slots) st.board.push(draw());
		st.lock = true;
		setTimeout(() => { st.lock = false; }, 450);
		say(`Order ${i + 1} delivered: ${s.order.coins} coins and ${s.order.xp} XP.`);
		render(i);
		fountain(scene, at);
		for (const sc of scenes()) {
			countUp(sc, was.coins);
			if (level() > was.level) toast(sc, "check", `Level ${level()}: the board has ${st.board.length} slots.`, "success");
		}
	};
	const discard = (i) => {
		st.board[i] = wait(LEVELS[level() - 1].discarded);
		st.ask = null;
		say(`Order ${i + 1} discarded.`);
		render(i);
	};
	// ---------- the board: A's slips: draft 6 (a1) and the rebalanced one (a3) ----------
	const pay = (o, cls = "") => `<span class="pay ${cls}"><span class="sr">Pays ${o.coins} coins and ${o.xp} XP</span><span aria-hidden="true">${coin("sm")}${o.coins}</span><span aria-hidden="true">${img("xp")}${o.xp}</span></span>`;
	const left = (i) => `<span data-left="${i}">${timeLeft(st.board[i].refillIn)}</span>`;
	const tick = `<span class="tick">${ic.tick}</span>`;

	const slip = (s, i, v) => {
		if (!s.order) return `<li class="slip empty" tabindex="-1" data-k="slot${i}"><div class="wait">${ic.glass}<span>New order in<br>${left(i)}</span></div></li>`;
		const keep = `<button class="btn" data-do="keep" data-k="keep">Keep it</button>`;
		const drop = `<button class="btn danger" data-do="yes" data-i="${i}">Discard</button>`;
		// In A3 the bin and Deliver stand at the foot, so Keep it takes their place: a double tap discards nothing.
		if (st.ask === i) return `<li class="slip ask" role="group" aria-label="Discard order ${i + 1}?"><p>${v === "a3" ? `<b>Discard order?</b>New one in ${waits("discarded")}.` : `<b>Discard this order?</b>A new one comes in ${waits("discarded")}.`}</p>${v === "a3" ? drop + keep : keep + drop}</li>`;
		const ok = isReady(s);
		// Every order the farm can deliver is an equal choice, so each of their Delivers is barn red.
		const tone = ok ? "primary" : "";
		return `<li class="slip ${ok ? "ready" : ""}" aria-label="Order ${i + 1}${ok ? ", ready to deliver" : ""}">
			<ul class="goods">${needs(s.order).map((n) => `<li><button class="good-cell ${n.short ? "short" : "met"}" data-do="good" data-good="${i}:${n.g}" data-k="good${i}:${n.g}" aria-label="${goodTip(n)}. Have ${n.have}, need ${n.need}."><span class="pic">${img(n.g)}${n.short ? "" : tick}</span><span class="have ${n.have > 99 ? "long" : ""}"><b>${n.have}</b>/${n.need}</span></button></li>`).join("")}</ul>
			${pay(s.order)}
			<div class="acts"><button class="icon-btn bin" data-do="ask" data-i="${i}" aria-label="Discard order ${i + 1}">${ic.trash}</button><button class="btn ${tone}" data-do="deliver" data-i="${i}" data-k="slot${i}" ${ok ? "" : "disabled"}>Deliver</button></div></li>`;
	};

	const dock = (v) => `<div class="dock-head"><div><h3>Orders</h3><p data-summary>${summary()}</p></div>
		<button class="icon-btn" data-do="close" aria-label="Close Orders">${svg("x")}</button></div>
		<div class="dock-body"><ul class="slips" aria-label="Orders">${st.board.map((s, i) => slip(s, i, v)).join("")}</ul></div>`;

	// ---------- the scene: the map and the HUD locked in #1132 ----------
	const LOTS = [
		...[[3, 1], [4, 1], [6, 1], [2, 2], [4, 3], [5, 3]].map(([col, row], k) => ({ art: ["wheat-3", "wheat-2", "plot-empty", "wheat-1", "wheat-3", "plot-empty"][k], col, row, f: 1, level: 1, start: true })),
		{ art: "chicken-pen", col: 5, row: 5, f: 2, level: 2 }, { art: "cow-pen", col: 7, row: -2, f: 2, level: 4 },
		{ art: "feed-mill", col: -1, row: 4, f: 1, level: 2 }, { art: "bakery", col: 3, row: -1, f: 2, level: 3 }, { art: "dairy", col: 9, row: 3, f: 2, level: 4, w: 256 },
		{ art: "barn-building", col: 0, row: 1, f: 2, level: 1, start: true, act: "storage", name: "Barn" }, { art: "order-stall", col: 1, row: 6, f: 1, level: 1, start: true, act: "orders", name: "Order stall" },
	];
	const boxOf = (l) => ({ x: (l.col - l.row - l.f + 1) * 64, y: (l.col + l.row) * 37, w: 128 * l.f, h: 74 * l.f });
	const scenes = () => [...document.querySelectorAll("#stage .scene")];
	const sizes = {};
	const artWidth = (l) => l.w ?? (S[l.art]?.real ? (sizes[l.art] ?? 128 * l.f * 6) / 6 : 128 * l.f);

	const build = (scene) => {
		const lots = LOTS.filter((l) => l.level <= level()).sort((a, b) => a.col + a.row + 2 * a.f - b.col - b.row - 2 * b.f);
		scene.dataset.level = level();
		scene.innerHTML = `<div class="grass" style="background-image:url(${S["grass-tile"].src})"></div>
			<div class="world">${lots.map((l) => { const b = boxOf(l); return `<img src="${S[l.art].src}" alt="" style="left:${b.x + b.w / 2}px;top:${b.y + b.h}px;width:${artWidth(l)}px">${l.act ? `<button data-do="${l.act}" aria-label="${l.name}" style="left:${b.x}px;top:${b.y - 50}px;width:${b.w}px;height:${b.h + 50}px"></button>` : ""}`; }).join("")}</div>
			<section class="hud" aria-label="Farm status"><div class="top"><div class="me" role="img"><span class="who"><span class="face">J</span><span class="lvl"></span></span><span class="plate"><span class="line"><b>Juniper</b><span data-xp></span></span><span class="track"><span class="fill"></span></span></span></div>
				<p class="tally"><span class="hud-piece">${coin("lg")}</span><span class="hud-pill" data-coins>${st.coins.toLocaleString("en")}</span><span class="rise"></span></p></div>
				<div class="tiles"><button class="icon-btn info-btn" data-do="info" aria-label="About this game">${svg("info")}</button><button class="tile-btn" data-do="orders" data-k="orders"><span class="tile">${img("veggie-crate")}</span><span class="badge attention"></span></button><button class="tile-btn" data-do="storage" aria-label="Storage"><span class="tile">${img("barn")}</span></button></div></section>
			<div class="tray"><button class="icon-btn" aria-label="Zoom in">${svg("plus")}</button><button class="icon-btn" aria-label="Zoom out">${svg("minus")}</button><button class="icon-btn" aria-label="Recentre">${svg("locate")}</button></div>
			<div class="veil" hidden><div class="board"><img class="crate" src="${S["veggie-crate"].src}" alt=""><section class="dock" role="dialog" aria-modal="true" aria-label="Orders"></section></div></div><div class="toasts" role="region" aria-label="Notifications"></div><div class="fx" aria-hidden="true"></div><p class="sr" aria-live="polite"></p>`;
	};
	// The game's first view (map/lots.ts, findStartingFrame): the zoom fits the starting lots, the
	// centre is every lot's, inside the box the HUD leaves. The board never moves it.
	const aim = (scene) => {
		const phone = scene.offsetWidth < 700;
		const bounds = (list) => {
			const boxes = list.map(boxOf);
			const x = Math.min(...boxes.map((b) => b.x));
			const y = Math.min(...boxes.map((b) => b.y));
			return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
		};
		const start = bounds(LOTS.filter((l) => l.start));
		const all = bounds(LOTS);
		const area = phone ? { t: 76, r: 76, b: 0 } : { t: 84, r: 0, b: 88 };
		const w = scene.offsetWidth - area.r;
		const h = scene.offsetHeight - area.t - area.b;
		const s = Math.min(1, w / start.w, h / (start.h + 128));
		scene.querySelector(".world").style.transform = `translate(${w / 2 - (all.x + all.w / 2) * s}px, ${area.t + h / 2 - (all.y + all.h / 2) * s}px) scale(${s})`;
	};

	const paintHud = (scene) => {
		const l = level();
		const row = LEVELS[l - 1];
		const next = LEVELS[l];
		const pct = next ? (100 * (st.xp - row.xp)) / (next.xp - row.xp) : 100;
		const xp = next ? `${st.xp - row.xp} / ${next.xp - row.xp} XP` : `${st.xp} XP`;
		scene.querySelector(".lvl").textContent = l;
		scene.querySelector(".me").setAttribute("aria-label", `Juniper, Level ${l}, ${xp}`);
		scene.querySelector(".me .fill").style.width = `${pct}%`;
		scene.querySelector("[data-xp]").textContent = xp;
		const n = ready().length;
		const badge = scene.querySelector(".tiles .badge");
		badge.textContent = n;
		badge.hidden = n === 0;
		scene.querySelector(".tile-btn[data-do=orders]").setAttribute("aria-label", n ? `Orders ${n} to deliver` : "Orders");
	};

	// `focusSlot`: the slot acted on; its button may be gone, so focus moves to what stands there now.
	const render = (focusSlot = null) => {
		const active = document.activeElement;
		const home = active?.closest?.(".scene");
		const key = active?.dataset?.k;
		for (const scene of scenes()) {
			const d = scene.querySelector(".dock");
			const veil = scene.querySelector(".veil");
			const was = veil.hidden;
			const top = d.querySelector(".dock-body")?.scrollTop ?? 0;
			veil.hidden = !st.open;
			for (const part of scene.querySelectorAll(".world, .hud, .tray")) part.inert = st.open;
			d.innerHTML = st.open ? dock(scene.dataset.v) : "";
			if (st.open) d.querySelector(".dock-body").scrollTop = top;
			if (st.open && was && !solo) {
				veil.animate([{ opacity: 0 }, {}], { duration: 240, easing: "ease-out" });
				d.parentElement.animate([{ scale: 0.95 }, {}], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
			}
			paintHud(scene);
			aim(scene);
			tip(scene);
			if (scene !== home) continue;
			const find = (k) => scene.querySelector(`[data-k="${k}"]`);
			const to = !st.open ? find("orders") : st.ask !== null ? find("keep") : (key && key !== "keep" && find(key)) || (focusSlot !== null && find(`slot${focusSlot}`)) || find(`slot${st.asked ?? 0}`);
			to?.focus({ preventScroll: true });
		}
	};
	// C's refusal: the light Tooltip over the short card, for 3 s after a tap, or while hovered.
	const tip = (scene, hover = null) => {
		scene.querySelector(".tip")?.remove();
		const key = hover ?? st.good;
		const row = key && scene.querySelector(`[data-good="${key}"]`);
		if (!row) return;
		const [slot, g] = key.split(":");
		putTip(scene, row, goodTip(needs(st.board[slot].order).find((n) => n.g === g)));
	};
	const putTip = (scene, at, text) => {
		const t = document.createElement("p");
		t.className = "tooltip tip";
		t.setAttribute("role", "tooltip");
		t.textContent = text;
		scene.append(t);
		const b = rel(scene, at);
		t.style.left = `${Math.max(8, Math.min(scene.offsetWidth - t.offsetWidth - 8, b.x + b.w / 2 - t.offsetWidth / 2))}px`;
		t.style.top = `${b.y - t.offsetHeight - 8}px`;
	};

	// ---------- motion (#1054): the coin fountain, the count-up, "+n" ----------
	const zoomOf = (scene) => scene.getBoundingClientRect().width / scene.offsetWidth || 1;
	const rel = (scene, el) => {
		const z = zoomOf(scene);
		const a = el.getBoundingClientRect();
		const o = scene.getBoundingClientRect();
		return { x: (a.x - o.x) / z, y: (a.y - o.y) / z, w: a.width / z, h: a.height / z };
	};
	const centre = (scene, el) => { const b = rel(scene, el); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; };
	// coinFountain.tsx's table: reach, peak, fall, delay, turn.
	const SPRAY = [[-54, -95, 47, 0, -140], [35, -118, 35, 20, 95], [-16, -118, 58, 45, 200], [73, -79, 71, 60, -75], [-68, -77, 36, 85, 160], [7, -103, 71, 100, -220], [54, -135, 44, 120, 130], [-33, -87, 75, 135, -110], [83, -64, 51, 150, 240], [-80, -110, 66, 170, -180], [22, -74, 47, 185, 70], [-5, -91, 38, 200, -260]];
	const fountain = (scene, at) => {
		for (const [x, peak, y, delay, turn] of SPRAY) {
			const outer = document.createElement("span");
			outer.innerHTML = `<span style="display:block">${coin("sm")}</span>`;
			outer.style.cssText = `left:${at.x - 8}px;top:${at.y - 8}px`;
			scene.querySelector(".fx").append(outer);
			const timing = { duration: 650, delay, fill: "both" };
			outer.animate([{ translate: "0 0" }, { translate: `${x}px 0` }], timing);
			outer.firstChild.animate([
				{ translate: "0 0", rotate: "0deg", opacity: 1, easing: "cubic-bezier(0.33, 1, 0.68, 1)" },
				{ translate: `0 ${peak}px`, offset: 0.45, easing: "cubic-bezier(0.32, 0, 0.67, 0)" },
				{ opacity: 1, offset: 0.85 },
				{ translate: `0 ${y}px`, rotate: `${turn}deg`, opacity: 0 },
			], timing).finished.then(() => outer.remove());
		}
	};
	const countUp = (scene, from) => {
		const pill = scene.querySelector("[data-coins]");
		clearInterval(scene.counting);
		let n = scene.shown ?? from;
		const amount = st.coins - n;
		scene.counting = setInterval(() => {
			n = Math.min(st.coins, n + 1);
			scene.shown = n;
			pill.textContent = n.toLocaleString("en");
			pill.animate([{ scale: 1 }, { scale: 1.12, offset: 0.4 }, { scale: 1 }], { duration: 240 });
			if (n >= st.coins) { clearInterval(scene.counting); scene.shown = null; }
		}, Math.max(16, 900 / amount));
		const rise = scene.querySelector(".tally .rise");
		rise.innerHTML = `<span class="rising">${coin()}+${amount}</span>`;
		rise.firstChild.animate([{ opacity: 0, translate: "0 4px" }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0, translate: "0 -24px" }], { duration: 1200, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
	};
	const toast = (scene, icon, text, tone = "") => {
		const t = document.createElement("div");
		t.className = `toast ${tone}`;
		t.innerHTML = `${svg(icon)}<p></p>`;
		t.querySelector("p").textContent = text;
		scene.querySelector(".toasts").replaceChildren(t);
		setTimeout(() => t.remove(), 3000);
	};
	const say = (text) => { for (const s of scenes()) s.querySelector("[aria-live]").textContent = text; };

	// ---------- addresses ----------
	let solo = false;
	const read = () => {
		const raw = location.hash.slice(1);
		const q = Object.fromEntries(raw.split("&").map((p) => p.split("=")));
		const [, v, frame, state] = raw.match(/^(a[13])-(phone|desktop)-(\w+)$/) ?? [];
		return { v: q.variant ?? v ?? raw.match(/^variant-(a[13])$/)?.[1] ?? "a3", frame: q.frame ?? frame ?? null, state: q.state ?? state ?? null };
	};
	const stage = document.querySelector("#stage");
	const route = () => {
		const at = read();
		const v = at.v === "a1" ? "a1" : "a3";
		solo = at.frame === "phone" || at.frame === "desktop";
		document.body.classList.toggle("solo", solo);
		if (solo) stage.dataset.show = at.frame;
		if (at.state || !st.board) load(at.state ?? "mixed");
		for (const r of document.querySelectorAll(".proposed")) r.dataset.variant = v;
		for (const b of document.querySelectorAll("#variants button")) b.setAttribute("aria-pressed", String(b.dataset.v === v));
		for (const scene of scenes()) { scene.dataset.v = v; build(scene); }
		render();
		press();
	};
	const press = () => { for (const b of document.querySelectorAll("[data-state]")) b.setAttribute("aria-pressed", String(b.dataset.state === st.name)); };

	// ---------- wiring ----------
	stage.addEventListener("click", (e) => {
		const b = e.target.closest("[data-do]");
		const scene = e.target.closest(".scene");
		if (!scene) return;
		if (!b) {
			// A press on the scrim closes the board, as every dialog does.
			if (st.open && !e.target.closest(".dock")) { st.open = false; st.ask = null; render(); }
			return;
		}
		const i = Number(b.dataset.i);
		const act = b.dataset.do;
		if (act === "deliver") return deliver(i, scene, b);
		if (act === "good") {
			// A tap stands in for the hover on touch; the tooltip leaves by itself after 3 s.
			st.good = b.dataset.good;
			for (const s of scenes()) tip(s);
			clearTimeout(st.tipTimer);
			st.tipTimer = setTimeout(() => { st.good = null; for (const s of scenes()) tip(s); }, 3000);
			return;
		}
		st.good = null;
		if (act === "yes") return discard(i);
		if (act === "info") return toast(scene, "info", "Your farm is saved in this browser only, so clearing its data or using another browser starts a new farm.");
		if (act === "storage") return toast(scene, "info", "Storage opens here, as today.");
		if (act === "orders") st.open = !st.open;
		if (act === "close") st.open = false;
		if (act === "orders" || act === "close") st.ask = null;
		if (act === "ask") st.ask = i;
		if (act === "keep") { st.asked = st.ask; st.ask = null; }
		render();
	});
	stage.addEventListener("pointerover", (e) => {
		const scene = e.target.closest?.(".scene");
		if (scene && e.pointerType === "mouse") tip(scene, e.target.closest("[data-good]")?.dataset.good ?? null);
	});
	stage.addEventListener("pointerleave", () => { for (const s of scenes()) tip(s); });
	stage.addEventListener("focusin", (e) => {
		const row = e.target.closest("[data-good]");
		if (row?.matches(":focus-visible")) tip(row.closest(".scene"), row.dataset.good);
	});
	stage.addEventListener("scroll", () => { st.good = null; for (const s of scenes()) s.querySelector(".tip")?.remove(); }, true);
	addEventListener("keydown", (e) => {
		if (e.key !== "Escape" || !st.open) return;
		if (st.ask !== null) st.ask = null; else st.open = false;
		render();
	});
	document.querySelector("#try").addEventListener("click", (e) => {
		const b = e.target.closest("button");
		if (!b) return;
		if (b.dataset.state) { load(b.dataset.state); scenes().forEach(build); press(); }
		if (b.id === "skip") pass(60);
		if (b.id === "stock") {
			// What the first short order lacks, so one more order turns ready with each press.
			const s = st.board.find((x) => x.order && !isReady(x));
			if (s) for (const [g, n] of s.order.goods) st.store[g] = Math.max(has(g), n);
		}
		render();
	});
	const pass = (seconds) => {
		let drawn = false;
		st.board = st.board.map((s) => {
			if (s.order) return s;
			const refillIn = s.refillIn - seconds;
			if (refillIn > 0) return wait(refillIn);
			drawn = true;
			return draw();
		});
		return drawn;
	};
	setInterval(() => {
		// A fixed view holds its clock still, so a screenshot of it never changes.
		// Nothing is loaded yet while the art decodes.
		if (solo || !st.board) return;
		if (pass(1)) return render();
		for (const el of document.querySelectorAll("#stage [data-left]")) el.textContent = timeLeft(st.board[el.dataset.left].refillIn);
		for (const el of document.querySelectorAll("#stage [data-summary]")) el.textContent = summary();
	}, 1000);

	// Both frames shrink to fit a narrow pane; kit.js fits the desktop one only.
	const fit = () => {
		document.querySelector(".frame.phone").style.zoom = String(Math.min(1, stage.clientWidth / 360));
	};
	new ResizeObserver(fit).observe(stage);
	addEventListener("hashchange", route);
	if (stage.clientWidth < 900) document.querySelector('[data-w="phone"]').click();

	// Real art is drawn at 1/6 of its natural size, as the map draws it.
	const real = LOTS.map((l) => l.art).filter((a, k, all) => S[a]?.real && all.indexOf(a) === k);
	Promise.all(real.map(async (a) => { const p = new Image(); p.src = S[a].src; await p.decode().catch(() => {}); sizes[a] = p.naturalWidth; })).then(route);
}
