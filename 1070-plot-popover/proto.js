/* global document, MutationObserver, setTimeout, setInterval */
// PROTOTYPE, throwaway (#1070): the plot popover and the planting flow. Six plots share one
// in-memory farm; each frame draws it in its variant (A: the popover moves along; B: seed in hand
// with plant-all and harvest-all; C: drag to plant, swipe to harvest).
{
	const S = globalThis.SPRITES ?? {};
	const src = (n) => S[n]?.src ?? "";
	const coinSvg = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="17" r="14" fill="var(--color-warning)"/><circle cx="16" cy="15.5" r="14" fill="var(--color-scene-gold)"/><circle cx="16" cy="15.5" r="10" fill="none" stroke="var(--color-warning)" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="1.5 2.2"/><path d="M16 21.5V11m0 3.5c-1.8-.2-3.2-1.4-3.6-3.2 1.8.1 3.3 1.3 3.6 3.2Zm0 3c1.8-.2 3.2-1.4 3.6-3.2-1.8.1-3.3 1.3-3.6 3.2Z" fill="var(--color-warning)" fill-opacity=".7" stroke="var(--color-warning)" stroke-opacity=".7" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 11.5a10 10 0 0 1 6-5.2" fill="none" stroke="var(--color-card)" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/></svg>`;
	const icon = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
	const ic = {
		x: icon('<path d="M18 6 6 18M6 6l12 12"/>'),
		lock: icon('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
		clock: icon('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
		alert: icon('<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>', 2.5),
	};

	// The current content's crops (v3): seed price, grow time, yield 2 with a 10% chance of 3.
	const CROPS = {
		wheat: { name: "Wheat", price: 2, grow: 120, level: 1 },
		corn: { name: "Corn", price: 4, grow: 300, level: 3 },
		strawberries: { name: "Strawberries", price: 6, grow: 600, level: 4 },
	};
	const LEVEL = 3;
	const ids = Object.keys(CROPS);

	// Plot centres in board units: 3 columns × 2 rows, isometric, tile 120 × 70.
	const place = (c, r, ox, oy) => ({ x: ox + (c - r) * 60, y: oy + (c + r) * 35 });
	const grid = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]];
	const layout = {
		desk: { w: 640, h: 470, plots: grid.map(([c, r]) => place(c, r, 230, 140)), bakery: { x: 400, y: 90, w: 210 } },
		phone: { w: 360, h: 560, plots: grid.map(([c, r]) => place(c, r, 180, 120)), bakery: { x: 90, y: 320, w: 180 } },
	};

	const sec = 1000;
	const st = {
		t: 0,
		plots: [
			{ status: "ready", crop: "wheat" },
			{ status: "growing", crop: "wheat", readyAt: 70 * sec },
			{ status: "growing", crop: "corn", readyAt: 200 * sec },
			{ status: "empty" },
			{ status: "empty" },
			{ status: "empty" },
		],
		coins: 50, silo: 31, cap: 50, zoom: 1, hits: false, short: false, full: false,
		taps: 0, open: null, last: null, armed: null, why: null,
	};
	const scenes = () => [...document.querySelectorAll("#stage .scene")];
	const variant = () => scenes()[0]?.dataset.v ?? "a";
	const wait = (ms) => new Promise((r) => setTimeout(r, ms));
	const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
	const lower = (id) => CROPS[id].name.toLowerCase();

	// The game's words (components/words, formatTimeLeft): "1 min 10 s".
	const timeLeft = (ms) => {
		const s = Math.max(0, Math.ceil(ms / 1000));
		const parts = [[Math.floor(s / 3600), "h"], [Math.floor((s % 3600) / 60), "min"], [s % 60, "s"]];
		const first = parts.findIndex(([v]) => v > 0);
		if (first === -1) return "0 s";
		return parts.slice(first, first + 2).filter(([v], i) => i === 0 || v > 0).map(([v, u]) => `${v} ${u}`).join(" ");
	};
	const growWords = (id) => timeLeft(CROPS[id].grow * sec);
	const progress = (p) => 1 - (p.readyAt - st.t) / (CROPS[p.crop].grow * sec);
	const stage = (p) => (p.status === "empty" ? "plot-empty" : p.status === "ready" ? `${p.crop}-3` : `${p.crop}-${progress(p) < 0.5 ? 1 : 2}`);
	const empties = () => st.plots.flatMap((p, i) => (p.status === "empty" ? [i] : []));
	const ripes = () => st.plots.flatMap((p, i) => (p.status === "ready" ? [i] : []));

	// Can this crop be planted now? null, or the one-line reason (#1052: what's short, how many, where).
	const blocked = (id) => {
		const c = CROPS[id];
		if (c.level > LEVEL) return { kind: "lock", text: `Reach Level ${c.level} to grow ${lower(id)}.` };
		if (st.coins < c.price) return { kind: "coins", text: `${c.price - st.coins} coin${c.price - st.coins === 1 ? "" : "s"} short: deliver an order.` };
		return null;
	};

	// ---------- drawing ----------
	const build = (scene) => {
		const narrow = scene.offsetWidth < 600;
		const L = narrow ? layout.phone : layout.desk;
		scene.dataset.narrow = String(narrow);
		scene.innerHTML = `
			<div class="board" style="width:${L.w}px;height:${L.h}px">
				<div class="lot" style="left:${L.bakery.x}px;top:${L.bakery.y}px;width:${L.bakery.w}px"><img src="${src("bakery")}" alt=""><span class="name">Bakery</span></div>
				${L.plots.map((p, i) => `<div class="plot" data-i="${i}" style="left:${p.x - 60}px;top:${p.y - 35}px;z-index:${grid[i][0] + grid[i][1] + 1}"><img alt=""><button class="hit" data-i="${i}"></button></div>`).join("")}
			</div>
			<div class="hud-top">
				<div class="coinwrap"><p class="tally"><span class="hud-piece">${coinSvg}</span><span class="hud-pill num"></span></p></div>
				<div class="hud-meter" role="meter" aria-label="Level 3" aria-valuenow="60"><span class="hud-piece">3</span><span class="hud-pill"><span class="track"><span class="fill" style="width:60%;display:block"></span></span><span class="meter-value">24/40</span></span></div>
			</div>
			<div class="hud-bottom">
				<div class="storage-wrap"><button class="tile-btn storage" aria-label="Storage"><span class="tile"><img src="${src("silo")}" alt=""></span></button><span class="cap"></span></div>
				<button class="tile-btn orders" aria-label="Orders"><span class="tile"><img src="${src("order-board")}" alt=""></span></button>
			</div>
			<div class="fx"></div>`;
		scene.addEventListener("click", onClick);
		scene.addEventListener("pointerdown", onDown);
		fitZoom(scene);
		draw(scene);
	};

	const fitZoom = (scene) => {
		const L = scene.dataset.narrow === "true" ? layout.phone : layout.desk;
		const base = Math.min(scene.offsetWidth / (L.w + 10), (scene.offsetHeight - 150) / L.h);
		scene.style.setProperty("--z", String(base * st.zoom));
	};

	const draw = (scene) => {
		const v = scene.dataset.v;
		scene.classList.toggle("show-hits", st.hits);
		scene.classList.toggle("armed", v === "b" && st.armed !== null);
		for (const el of scene.querySelectorAll(".plot")) {
			const i = Number(el.dataset.i);
			const p = st.plots[i];
			const img = el.querySelector("img");
			const want = src(stage(p));
			if (img.getAttribute("src") !== want) img.setAttribute("src", want);
			el.classList.toggle("empty", p.status === "empty");
			el.classList.toggle("open", st.open === i && v !== "b");
			el.querySelector(".bar")?.remove();
			const pill = el.querySelector(".pill");
			if (p.status !== "growing" || v === "b") pill?.remove();
			if (p.status === "growing") {
				const words = `${ic.clock}${timeLeft(p.readyAt - st.t)}`;
				if (v !== "b") {
					if (pill) pill.innerHTML = words;
					else el.insertAdjacentHTML("beforeend", `<span class="pill">${words}</span>`);
				}
				if (v === "b") el.insertAdjacentHTML("beforeend", `<span class="bar"><span style="width:${Math.round(progress(p) * 100)}%"></span></span>`);
			}
			const hit = el.querySelector(".hit");
			hit.setAttribute("aria-label", p.status === "empty" ? `Plot ${i + 1}: empty, plant a crop` : p.status === "ready" ? `Harvest the ${lower(p.crop)} on plot ${i + 1}` : `Plot ${i + 1}: ${lower(p.crop)}, ready in ${timeLeft(p.readyAt - st.t)}`);
		}
		scene.querySelector(".tally .hud-pill").textContent = st.coins.toLocaleString("en");
		scene.querySelector(".tally").setAttribute("aria-label", `${st.coins} coins`);
		const cap = scene.querySelector(".cap");
		cap.textContent = `Silo ${st.silo}/${st.cap}`;
		cap.classList.toggle("full", st.silo >= st.cap);
		drawPopover(scene);
		if (v === "b") drawHarvestAll(scene);
	};

	const priceHtml = (id) => `<span class="price">${coinSvg}${CROPS[id].price}</span>`;
	const lockHtml = (id) => `<span class="lockmark">${ic.lock}Level ${CROPS[id].level}</span>`;

	const growingHtml = (p) => `
		<div class="grow"><img src="${src(p.crop)}" alt="">
			<div class="meter" role="meter" aria-valuenow="${Math.round(progress(p) * 100)}"><span class="meter-label">${CROPS[p.crop].name}</span><span class="meter-value">ready in ${timeLeft(p.readyAt - st.t)}</span><span class="track"><span class="fill" style="width:${Math.round(progress(p) * 100)}%;display:block"></span></span></div></div>`;

	const drawPopover = (scene) => {
		const v = scene.dataset.v;
		if (v === "b") return drawTray(scene);
		let pp = scene.querySelector(".pp");
		if (st.open === null) return pp?.remove();
		const p = st.plots[st.open];
		const fresh = !pp;
		if (fresh) {
			pp = document.createElement("section");
			pp.className = "popover pp";
			pp.setAttribute("role", "dialog");
			scene.append(pp);
		}
		pp.classList.toggle("strip", v === "c" && p.status === "empty");
		pp.setAttribute("aria-label", `Plot ${st.open + 1}`);
		const left = empties().length;
		const head = `<div class="pp-head"><h3>Plot ${st.open + 1}${v === "a" && p.status === "empty" && left > 1 ? ` <span class="sub">· ${left} empty</span>` : ""}</h3><button class="icon-btn close" aria-label="Close plot ${st.open + 1}">${ic.x}</button></div>`;
		let html;
		if (p.status === "growing") html = head + growingHtml(p);
		else if (v === "a") {
			html = `${head}<ul class="crops">${ids
				.map((id) => {
					const b = blocked(id);
					const c = CROPS[id];
					return `<li><button class="crop-row" data-crop="${id}" ${b ? "disabled" : ""} aria-pressed="${st.last === id && !b}">
						<img src="${src(id)}" alt=""><span><b>${c.name}</b><small>${b?.kind === "lock" ? `${ic.lock}Reach Level ${c.level}` : `${growWords(id)} · yields 2–3`}</small></span>${b?.kind === "lock" ? "" : priceHtml(id)}</button>${b?.kind === "coins" ? `<p class="why">${esc(b.text)}</p>` : ""}</li>`;
				})
				.join("")}</ul>${st.why ? `<p class="why">${esc(st.why)}</p>` : ""}`;
		} else {
			html = `<div class="bubbles">${ids
				.map((id) => {
					const b = blocked(id);
					const tip = b?.kind === "lock" ? `Reach Level ${CROPS[id].level} to unlock` : null;
					return `<button class="bub${st.tip === id ? " tip-on" : ""}" data-crop="${id}" aria-disabled="${Boolean(b)}" ${tip ? `data-tip="${tip}"` : ""} aria-label="${b ? `${CROPS[id].name}: ${tip ?? b.text}` : `Plant ${lower(id)}, ${CROPS[id].price} coins, ${growWords(id)}`}">
						<span><img src="${src(id)}" alt=""></span>${tip ? `<span class="lk">${ic.lock}</span>` : `${priceHtml(id)}<small>${growWords(id)}</small>`}</button>`;
				})
				.join("")}</div>${st.why ? `<p class="why">${esc(st.why)}</p>` : ""}`;
		}
		pp.innerHTML = html;
		position(scene, pp, fresh);
	};

	// Keeps the popover inside the screen beside its plot: above it, or below it near the top.
	const position = (scene, pp, fresh) => {
		const plot = scene.querySelector(`.plot[data-i="${st.open}"]`);
		const r = rel(plot, scene);
		const W = scene.offsetWidth;
		const w = pp.offsetWidth;
		const h = pp.offsetHeight;
		const cx = r.x + r.w / 2;
		const x = Math.max(8, Math.min(W - w - 8, cx - w / 2));
		const plotTop = r.y + r.h - (plot.querySelector("img").getBoundingClientRect().height / (scene.getBoundingClientRect().width / scene.offsetWidth));
		const above = plotTop - h - 14 > 64;
		const y = above ? plotTop - h - 10 : r.y + r.h + 12;
		pp.classList.toggle("below", !above);
		if (fresh) pp.style.transition = "none";
		pp.style.left = `${x}px`;
		pp.style.top = `${y}px`;
		pp.style.setProperty("--tip", `${Math.max(20, Math.min(w - 20, cx - x))}px`);
		if (fresh) {
			pp.offsetWidth;
			pp.style.transition = "";
			pp.animate([{ opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1 }], { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
		}
	};

	// B's tray: seed tiles, then the seed in hand with Plant all.
	const drawTray = (scene) => {
		let t = scene.querySelector(".tray-b");
		if (st.open === null && st.armed === null) return t?.remove();
		if (!t) {
			t = document.createElement("section");
			t.className = "tray-b";
			t.setAttribute("role", "dialog");
			scene.append(t);
		}
		const p = st.open === null ? null : st.plots[st.open];
		const close = `<button class="icon-btn close" aria-label="Close">${ic.x}</button>`;
		if (p?.status === "growing") {
			t.setAttribute("aria-label", `Plot ${st.open + 1}`);
			t.innerHTML = `<div class="pp-head"><h3>Plot ${st.open + 1}</h3>${close}</div>${growingHtml(p)}`;
			return;
		}
		const left = empties();
		const armed = st.armed;
		const cost = armed ? CROPS[armed].price * left.length : 0;
		t.setAttribute("aria-label", armed ? `Planting ${lower(armed)}` : `Plot ${st.open + 1}`);
		const title = armed ? (left.length ? `Planting ${lower(armed)} <span class="sub">· tap empty plots</span>` : `Field planted`) : `Plot ${st.open + 1} <span class="sub">· pick a seed</span>`;
		t.innerHTML = `<div class="pp-head"><h3>${title}</h3>${close}</div>
			<div class="tiles">${ids
				.map((id) => {
					const b = blocked(id);
					const lock = b?.kind === "lock";
					return `<button class="seed" data-crop="${id}" ${lock ? "disabled" : ""} aria-pressed="${armed === id}"><img src="${src(id)}" alt=""><b>${CROPS[id].name}</b>${lock ? lockHtml(id) : `${priceHtml(id)}<small>${growWords(id)}</small>`}</button>`;
				})
				.join("")}</div>
			${st.why ? `<p class="why">${esc(st.why)}</p>` : ""}
			${armed ? `<div class="actions">${left.length ? `<button class="btn primary plant-all">Plant all ${left.length} · ${coinSvg.replace("<svg", '<svg style="width:20px;height:20px"')} ${cost}</button>` : ""}<button class="btn done">Done</button></div>` : ""}`;
	};

	// B's Harvest all: over the field while two or more plots are ripe.
	const drawHarvestAll = (scene) => {
		let b = scene.querySelector(".harvest-all");
		const n = ripes().length;
		if (n < 2) return b?.remove();
		if (!b) {
			b = document.createElement("button");
			b.className = "btn primary harvest-all";
			scene.append(b);
			b.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
		}
		const crop = st.plots[ripes()[0]].crop;
		b.innerHTML = `<img src="${src(crop)}" alt="">Harvest all · ${n}`;
		const top = rel(scene.querySelector('.plot[data-i="0"]'), scene);
		const right = rel(scene.querySelector('.plot[data-i="2"]'), scene);
		const left = rel(scene.querySelector('.plot[data-i="3"]'), scene);
		b.style.left = `${(left.x + right.x + right.w) / 2}px`;
		b.style.top = `${Math.max(64, top.y - 92)}px`;
	};

	const drawAll = () => {
		for (const s of scenes()) draw(s);
		const words = st.plots.map((p, i) => `${i + 1} ${p.status === "empty" ? "empty" : p.status === "ready" ? `${lower(p.crop)} ripe` : lower(p.crop)}`).join(" · ");
		document.querySelector("#state").innerHTML = `<span id="taps">Taps: ${st.taps}</span> · plots ${words} · coins ${st.coins} · silo ${st.silo}/${st.cap}`;
	};

	// ---------- geometry ----------
	const rel = (el, scene) => {
		const r = el.getBoundingClientRect();
		const s = scene.getBoundingClientRect();
		const k = s.width / scene.offsetWidth || 1;
		return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
	};
	const toScene = (scene, e) => {
		const s = scene.getBoundingClientRect();
		const k = s.width / scene.offsetWidth || 1;
		return [(e.clientX - s.left) / k, (e.clientY - s.top) / k];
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

	// ---------- planting ----------
	const pop = (i) => {
		for (const s of scenes()) s.querySelector(`.plot[data-i="${i}"] > img`)?.animate([{ scale: "1 1" }, { scale: "1.08 .9", offset: 0.35 }, { scale: ".97 1.04", offset: 0.7 }, { scale: "1 1" }], { duration: 260, easing: "ease-out" });
	};
	const plant = (i, id) => {
		const p = st.plots[i];
		if (p.status !== "empty") return { ok: true };
		const b = blocked(id);
		if (b) return { ok: false, why: b.text };
		st.coins -= CROPS[id].price;
		st.plots[i] = { status: "growing", crop: id, readyAt: st.t + CROPS[id].grow * sec };
		st.last = id;
		pop(i);
		return { ok: true };
	};

	// ---------- harvesting ----------
	const say = (i) => {
		for (const s of scenes()) {
			const plot = s.querySelector(`.plot[data-i="${i}"]`);
			plot.querySelector("img").animate([{ translate: "0 0" }, { translate: "-4px 0" }, { translate: "4px 0" }, { translate: "-3px 0" }, { translate: "0 0" }], { duration: 320 });
			s.querySelector(".full-line")?.remove();
			const r = rel(plot, s);
			const el = document.createElement("p");
			el.className = "full-line";
			el.setAttribute("role", "status");
			el.innerHTML = `${ic.alert}Silo full!`;
			s.append(el);
			// Above the field, on the ground: red on ripe wheat doesn't read.
			const W = s.offsetWidth;
			const top = Math.min(...[...s.querySelectorAll(".plot > img")].map((img) => rel(img, s).y));
			const x = r.x + r.w / 2 - el.offsetWidth / 2;
			el.style.left = `${Math.max(8, Math.min(W - el.offsetWidth - 8, x))}px`;
			el.style.top = `${top - el.offsetHeight - 10}px`;
			el.animate([{ opacity: 0, translate: "0 14px", easing: "cubic-bezier(0.22, 1, 0.36, 1)" }, { opacity: 1, translate: "0 0", offset: 0.19 }, { opacity: 1, translate: "0 0", offset: 0.9 }, { opacity: 0, translate: "0 0" }], { duration: 3200, fill: "forwards" }).finished.then(() => el.remove());
		}
	};

	const flyOut = async (scene, i, id, n) => {
		const fx = scene.querySelector(".fx");
		const plot = rel(scene.querySelector(`.plot[data-i="${i}"]`), scene);
		const target = centre(rel(scene.querySelector(".storage .tile"), scene));
		const [sx, sy] = centre(plot);
		const label = `+${n} ${lower(id)}`;
		const at = put(fx, `<span class="badge lifted">${esc(label)}</span>`, 0, 0);
		const w = at.offsetWidth;
		at.animate([{ transform: `translate(${sx - w / 2}px,${sy - 30}px)`, opacity: 0 }, { transform: `translate(${sx - w / 2}px,${sy - 44}px)`, opacity: 1, offset: 0.25 }, { transform: `translate(${sx - w / 2}px,${sy - 58}px)`, opacity: 0 }], { duration: 1000, easing: "ease-out" }).finished.then(() => at.remove());
		const size = 34;
		const flights = Array.from({ length: n }, (_, k) => {
			const p0 = [sx + (k - (n - 1) / 2) * 16, sy - 12];
			const el = put(fx, `<img src="${src(id)}" alt="" style="width:${size}px;height:${size}px;display:block">`, p0[0] - size / 2, p0[1] - size / 2);
			const frames = arc(p0, target, 110).map(([x, y, t]) => ({ transform: `translate(${x - size / 2}px,${y - size / 2}px) scale(${1 - t * 0.45})`, opacity: t > 0.9 ? 0.5 : 1 }));
			return el.animate(frames, { duration: 650, easing: "cubic-bezier(0.45, 0, 0.55, 1)", delay: k * 110, fill: "both" }).finished.then(() => el.remove());
		});
		await Promise.all(flights);
		scene.querySelector(".storage .tile").animate([{ scale: 1 }, { scale: 1.1 }, { scale: 1 }], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
		const tile = rel(scene.querySelector(".storage .tile"), scene);
		const plus = put(fx, `<span class="badge success lifted" style="white-space:nowrap">${esc(label)}</span>`, 0, 0);
		const pw = plus.offsetWidth;
		const px = Math.max(4, tile.x + tile.w / 2 - pw / 2);
		plus.animate([{ transform: `translate(${px}px,${tile.y - 28}px)`, opacity: 0 }, { transform: `translate(${px}px,${tile.y - 37}px)`, opacity: 1, offset: 0.2 }, { transform: `translate(${px}px,${tile.y - 46}px)`, opacity: 1, offset: 0.75 }, { transform: `translate(${px}px,${tile.y - 50}px)`, opacity: 0 }], { duration: 1300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }).finished.then(() => plus.remove());
	};

	// The sim's harvest: draw the yield, refuse it whole if the silo can't hold it. Crops in flight
	// count against the silo before they land.
	let pending = 0;
	const room = () => st.cap - st.silo - pending;
	const harvestChecked = (i) => {
		const p = st.plots[i];
		if (p.status !== "ready") return "skip";
		const n = Math.random() < 0.1 ? 3 : 2;
		if (n > room()) {
			say(i);
			return "full";
		}
		st.plots[i] = { status: "empty" };
		pending += n;
		const id = p.crop;
		Promise.all(scenes().map((s) => flyOut(s, i, id, n))).then(() => {
			pending -= n;
			st.silo += n;
			drawAll();
		});
		return "ok";
	};

	const harvestAll = async () => {
		for (const i of ripes()) {
			if (harvestChecked(i) === "full") break;
			drawAll();
			await wait(140);
		}
		drawAll();
	};

	// ---------- events ----------
	const close = () => {
		st.tip = null;
		st.open = null;
		st.armed = null;
		st.why = null;
	};
	const openPlot = (i) => {
		st.open = i;
		st.why = null;
	};

	function onClick(e) {
		const scene = e.currentTarget;
		const v = scene.dataset.v;
		if (e.detail > 0 && e.target.closest("button")) st.taps += v === "c" && (e.target.closest(".bub") || e.target.closest(".hit")) ? 0 : 1;
		if (e.target.closest(".close, .done")) {
			close();
			return drawAll();
		}
		const hit = e.target.closest(".hit");
		if (hit) {
			const i = Number(hit.dataset.i);
			const p = st.plots[i];
			if (v === "c") return; // C acts on pointerdown (tap, drag and swipe).
			if (p.status === "ready") {
				harvestChecked(i);
				return drawAll();
			}
			if (v === "b" && st.armed && p.status === "empty") {
				const r = plant(i, st.armed);
				st.why = r.ok ? null : r.why;
				return drawAll();
			}
			if (st.open === i && v === "a") close();
			else openPlot(i);
			if (v === "b") st.armed = null;
			return drawAll();
		}
		const row = e.target.closest(".crop-row");
		if (row && st.open !== null) {
			const r = plant(st.open, row.dataset.crop);
			if (!r.ok) st.why = r.why;
			else {
				st.why = null;
				// A moves along: to the next empty plot in order, or closes when the field is full.
				const next = empties();
				const after = next.find((k) => k > st.open) ?? next[0];
				st.open = after ?? null;
			}
			return drawAll();
		}
		const seed = e.target.closest(".seed");
		if (seed) {
			const id = seed.dataset.crop;
			const b = blocked(id);
			st.armed = id;
			if (st.open !== null && st.plots[st.open].status === "empty") {
				const r = plant(st.open, id);
				st.why = r.ok ? null : r.why;
			} else st.why = b?.text ?? null;
			// The seed is in hand now: the tray speaks for the field, not for the plot it opened on.
			st.open = null;
			return drawAll();
		}
		if (e.target.closest(".plant-all")) {
			let why = null;
			for (const i of empties()) {
				const r = plant(i, st.armed);
				if (!r.ok) {
					why = r.why.replace(": ", " for the rest: ");
					break;
				}
			}
			st.why = why;
			if (!why) close();
			return drawAll();
		}
		if (e.target.closest(".harvest-all")) return harvestAll();
		if (e.target.closest(".storage, .orders")) return;
		if (!e.target.closest(".pp, .tray-b") && st.open !== null) {
			close();
			drawAll();
		}
	}

	// C: a bubble planted by tap or dragged across plots; a ripe plot harvested by tap or swipe.
	let gesture = null;
	// The tooltip lives in the state, so the once-a-second redraw keeps it.
	let tipTimer = 0;
	const showTip = (crop) => {
		st.tip = crop;
		clearTimeout(tipTimer);
		tipTimer = setTimeout(() => {
			st.tip = null;
			drawAll();
		}, 2200);
	};
	function onDown(e) {
		const scene = e.currentTarget;
		if (scene.dataset.v !== "c") return;
		const bub = e.target.closest(".bub");
		const hit = e.target.closest(".hit");
		if (bub) {
			e.preventDefault();
			st.taps++;
			gesture = { kind: "plant", scene, crop: bub.dataset.crop, x: e.clientX, y: e.clientY, moved: false, ghost: null, id: e.pointerId };
		} else if (hit) {
			const i = Number(hit.dataset.i);
			const p = st.plots[i];
			st.taps++;
			if (p.status === "ready") {
				e.preventDefault();
				harvestChecked(i);
				gesture = { kind: "harvest", scene, stopped: false, id: e.pointerId };
				drawAll();
			} else {
				if (st.open === i) close();
				else openPlot(i);
				drawAll();
			}
			return;
		}
	}
	document.addEventListener("pointermove", (e) => {
		if (!gesture || e.pointerId !== gesture.id) return;
		const { scene } = gesture;
		if (gesture.kind === "plant") {
			if (!gesture.moved && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 8) return;
			if (!gesture.moved) {
				gesture.moved = true;
				gesture.ghost = put(scene.querySelector(".fx"), `<img src="${src(gesture.crop)}" alt="" style="width:52px;height:52px;display:block">`, 0, 0);
				gesture.ghost.className = "ghost";
				// A drag paints the field, so the strip gets out of the way.
				st.open = null;
				st.why = null;
				drawAll();
				const b = blocked(gesture.crop);
				if (b) {
					st.why = b.kind === "lock" ? null : b.text;
					gesture.dead = true;
					drawAll();
				}
			}
			const [x, y] = toScene(scene, e);
			gesture.ghost.style.transform = `translate(${x - 26}px, ${y - 46}px) scale(1.1)`;
			if (gesture.dead) return;
			const plot = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.classList?.contains("hit"));
			if (plot && st.plots[Number(plot.dataset.i)].status === "empty") {
				const r = plant(Number(plot.dataset.i), gesture.crop);
				if (!r.ok) {
					st.why = r.why.replace(": ", " for the rest: ");
					gesture.dead = true;
				}
				drawAll();
			}
		} else if (!gesture.stopped) {
			const plot = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.classList?.contains("hit"));
			if (plot && st.plots[Number(plot.dataset.i)].status === "ready") {
				if (harvestChecked(Number(plot.dataset.i)) === "full") gesture.stopped = true;
				drawAll();
			}
		}
	});
	const end = (e) => {
		if (!gesture || e.pointerId !== gesture.id) return;
		const g = gesture;
		gesture = null;
		if (g.kind !== "plant") return;
		g.ghost?.remove();
		if (blocked(g.crop)?.kind === "lock") {
			showTip(g.crop);
			drawAll();
			return;
		}
		if (!g.moved && st.open !== null) {
			const r = plant(st.open, g.crop);
			if (!r.ok) st.why = r.why;
			else close();
		} else if (g.moved && !g.dead) close();
		drawAll();
	};
	document.addEventListener("pointerup", end);
	document.addEventListener("pointercancel", end);

	// The variant re-renders each frame (kit.js); build every new scene.
	const watch = new MutationObserver(() => {
		close();
		for (const s of scenes()) if (!s.firstChild) build(s);
		drawAll();
	});
	for (const body of document.querySelectorAll("#stage .frame-body")) watch.observe(body, { childList: true });
	for (const s of scenes()) if (!s.firstChild) build(s);

	// The clock: real time; ripening at readyAt. A ripe crop hops every 6 s, like waiting goods.
	let tick = 0;
	setInterval(() => {
		tick++;
		st.t += sec;
		let changed = false;
		st.plots.forEach((p, i) => {
			if (p.status === "growing" && p.readyAt <= st.t) {
				st.plots[i] = { status: "ready", crop: p.crop };
				changed = true;
			}
		});
		if (changed || st.plots.some((p) => p.status === "growing")) drawAll();
		if (tick % 6) return;
		for (const s of scenes()) {
			ripes().forEach((i, k) => s.querySelector(`.plot[data-i="${i}"] > img`)?.animate([{ translate: "0 0" }, { translate: "0 -7px", offset: 0.35 }, { translate: "0 0", offset: 0.6 }, { translate: "0 -2px", offset: 0.75 }, { translate: "0 0" }], { duration: 520, delay: k * 90, easing: "ease-in-out" }));
		}
	}, 1000);

	// ---------- the controls ----------
	const press = (sel, attr, val) => {
		for (const b of document.querySelectorAll(sel)) b.setAttribute("aria-pressed", String(b.dataset[attr] === String(val)));
	};
	const toggle = (id, key, after) => {
		const b = document.querySelector(id);
		b.addEventListener("click", () => {
			st[key] = !st[key];
			b.setAttribute("aria-pressed", String(st[key]));
			after?.();
			drawAll();
		});
	};
	toggle("#hits", "hits");
	toggle("#short", "short", () => (st.coins = st.short ? 3 : 50));
	toggle("#full", "full", () => (st.silo = st.full ? 45 : 31));
	document.querySelector("#clear").addEventListener("click", () => {
		st.plots = st.plots.map(() => ({ status: "empty" }));
		st.taps = 0;
		close();
		drawAll();
	});
	document.querySelector("#ripen").addEventListener("click", () => {
		st.plots = st.plots.map((p) => (p.status === "empty" ? { status: "ready", crop: st.last ?? "wheat" } : { status: "ready", crop: p.crop }));
		st.taps = 0;
		close();
		drawAll();
	});
	document.querySelector("#skip").addEventListener("click", () => {
		st.t += 60 * sec;
		st.plots = st.plots.map((p) => (p.status === "growing" && p.readyAt <= st.t ? { status: "ready", crop: p.crop } : p));
		drawAll();
	});
	document.querySelector("#reset-taps").addEventListener("click", () => {
		st.taps = 0;
		drawAll();
	});
	for (const b of document.querySelectorAll("[data-zoom]"))
		b.addEventListener("click", () => {
			st.zoom = Number(b.dataset.zoom);
			press("[data-zoom]", "zoom", st.zoom);
			for (const s of scenes()) fitZoom(s);
			drawAll();
		});
	press("[data-zoom]", "zoom", st.zoom);
	drawAll();
}
