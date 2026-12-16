/* global document, matchMedia, MutationObserver, setTimeout, setInterval, clearTimeout */
// PROTOTYPE, throwaway (#1054): goods waiting on the map, tap to collect, fly to storage; order
// coins sprinkle and count up. Three variants share one in-memory state; each frame draws it.
{
	const S = globalThis.SPRITES ?? {};
	const src = (n) => S[n]?.src ?? "";
	const coinSvg = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="17" r="14" fill="var(--color-warning)"/><circle cx="16" cy="15.5" r="14" fill="var(--color-scene-gold)"/><circle cx="16" cy="15.5" r="10" fill="none" stroke="var(--color-warning)" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="1.5 2.2"/><path d="M16 21.5V11m0 3.5c-1.8-.2-3.2-1.4-3.6-3.2 1.8.1 3.3 1.3 3.6 3.2Zm0 3c1.8-.2 3.2-1.4 3.6-3.2-1.8.1-3.3 1.3-3.6 3.2Z" fill="var(--color-warning)" fill-opacity=".7" stroke="var(--color-warning)" stroke-opacity=".7" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 11.5a10 10 0 0 1 6-5.2" fill="none" stroke="var(--color-card)" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/></svg>`;

	// Board coordinates (640 × 470). side: where A and B put the goods; top: where C floats its token.
	const lots = [
		{ id: "bakery", name: "Bakery", sprite: "bakery", good: "bread", one: "bread", many: "bread", x: 50, y: 30, w: 200, side: [205, 170], top: [150, 6], ph: { x: 0, y: 20, w: 165, side: [140, 148], top: [82, 2] } },
		{ id: "dairy", name: "Dairy", sprite: "dairy", good: "milk", one: "milk", many: "milk", x: 390, y: 10, w: 200, side: [545, 150], top: [490, -14], ph: { x: 190, y: 160, w: 160, side: [305, 290], top: [270, 140] } },
		{ id: "pen", name: "Chicken pen", sprite: "chicken-pen", good: "egg", one: "egg", many: "eggs", x: 215, y: 215, w: 220, side: [160, 385], top: [325, 200], ph: { x: 50, y: 350, w: 190, side: [10, 490], top: [145, 328] } },
	];
	const st = { wait: { bakery: 3, dairy: 1, pen: 7 }, used: 42, cap: 50, coins: 22, reward: 18, zoom: 1, full: false, hits: false, order: false, counting: false };
	// Motion always runs (admin, 14 Dec 2026): no reduced-motion path in this prototype.
	const reduced = () => false;
	// D shows goods as C does.
	const look = (v) => (v === "d" ? "c" : v);
	const word = (lot, n) => (n === 1 ? lot.one : lot.many);
	const scenes = () => [...document.querySelectorAll("#stage .scene")];
	const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
	const wait = (ms) => new Promise((r) => setTimeout(r, ms));

	// ---------- drawing ----------
	const goodsHtml = (v, lot, n) => {
		const g = src(lot.good);
		if (v === "a") {
			const shown = Math.min(n, 3);
			const its = Array.from({ length: shown }, (_, i) => {
				const stack = n >= 4 && i === shown - 1;
				return `<span class="it${stack ? " stack" : ""}" style="--i:${i};${stack ? `--src:url('${g}')` : ""}"><img src="${g}" alt=""></span>`;
			}).join("");
			return its + (n >= 4 ? `<span class="badge cnt lifted">×${n}</span>` : "");
		}
		if (v === "b") {
			const spots = [[17, 14], [2, 16], [32, 16], [17, 30]];
			const its = spots.slice(0, Math.min(n, 4)).map(([l, b]) => `<span class="it" style="left:${l}px;bottom:${b}px"><img src="${g}" alt=""></span>`).join("");
			return `<span class="crate"></span>${its}` + (n >= 2 ? `<span class="badge cnt lifted">${n}</span>` : "");
		}
		const its = Array.from({ length: Math.min(n, 3) }, () => `<span class="it"><img src="${g}" alt=""></span>`).join("");
		return `<span class="bubble">${its}${n >= 2 ? `<span class="badge cnt">×${n}</span>` : ""}</span>`;
	};

	const build = (scene) => {
		const v = scene.dataset.v;
		const narrow = scene.offsetWidth < 600;
		const at = (l) => (narrow ? l.ph : l);
		scene.dataset.narrow = String(narrow);
		scene.innerHTML = `
			<div class="board" style="${narrow ? "width:360px;height:600px" : ""}">${lots
				.map((l0) => at(l0))
				.map((l, k) => `<div class="lot" style="left:${l.x}px;top:${l.y}px;width:${l.w}px"><img src="${src(lots[k].sprite)}" alt=""><span class="name">${lots[k].name}</span></div>`)
				.join("")}${lots
				.map((l0) => {
					const l = { ...at(l0), id: l0.id };
					const [x, y] = look(v) === "c" ? l.top : l.side;
					const pos = look(v) === "c" ? `left:${x}px;top:${y}px;translate:-50% 0` : `left:${x}px;top:${y}px`;
					return `<button class="goods" data-lot="${l.id}" style="${pos}"></button>`;
				})
				.join("")}</div>
			<div class="hud-top">
				<div class="coinwrap"><p class="tally"><span class="hud-piece">${coinSvg}</span><span class="hud-pill num"></span></p><span class="plus"></span></div>
				<div class="hud-meter" role="meter" aria-label="Level 3" aria-valuenow="60"><span class="hud-piece">3</span><span class="hud-pill"><span class="track"><span class="fill" style="width:60%;display:block"></span></span><span class="meter-value">24/40</span></span></div>
			</div>
			<div class="hud-bottom">
				<div class="storage-wrap"><button class="tile-btn storage" aria-label="Storage"><span class="tile"><img src="${src("barn")}" alt=""></span></button><span class="cap"></span></div>
				<button class="tile-btn orders" aria-label="Orders: 1 to deliver"><span class="tile"><img src="${src("order-board")}" alt=""></span><span class="badge attention">1</span></button>
			</div>
			<div class="fx"></div>`;
		scene.addEventListener("click", onClick);
		fitZoom(scene);
		draw(scene);
	};

	const fitZoom = (scene) => {
		const base = scene.dataset.narrow === "true" ? Math.min(scene.offsetWidth / 370, (scene.offsetHeight - 160) / 600) : Math.min(scene.offsetWidth / 660, (scene.offsetHeight - 160) / 480);
		scene.style.setProperty("--z", String(base * st.zoom));
	};

	const draw = (scene) => {
		const v = scene.dataset.v;
		for (const b of scene.querySelectorAll(".goods:not(.ghost)")) {
			const lot = lots.find((l) => l.id === b.dataset.lot);
			const n = st.wait[lot.id];
			b.hidden = n === 0;
			b.innerHTML = n ? goodsHtml(look(v), lot, n) : "";
			b.setAttribute("aria-label", `Collect ${n} ${word(lot, n)} from the ${lot.name.toLowerCase()}`);
			const bubble = b.querySelector(".bubble");
			if (bubble && v === "c") bubble.style.animation = "bob var(--duration-ambient) var(--ease-in-out) infinite";
		}
		if (!st.counting) scene.querySelector(".tally .hud-pill").textContent = st.coins.toLocaleString("en");
		scene.querySelector(".tally").setAttribute("aria-label", `${st.coins} coins`);
		const cap = scene.querySelector(".cap");
		cap.textContent = `${st.used}/${st.cap}`;
		cap.classList.toggle("full", st.used >= st.cap);
		scene.classList.toggle("show-hits", st.hits);
		drawOrder(scene);
	};

	const drawOrder = (scene) => {
		let o = scene.querySelector(".order");
		if (!st.order) return o?.remove();
		if (o) return;
		o = document.createElement("section");
		o.className = "panel order";
		o.setAttribute("aria-label", "Order");
		o.innerHTML = `<h3 class="t-lg">Order for the café</h3>
			<div class="row"><img src="${src("bread")}" alt="">2 bread</div>
			<div class="row"><img src="${src("milk")}" alt="">1 milk</div>
			<div class="row" style="font-weight:700"><span style="width:28px;height:28px;display:grid">${coinSvg}</span>${st.reward} coins</div>
			<button class="btn primary deliver">Deliver</button>`;
		scene.append(o);
	};

	const drawAll = () => {
		for (const s of scenes()) draw(s);
		const w = lots.map((l) => `${l.name.toLowerCase()} ${st.wait[l.id]} ${word(l, st.wait[l.id])}`).join(" · ");
		document.querySelector("#state").textContent = `Waiting: ${w} · storage ${st.used}/${st.cap} · coins ${st.coins} · reward ${st.reward}`;
	};

	// ---------- geometry ----------
	const rel = (el, scene) => {
		const r = el.getBoundingClientRect();
		const s = scene.getBoundingClientRect();
		const k = s.width / scene.offsetWidth || 1;
		return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
	};
	const centre = (r) => [r.x + r.w / 2, r.y + r.h / 2];
	const put = (fx, html, x, y) => {
		const el = document.createElement("div");
		el.innerHTML = html;
		el.style.transform = `translate(${x}px, ${y}px)`;
		fx.append(el);
		return el;
	};
	const arc = (p0, p2, lift, n = 14) => {
		const p1 = [(p0[0] + p2[0]) / 2, Math.min(p0[1], p2[1]) - lift];
		return Array.from({ length: n + 1 }, (_, i) => {
			const t = i / n;
			const u = 1 - t;
			return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1], t];
		});
	};

	// ---------- collecting ----------
	const refuse = (scene, lot, left, room) => {
		const b = scene.querySelector(`.goods[data-lot="${lot.id}"]`);
		if (!b) return;
		if (!reduced()) b.animate([{ translate: "0 0" }, { translate: "-4px 0" }, { translate: "4px 0" }, { translate: "-3px 0" }, { translate: "0 0" }], { duration: 320 });
		scene.querySelector(`.refuse[data-lot="${lot.id}"]`)?.remove();
		const r = rel(b, scene);
		const p = document.createElement("div");
		p.className = "popover refuse";
		p.dataset.lot = lot.id;
		p.setAttribute("role", "status");
		p.innerHTML = `<p><b>The barn is full</b> (${st.used}/${st.cap}). ${room ? `${room} came in; ` : ""}${left} ${esc(word(lot, left))} still wait${left === 1 ? "s" : ""} here. Sell goods or deliver an order to make room.</p><button class="btn sm open-storage">Open storage</button>`;
		scene.append(p);
		const W = scene.offsetWidth;
		const x = Math.max(8, Math.min(W - 198, r.x + r.w / 2 - 95));
		const above = r.y > 150;
		p.classList.toggle("below", !above);
		p.style.left = `${x}px`;
		p.style.top = above ? "" : `${r.y + r.h + 12}px`;
		if (above) p.style.bottom = `${scene.offsetHeight - r.y + 12}px`;
		p.style.setProperty("--tip", `${r.x + r.w / 2 - x}px`);
		clearTimeout(p._t);
		p._t = setTimeout(() => p.remove(), 5000);
	};

	// D's refusal: a bright red line to the right of the building, rising in from below, no card.
	const refuseLine = (scene, lot) => {
		const b = scene.querySelector(`.goods[data-lot="${lot.id}"]`);
		b?.animate([{ translate: "-50% 0" }, { translate: "calc(-50% - 4px) 0" }, { translate: "calc(-50% + 4px) 0" }, { translate: "calc(-50% - 3px) 0" }, { translate: "-50% 0" }], { duration: 320 });
		scene.querySelector(`.full-line[data-lot="${lot.id}"]`)?.remove();
		const k = lots.indexOf(lot);
		const r = rel(scene.querySelectorAll(".lot")[k], scene);
		const el = document.createElement("p");
		el.className = "full-line";
		el.dataset.lot = lot.id;
		el.setAttribute("role", "status");
		el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>Barn full!`;
		scene.append(el);
		const W = scene.offsetWidth;
		let x = r.x + r.w * 0.86;
		if (x + el.offsetWidth > W - 8) x = r.x - 4 - el.offsetWidth;
		el.style.left = `${Math.max(8, x)}px`;
		el.style.top = `${r.y + r.h * 0.42 - el.offsetHeight / 2}px`;
		el.animate([{ opacity: 0, translate: "0 14px", easing: "cubic-bezier(0.22, 1, 0.36, 1)" }, { opacity: 1, translate: "0 0", offset: 0.19 }, { opacity: 1, translate: "0 0", offset: 0.9 }, { opacity: 0, translate: "0 0" }], { duration: 3200, fill: "forwards" }).finished.then(() => el.remove());
	};

	const plusAtStorage = (scene, text, v) => {
		const fx = scene.querySelector(".fx");
		const tile = rel(scene.querySelector(".storage .tile"), scene);
		const [cx] = centre(tile);
		const el = put(fx, `<span class="badge success lifted" style="white-space:nowrap">${esc(text)}</span>`, 0, 0);
		const w = el.offsetWidth;
		if (v === "b" && !reduced()) {
			const x = tile.x + tile.w - w / 2;
			const y = tile.y - 10;
			el.animate([{ transform: `translate(${x}px,${y}px) scale(.4)`, opacity: 0 }, { transform: `translate(${x}px,${y}px) scale(1.15)`, opacity: 1, offset: 0.2 }, { transform: `translate(${x}px,${y}px) scale(1)`, opacity: 1, offset: 0.35 }, { transform: `translate(${x}px,${y}px) scale(1)`, opacity: 1, offset: 0.85 }, { transform: `translate(${x}px,${y}px) scale(1)`, opacity: 0 }], { duration: 1200, easing: "ease-out" }).finished.then(() => el.remove());
			return;
		}
		const x = cx - w / 2;
		const y = tile.y - 28;
		const rise = reduced() ? 0 : 22;
		el.animate([{ transform: `translate(${x}px,${y}px)`, opacity: 0 }, { transform: `translate(${x}px,${y - rise * 0.4}px)`, opacity: 1, offset: 0.2 }, { transform: `translate(${x}px,${y - rise * 0.8}px)`, opacity: 1, offset: 0.75 }, { transform: `translate(${x}px,${y - rise}px)`, opacity: 0 }], { duration: 1300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }).finished.then(() => el.remove());
	};

	const bumpTile = (scene) => {
		if (reduced()) return;
		scene.querySelector(".storage .tile").animate([{ scale: 1 }, { scale: 1.1 }, { scale: 1 }], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
	};

	// Animates the goods of `lot` out of one scene; returns when they have arrived.
	const flyOut = async (scene, lot, n) => {
		const v = scene.dataset.v;
		const b = scene.querySelector(`.goods[data-lot="${lot.id}"]`);
		const fx = scene.querySelector(".fx");
		const items = [...b.querySelectorAll(".it")].map((it) => rel(it, scene));
		const whole = rel(b, scene);
		const target = centre(rel(scene.querySelector(".storage .tile"), scene));
		const g = src(lot.good);
		const label = `+${n} ${word(lot, n)}`;

		if (reduced()) {
			// No travel: a copy fades where the goods were, and "+n" fades in at Storage.
			const ghost = b.cloneNode(true);
			ghost.classList.add("ghost");
			ghost.removeAttribute("data-lot");
			ghost.setAttribute("aria-hidden", "true");
			ghost.style.pointerEvents = "none";
			b.after(ghost);
			ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease-out", fill: "forwards" }).finished.then(() => ghost.remove());
			await wait(200);
			plusAtStorage(scene, label, v);
			return;
		}

		if (look(v) === "c") {
			const bub = b.querySelector(".bubble");
			bub.style.animation = "none";
			await bub.animate([{ scale: 1 }, { scale: 1.12 }, { scale: 0, opacity: 0 }], { duration: 220, easing: "ease-in", fill: "forwards" }).finished;
			const [sx, sy] = centre(whole);
			const at = put(fx, `<span class="badge lifted">${esc(label)}</span>`, 0, 0);
			const w = at.offsetWidth;
			at.animate([{ transform: `translate(${sx - w / 2}px,${sy - 10}px)`, opacity: 0 }, { transform: `translate(${sx - w / 2}px,${sy - 22}px)`, opacity: 1, offset: 0.25 }, { transform: `translate(${sx - w / 2}px,${sy - 34}px)`, opacity: 0 }], { duration: 1000, easing: "ease-out" }).finished.then(() => at.remove());
		}

		const flights = items.map((r, i) => {
			const size = r.w;
			const p0 = centre(r);
			const el = put(fx, `<img src="${g}" alt="" style="width:${size}px;height:${size}px;display:block">`, p0[0] - size / 2, p0[1] - size / 2);
			let frames;
			let opts;
			if (v === "b") {
				frames = [
					{ transform: `translate(${p0[0] - size / 2}px,${p0[1] - size / 2}px) scale(1)` },
					{ transform: `translate(${target[0] - size / 2}px,${target[1] - size / 2}px) scale(.55)`, opacity: 0.6 },
				];
				opts = { duration: 400, easing: "cubic-bezier(0.65, 0, 0.35, 1)", delay: 0 };
			} else {
				frames = arc(p0, target, v === "d" ? 110 : 90).map(([x, y, t]) => ({ transform: `translate(${x - size / 2}px,${y - size / 2}px) scale(${1 - t * 0.45})`, opacity: t > 0.9 ? 0.5 : 1 }));
				opts = v === "d" ? { duration: 650, easing: "cubic-bezier(0.45, 0, 0.55, 1)", delay: i * 110 } : { duration: 400, easing: "cubic-bezier(0.45, 0, 0.55, 1)", delay: i * 70 };
			}
			const a = el.animate(frames, { ...opts, fill: "both" });
			return a.finished.then(() => el.remove());
		});
		await Promise.all(flights);
		bumpTile(scene);
		plusAtStorage(scene, v === "b" ? `+${n}` : label, v);
	};

	const busy = new Set();
	const collect = async (lotId) => {
		const lot = lots.find((l) => l.id === lotId);
		const n = st.wait[lotId];
		if (!n || busy.has(lotId)) return;
		const room = Math.max(0, st.cap - st.used);
		const take = Math.min(n, room);
		if (take === 0) {
			for (const s of scenes()) (s.dataset.v === "d" ? refuseLine : refuse)(s, lot, n, 0);
			return;
		}
		busy.add(lotId);
		const left = n - take;
		// Fly what fits; the goods' button redraws with what stays.
		const flights = scenes().map((s) => {
			if (left) {
				// Partial: fly the first `take` items only.
				const b = s.querySelector(`.goods[data-lot="${lot.id}"]`);
				const its = [...b.querySelectorAll(".it")];
				its.slice(Math.min(take, its.length)).forEach((it) => it.remove());
			}
			return flyOut(s, lot, take);
		});
		st.wait[lotId] = left;
		for (const s of scenes()) draw(s);
		await Promise.all(flights);
		st.used += take;
		drawAll();
		// D fills the barn silently; it speaks only when a tap finds it already full.
		if (left) for (const s of scenes()) if (s.dataset.v !== "d") refuse(s, lot, left, take);
		busy.delete(lotId);
	};

	// ---------- coins ----------
	const sprinkle = (scene, btn) => {
		const v = scene.dataset.v;
		const fx = scene.querySelector(".fx");
		const [cx, cy] = centre(rel(btn, scene));
		const coin = (x, y) => put(fx, coinSvg, x - 9, y - 9);
		const rnd = (a, b) => a + Math.random() * (b - a);
		if (reduced()) {
			for (let i = 0; i < 6; i++) {
				const a = (i / 6) * Math.PI * 2;
				const el = coin(cx + Math.cos(a) * 34, cy + Math.sin(a) * 22);
				el.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 700 }).finished.then(() => el.remove());
			}
			return;
		}
		if (v === "a") {
			for (let i = 0; i < 10; i++) {
				const a = (i / 10) * Math.PI * 2 + rnd(-0.2, 0.2);
				const d = rnd(46, 66);
				const el = coin(cx, cy);
				const t = (k, s, o, dy = 0) => ({ transform: `translate(${cx - 9 + Math.cos(a) * d * k}px,${cy - 9 + Math.sin(a) * d * k + dy}px) scale(${s})`, opacity: o });
				el.animate([t(0, 0.3, 1), { ...t(0.85, 1, 1), offset: 0.55 }, t(1, 0.8, 0, 8)], { duration: 650, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }).finished.then(() => el.remove());
			}
		} else if (v === "b" || v === "d") {
			for (let i = 0; i < 12; i++) {
				const vx = rnd(-75, 75);
				const vy = rnd(-190, -120);
				const el = coin(cx, cy);
				const T = 0.85;
				const frames = Array.from({ length: 11 }, (_, k) => {
					const t = (k / 10) * T;
					return { transform: `translate(${cx - 9 + vx * t}px,${cy - 9 + vy * t + 0.5 * 440 * t * t}px) rotate(${vx * t * 3}deg)`, opacity: k > 7 ? 1 - (k - 7) / 3 : 1 };
				});
				el.animate(frames, { duration: T * 1000, delay: i * 18, easing: "linear", fill: "backwards" }).finished.then(() => el.remove());
			}
		} else {
			for (let i = 0; i < 12; i++) {
				const a = (i / 12) * Math.PI * 2;
				const el = coin(cx, cy);
				const x = cx - 9 + Math.cos(a) * 44;
				const y = cy - 9 + Math.sin(a) * 30;
				el.animate([{ transform: `translate(${cx - 9}px,${cy - 9}px) scale(0)`, opacity: 1 }, { transform: `translate(${x}px,${y}px) scale(1)`, opacity: 1, offset: 0.4 }, { transform: `translate(${x}px,${y}px) scale(.5) rotate(180deg)`, opacity: 0 }], { duration: 750, delay: i * 25, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" }).finished.then(() => el.remove());
			}
		}
	};

	const countUp = async (from, to) => {
		st.counting = true;
		const n = to - from;
		const v = scenes()[0]?.dataset.v ?? "a";
		const pills = () => scenes().map((s) => s.querySelector(".tally .hud-pill"));
		const plus = scenes().map((s) => {
			const el = document.createElement("span");
			el.className = "badge success lifted";
			el.textContent = `+${n}`;
			s.querySelector(".plus").replaceChildren(el);
			el.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: "0 6px" }, { opacity: 1, translate: "0 0" }], { duration: 240, easing: "ease-out", fill: "both" });
			return el;
		});
		const base = v === "b" ? 1100 / (0.8 * n) : 900 / n;
		for (let i = 1; i <= n; i++) {
			const p = i / n;
			const d = v === "b" ? base * (0.4 + 1.6 * p ** 3) : base;
			await wait(Math.max(16, Math.min(60, d)));
			for (const pill of pills()) {
				pill.textContent = (from + i).toLocaleString("en");
				if ((v === "c" || v === "d") && !reduced()) {
					pill.parentElement.classList.add("bump");
					setTimeout(() => pill.parentElement.classList.remove("bump"), 50);
				}
			}
		}
		st.counting = false;
		await wait(500);
		for (const el of plus) el.animate(reduced() ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "0 -10px" }], { duration: 400, easing: "ease-in", fill: "both" }).finished.then(() => el.remove());
	};

	const deliver = async () => {
		if (st.counting || !st.order) return;
		for (const s of scenes()) {
			const btn = s.querySelector(".order .deliver");
			if (btn) {
				sprinkle(s, btn);
				btn.disabled = true;
				btn.textContent = "Delivered";
			}
		}
		const from = st.coins;
		st.coins += st.reward;
		await wait(reduced() ? 150 : 250);
		const counting = countUp(from, st.coins);
		await wait(700);
		st.order = false;
		drawAll();
		await counting;
		drawAll();
	};

	// ---------- events ----------
	function onClick(e) {
		const g = e.target.closest(".goods");
		if (g) return collect(g.dataset.lot);
		if (e.target.closest(".deliver")) return deliver();
		if (e.target.closest(".orders")) {
			st.order = !st.order;
			return drawAll();
		}
		if (e.target.closest(".open-storage")) e.target.closest(".refuse")?.remove();
	}

	// The variant re-renders each frame (kit.js); build every new scene.
	const watch = new MutationObserver(() => {
		for (const s of scenes()) if (!s.firstChild) build(s);
		drawAll();
	});
	for (const body of document.querySelectorAll("#stage .frame-body")) watch.observe(body, { childList: true });
	for (const s of scenes()) if (!s.firstChild) build(s);

	// Bounce: A a wave every 6 s, B the top piece every 4 s, C a hop every 6 s over its bob.
	let tick = 0;
	setInterval(() => {
		tick++;
		if (reduced()) return;
		for (const s of scenes()) {
			const v = s.dataset.v;
			const every = v === "b" ? 4 : 6;
			if (tick % every) continue;
			for (const b of s.querySelectorAll(".goods:not([hidden]):not(.ghost)")) {
				if (busy.has(b.dataset.lot)) continue;
				if (v === "a" || v === "d") {
					b.querySelectorAll(".it").forEach((it, i) => it.animate([{ translate: "0 0" }, { translate: "0 -7px", offset: 0.35 }, { translate: "0 0", offset: 0.6 }, { translate: "0 -2px", offset: 0.75 }, { translate: "0 0" }], { duration: 520, delay: i * 90, easing: "ease-in-out" }));
				} else if (v === "b") {
					const its = b.querySelectorAll(".it");
					its[its.length - 1]?.animate([{ translate: "0 0", scale: "1 1" }, { scale: "1.12 .86", offset: 0.15 }, { translate: "0 -10px", scale: ".94 1.08", offset: 0.4 }, { translate: "0 0", scale: "1.06 .94", offset: 0.65 }, { translate: "0 0", scale: "1 1" }], { duration: 600, easing: "ease-in-out" });
				} else {
					b.animate([{ translate: "-50% 0" }, { translate: "-50% -8px", offset: 0.35 }, { translate: "-50% 0", offset: 0.6 }, { translate: "-50% -2px", offset: 0.75 }, { translate: "-50% 0" }], { duration: 520, easing: "ease-in-out" });
				}
			}
		}
	}, 1000);

	const press = (sel, attr, val) => {
		for (const b of document.querySelectorAll(sel)) b.setAttribute("aria-pressed", String(b.dataset[attr] === String(val)));
	};
	const toggle = (id, key, after) => {
		const b = document.querySelector(id);
		b.addEventListener("click", () => {
			st[key] = !st[key];
			b.setAttribute("aria-pressed", String(st[key]));
			after?.();
			for (const s of scenes()) s.querySelectorAll(".bubble").forEach((x) => (x.style.animation = ""));
			drawAll();
		});
	};
	toggle("#hits", "hits");
	toggle("#full", "full", () => {
		st.used = st.full ? st.cap : 42;
	});
	document.querySelector("#finish").addEventListener("click", () => {
		st.wait.bakery += 2;
		st.wait.dairy += 1;
		st.wait.pen += 3;
		drawAll();
	});
	document.querySelector("#collect-all").addEventListener("click", async () => {
		for (const l of lots) {
			collect(l.id);
			await wait(260);
		}
	});
	document.querySelector("#deliver").addEventListener("click", async () => {
		if (!st.order) {
			st.order = true;
			drawAll();
			await wait(450);
		}
		deliver();
	});
	for (const b of document.querySelectorAll("[data-r]"))
		b.addEventListener("click", () => {
			st.reward = Number(b.dataset.r);
			press("[data-r]", "r", st.reward);
			for (const s of scenes()) s.querySelector(".order")?.remove();
			drawAll();
		});
	for (const b of document.querySelectorAll("[data-zoom]"))
		b.addEventListener("click", () => {
			st.zoom = Number(b.dataset.zoom);
			press("[data-zoom]", "zoom", st.zoom);
			for (const s of scenes()) {
				fitZoom(s);
				s.querySelectorAll(".refuse").forEach((r) => r.remove());
			}
		});
	press("[data-r]", "r", st.reward);
	press("[data-zoom]", "zoom", st.zoom);
	drawAll();
}
