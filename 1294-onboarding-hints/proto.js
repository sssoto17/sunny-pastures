/* global document, addEventListener, setTimeout, clearTimeout, setInterval */
// PROTOTYPE, throwaway (#1294): a tag on the piece shows a new player what to do next, from planting
// wheat to buying the first building. Everything but the tag is a stand-in: the map's places, zoom and
// HUD copy main; prices, times, orders and Levels are the game's content, except that wheat grows ten
// times faster here.
{
	const S = globalThis.SPRITES;
	const src = (n) => S[n]?.src ?? "";
	const FAST = 10;
	const GROW = 120000 / FAST;

	// ---------- the map (lots.ts, view.ts) ----------
	const tile = { w: 128, h: 74 };
	const PLOTS = [[3, 1], [4, 1], [6, 1], [2, 2], [4, 3], [5, 3]].map(([col, row]) => ({ col, row, fp: 1, sprite: "plot-empty" }));
	const FIXED = [
		{ kind: "barn", col: 0, row: 1, fp: 2, sprite: "barn-building", label: "Barn" },
		{ kind: "stall", col: 1, row: 6, fp: 1, sprite: "order-stall", label: "Order stall" },
	];
	const SALE = {
		mill: { col: -1, row: 4, fp: 1, sprite: "feed-mill", name: "Feed mill", price: 30, level: 2, words: "Makes chicken feed from wheat." },
		chicken: { col: 5, row: 5, fp: 2, sprite: "chicken-pen", name: "Chicken pen", price: 30, level: 2, words: "Chickens lay eggs when fed chicken feed." },
		bakery: { col: 3, row: -1, fp: 2, sprite: "bakery", name: "Bakery", price: 50, level: 3 },
		cow: { col: 7, row: -2, fp: 2, sprite: "cow-pen", name: "Cow pen", price: 80, level: 4 },
		dairy: { col: 9, row: 3, fp: 2, sprite: "dairy", name: "Dairy", price: 80, level: 4 },
	};
	const box = (l) => ({ x: ((l.col - (l.row + l.fp - 1)) * tile.w) / 2, y: ((l.col + l.row) * tile.h) / 2, w: tile.w * l.fp, h: tile.h * l.fp });
	const bounds = (bs) => {
		const x = Math.min(...bs.map((b) => b.x));
		const y = Math.min(...bs.map((b) => b.y));
		return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
	};
	const starting = bounds([...PLOTS, ...FIXED].map(box));
	const all = bounds([...PLOTS, ...FIXED, ...Object.values(SALE)].map(box));
	const frameH = starting.h + tile.w;
	const frame = { cx: all.x + all.w / 2, cy: all.y + all.h / 2, w: starting.w, h: frameH };
	const mapBox = (phone) => (phone ? { x: 0, y: 76, w: 284, h: 644 } : { x: 0, y: 84, w: 1024, h: 508 });
	const camera = (phone) => {
		const m = mapBox(phone);
		const s = Math.min(3, Math.max(0.6, 0.875 * Math.min(m.w / frame.w, m.h / frame.h)));
		return { s, x: m.x + m.w / 2 - frame.cx * s, y: m.y + m.h / 2 - frame.cy * s };
	};

	// ---------- state ----------
	const plots = (kind) => PLOTS.map(() => ({ s: kind, at: Date.now() + GROW }));
	const START = { xp: 0, coins: 50, wheat: 0, plots: () => plots("empty") };
	const STATES = {
		first: { ...START, label: "First visit", note: true },
		plant: { ...START, label: "Plant" },
		growing: { ...START, label: "Growing", coins: 38, plots: () => plots("growing") },
		ripe: { ...START, label: "Harvest", coins: 38, plots: () => plots("ripe") },
		order: { ...START, label: "Deliver", coins: 38, xp: 6, wheat: 12 },
		l2: { ...START, label: "Buy at Level 2", coins: 70, xp: 10, wheat: 8, sent: [0] },
		done: { ...START, label: "Later on", coins: 40, xp: 12, wheat: 8, sent: [0], owned: ["mill"] },
	};
	const ORDERS = [4, 6, 5];
	const st = {};
	const reset = (id) => {
		const s = STATES[id];
		Object.assign(st, { xp: s.xp, coins: s.coins, wheat: s.wheat, plots: s.plots(), sent: new Set(s.sent), owned: new Set(s.owned), note: !!s.note, strip: null, open: null, tip: null, board: false, levelUp: false, popped: null, carry: null });
	};
	const level = () => (st.xp >= 30 ? 3 : st.xp >= 10 ? 2 : 1);
	const isReady = (i) => !st.sent.has(i) && st.wheat >= ORDERS[i];
	const readyCount = () => ORDERS.filter((_, i) => isReady(i)).length;

	// THE RULE: which step waits, from the farm alone, so nothing has to be stored
	// and a player who comes back sees the step they are at.
	const stepOf = () => {
		if (st.owned.size > 0 || level() > 2) return null; // the first building is bought: never again
		if (level() === 2) return "buy";
		if (readyCount() > 0) return "deliver";
		const has = (s) => st.plots.some((p) => p.s === s);
		if (has("ripe")) return "harvest";
		if (has("empty")) return has("growing") ? "more" : "plant";
		return "wait";
	};
	// Never two things at once: a hint waits while a note, a dialog or an offer is open.
	const isQuiet = () => !st.note && !st.board && !st.levelUp && st.open === null && st.carry === null;
	const left = () => {
		const ms = Math.max(0, Math.min(...st.plots.filter((p) => p.s === "growing").map((p) => p.at)) - Date.now()) * FAST;
		const s = Math.ceil(ms / 1000);
		return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
	};
	const ORDER_OF_PLOTS = [4, 1, 0, 5, 3, 2]; // nearest the middle of the first view first
	const plotFor = (s) => ORDER_OF_PLOTS.find((i) => st.plots[i].s === s) ?? null;

	// ---------- pictures ----------
	const svg = (body, attrs = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${attrs}>${body}</svg>`;
	const ic = {
		lock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
		info: svg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
		plus: svg('<path d="M5 12h14M12 5v14"/>'),
		minus: svg('<path d="M5 12h14"/>'),
		locate: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
		x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
		bell: '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 20a2 2 0 0 0 3.4 0" fill="none"/><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9"/><path d="M12 3V1.5" fill="none"/></svg>',
	};
	const img = (n, cls = "") => `<img class="${cls}" src="${src(n)}" alt="">`;
	const coin = () => img("coins", "coin");

	// ---------- scenes ----------
	const views = new Map();
	const scenes = () => [...document.querySelectorAll("#stage .scene")];
	const isPhone = (scene) => scene.closest(".phone") !== null;
	const view = (scene) => views.get(scene) ?? camera(isPhone(scene));
	const zoomOf = (scene) => Number(scene.closest(".frame").style.zoom || 1);
	const applyView = (scene, glide = false) => {
		const c = view(scene);
		const g = scene.querySelector(".ground");
		g.classList.toggle("glide", glide);
		g.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.s})`;
		scene.style.setProperty("--s", String(c.s));
	};
	const glideTo = (scene, l, down = 0.4) => {
		const b = box(l);
		const c = view(scene);
		const m = mapBox(isPhone(scene));
		views.set(scene, { s: c.s, x: m.x + m.w / 2 - (b.x + b.w / 2) * c.s, y: m.y + m.h * down - (b.y + b.h / 2) * c.s });
		applyView(scene, true);
	};
	// Glides only when the lot, with room for its words, is not already in the map's box.
	const bringIn = (scene, l) => {
		const b = box(l);
		const c = view(scene);
		const m = mapBox(isPhone(scene));
		const [x, y] = [c.x + (b.x + b.w / 2) * c.s, c.y + (b.y + b.h / 2) * c.s];
		if (x < m.x + 110 || x > m.x + m.w - 110 || y < m.y + 110 || y > m.y + m.h - 90) glideTo(scene, l);
	};
	const ground = () => {
		const g = { x: -1600, y: -1200, w: 3600, h: 2800 };
		const url = `url('${src("grass-tile")}')`;
		return `<div class="grass" style="left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;background-image:${url},${url};background-size:${tile.w}px ${tile.h}px;background-position:${-g.x}px ${-g.y}px,${tile.w / 2 - g.x}px ${tile.h / 2 - g.y}px"></div>`;
	};
	const basket = () => {
		const s = S["props/carrot_basket_1"];
		if (!s) return "";
		const [x, y] = [((1.8125 - 5.9375) * tile.w) / 2 + tile.w / 2, ((1.8125 + 5.9375) * tile.h) / 2 + tile.h / 2];
		return `<img class="prop" src="${s.src}" alt="" style="left:${x - 26}px;top:${y - 43}px;width:52px;height:43px;z-index:7">`;
	};
	const lotHtml = (l, cls, data) => {
		const b = box(l);
		return `<button class="lot ${cls}" ${data} style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;z-index:${l.col + l.row + 2 * (l.fp - 1) + 4}" aria-label="${l.label ?? l.name ?? ""}"><img src="${src(l.sprite)}" alt=""></button>`;
	};
	const diamond = (w, h, k = 0.2) => {
		const p = [[w / 2, 1], [w - 1, h / 2], [w / 2, h - 1], [1, h / 2]];
		const along = (a, b) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
		return `${p.map((c, i) => `${i ? "L" : "M"}${along(c, p[(i + 3) % 4]).join(" ")} Q${c.join(" ")} ${along(c, p[(i + 1) % 4]).join(" ")}`).join(" ")} Z`;
	};
	const fit = (image) => {
		const btn = image.parentElement;
		const fp = Number(btn.dataset.fp);
		const real = image.naturalWidth > 0 && !image.src.endsWith(".svg");
		Object.assign(image.style, real ? { width: `${image.naturalWidth / 6}px`, height: `${image.naturalHeight / 6}px` } : { width: `${tile.w * fp}px`, height: `${tile.w * fp}px` });
	};
	const build = (scene) => {
		scene.innerHTML = `
			<div class="ground">${ground()}<div class="outlines"></div>${basket()}
				${PLOTS.map((l, i) => lotHtml({ ...l, label: `Plot ${i + 1}` }, "plot", `data-plot="${i}" data-fp="1" data-act="plot"`)).join("")}
				${FIXED.map((l) => lotHtml(l, l.kind, `data-fp="${l.fp}" data-act="${l.kind === "stall" ? "orders" : ""}"`)).join("")}
				${Object.entries(SALE).map(([id, l]) => lotHtml(l, "sale", `data-lot="${id}" data-fp="${l.fp}" data-act="lot"`)).join("")}
				<div class="labels"></div><div class="fx"></div></div>
			<div class="hud">
				<div class="top"><div class="me"><span class="face">P<span class="lvl"></span></span><span class="plate"><span class="line"><b>Poppy</b><span class="xp-n"></span></span><span class="track"><span class="fill"></span></span></span></div>
				${isPhone(scene) ? "" : infoBtn()}
				<p class="tally"><span class="hud-piece">${img("coins")}</span><span class="hud-pill coins-n"></span></p></div>
				<div class="tiles">${isPhone(scene) ? infoBtn() : ""}<button class="tile-btn orders" data-act="orders" aria-label="Orders"><span class="tile">${img("veggie-crate")}</span><span class="badge attention" hidden></span></button><button class="tile-btn" aria-label="Storage"><span class="tile">${img("barn")}</span></button></div>
				<div class="slot" style="display:contents"></div>
			</div>
			${isPhone(scene) ? "" : `<span class="tray"><button class="icon-btn" data-act="zoom-in" aria-label="Zoom in">${ic.plus}</button><button class="icon-btn" data-act="zoom-out" aria-label="Zoom out">${ic.minus}</button><button class="icon-btn" data-act="recentre" aria-label="Recentre">${ic.locate}</button></span>`}
			<div class="over" style="display:contents"></div>
			<p class="sr" role="status"></p>`;
		for (const image of scene.querySelectorAll(".lot > img")) {
			image.addEventListener("load", () => fit(image));
			fit(image);
		}
		applyView(scene);
		press(scene);
		scene.addEventListener("click", (e) => onClick(scene, e));
	};
	const infoBtn = () => `<button class="icon-btn info-btn" data-act="info" aria-label="Where your farm is saved">${ic.info}</button>`;

	// ---------- the words of each step ----------
	const TAG = {
		plant: "Tap a plot to plant wheat",
		more: "Plant the other plots too",
		harvest: "Ripe! Tap it, or swipe across the field",
		deliver: "You can deliver an order",
		buy: "Buy your first building",
	};
	// What a screen reader hears as each step starts.
	const SAID = {
		plant: "Plant some wheat. Tap an empty plot.",
		strip: "Plant some wheat. Tap the wheat, or drag it across the plots.",
		more: "Plant the other plots. Orders ask for several wheat.",
		harvest: "Harvest your wheat. Tap a ripe plot, or swipe across them.",
		deliver: "Deliver an order. Open Orders and pick a ready one.",
		buy: "Buy your first building.",
	};
	const targetPlot = (step) => plotFor(step === "harvest" ? "ripe" : step === "wait" ? "growing" : "empty");
	const under = (l) => {
		const b = box(l);
		return `left:${b.x + b.w / 2}px;top:${b.y + b.h - 6}px`;
	};
	// Where the tag hangs. On the map it stands in map space, so it pans with its piece.
	const tagHtml = (step, scene) => {
		if (st.strip !== null) return { map: pin(under(PLOTS[st.strip]), "below", "Tap the wheat to plant it, or drag it across the field") };
		if (step === "deliver") return { hud: true };
		if (step === "buy") {
			const a = artBox(scene, '[data-lot="mill"]', SALE.mill);
			return { map: pin(`left:${a.x + a.w / 2}px;top:${a.y - 6}px`, "above", TAG.buy, "up") };
		}
		if (step === "wait") return { map: pin(under(PLOTS[targetPlot(step)]), "below", `<span class="left">Ready in ${left()}</span><small>It grows while you’re away too</small>`) };
		return { map: pin(under(PLOTS[targetPlot(step)]), "below", TAG[step]) };
	};
	const pin = (at, side, words, cls = "") => `<span class="pin hint ${cls}" style="${at}"><span class="tag ${side}" style="display:block">${words}</span></span>`;

	// ---------- drawing ----------
	const put = (el, html) => {
		if (el.dataset.html === html) return;
		el.dataset.html = html;
		el.innerHTML = html;
	};
	const draw = (scene) => {
		const step = stepOf();
		put(scene.querySelector(".outlines"), Object.entries(SALE).filter(([id]) => !st.owned.has(id)).map(([, l]) => {
			const b = box(l);
			return `<svg class="outline ${level() >= l.level ? "open" : ""}" width="${b.w}" height="${b.h}" style="left:${b.x}px;top:${b.y}px" aria-hidden="true"><path d="${diamond(b.w, b.h)}"/></svg>`;
		}).join(""));
		for (const b of scene.querySelectorAll("[data-plot]")) {
			const p = st.plots[b.dataset.plot];
			const half = p.s === "growing" && p.at - Date.now() < GROW / 2;
			const want = src(p.s === "empty" ? "plot-empty" : p.s === "ripe" ? "wheat-3" : half ? "wheat-2" : "wheat-1");
			const image = b.firstElementChild;
			if (image.src !== want) image.src = want;
			b.classList.toggle("ripe", p.s === "ripe");
			b.classList.toggle("picked", st.strip === Number(b.dataset.plot));
			b.setAttribute("aria-label", `Plot ${Number(b.dataset.plot) + 1}, ${p.s === "empty" ? "empty" : p.s === "ripe" ? "wheat ready to harvest" : "wheat growing"}`);
		}
		for (const b of scene.querySelectorAll("[data-lot]")) {
			const id = b.dataset.lot;
			const owned = st.owned.has(id);
			b.classList.toggle("sale", !owned);
			b.classList.toggle("open", !owned && level() >= SALE[id].level);
			b.classList.toggle("pop", st.popped === id);
		}
		const isOn = step !== null && isQuiet();
		const tag = isOn ? tagHtml(step, scene) : {};
		const labels = Object.entries(SALE).filter(([id, l]) => !st.owned.has(id) && level() >= l.level && st.open !== id)
			.map(([id, l]) => `<span class="pin" style="${under(l)};margin-top:10px"><button class="buy" data-act="lot" data-lot-tag="${id}" aria-label="Buy ${l.name}, ${l.price} coins"><span class="badge lifted"><b>Buy</b>${coin()}${l.price}</span></button></span>`).join("");
		const stall = artBox(scene, ".lot.stall", FIXED[1]);
		const bell = readyCount() > 0 ? `<span class="pin at-mid" style="left:${stall.x + 0.1 * stall.w}px;top:${stall.y + 0.25 * stall.h}px"><button class="bell" data-act="orders" aria-label="Orders ready to deliver">${ic.bell}</button></span>` : "";
		const now = left();
		put(scene.querySelector(".labels"), (labels + bell + stripHtml() + offerHtml() + tipHtml() + (tag.map ?? "")).replaceAll(now, "@"));
		keepIn(scene);
		for (const el of scene.querySelectorAll(".tag .left")) el.textContent = `Ready in ${now}`;

		scene.querySelector(".lvl").textContent = String(level());
		const [from, to] = level() === 1 ? [0, 10] : level() === 2 ? [10, 30] : [30, 60];
		scene.querySelector(".xp-n").textContent = `${st.xp - from} / ${to - from} XP`;
		scene.querySelector(".me .fill").style.width = `${((st.xp - from) / (to - from)) * 100}%`;
		scene.querySelector(".coins-n").textContent = String(st.coins);
		const badge = scene.querySelector(".orders .badge");
		badge.hidden = readyCount() === 0;
		badge.style.display = badge.hidden ? "none" : "";
		badge.textContent = String(readyCount());
		const phone = isPhone(scene);
		put(scene.querySelector(".slot"), (st.note ? saveHtml() : "") + (tag.hud ? `<span class="tag ${phone ? "left" : "above"}">${TAG.deliver}</span>` : ""));
		put(scene.querySelector(".over"), (st.board ? boardHtml() : "") + (st.levelUp ? levelHtml() : ""));
		const said = isOn && step !== "wait" ? SAID[st.strip !== null ? "strip" : step] : "";
		const live = scene.querySelector('[role="status"]');
		if (live.textContent !== said) live.textContent = said;
	};
	// A tag or the crop strip near the screen's edge moves in; a tag's arrow stays on its piece.
	const keepIn = (scene) => {
		const c = view(scene);
		const w = isPhone(scene) ? 360 : 1024;
		for (const el of scene.querySelectorAll(".pin.hint > .tag, .strip-pop")) {
			const pinned = el.classList.contains("strip-pop") ? el : el.parentElement;
			const k = Math.max(1, 1 / c.s) * c.s;
			const x = c.x + parseFloat(pinned.style.left) * c.s;
			const half = (el.offsetWidth / 2) * k;
			const shift = (Math.max(0, 8 - (x - half)) - Math.max(0, x + half - (w - 8))) / k;
			// The strip moves in map px, a tag inside its own scaled pin.
			el.style.setProperty("--arrow", `${shift}px`);
			el.style.setProperty("--shift", `${el === pinned ? shift * Math.max(1, 1 / c.s) : shift}px`);
		}
	};
	// The art's box on the map: it stands on the footprint's front corner and is taller than it.
	const artBox = (scene, sel, l) => {
		const b = box(l);
		const image = scene.querySelector(`${sel} > img`);
		const [w, h] = [parseFloat(image.style.width), parseFloat(image.style.height)];
		return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h - h, w, h };
	};
	const stripHtml = () => {
		if (st.strip === null) return "";
		const b = box(PLOTS[st.strip]);
		return `<span class="pin up strip-pop" role="dialog" aria-label="Plant on plot ${st.strip + 1}" style="left:${b.x + b.w / 2}px;top:${b.y - 8}px">
			<button class="crop" data-act="crop" aria-label="Plant wheat, 2 coins, 2 min"><i>${img("wheat")}</i><span>${coin()}2</span><span>2 min</span></button>
			${[["corn", 4, "5 min"], ["strawberries", 6, "10 min"]].map(([c, p, t]) => `<button class="crop locked" aria-label="${c}, locked"><i>${img(c)}${ic.lock}</i><span>${coin()}${p}</span><span>${t}</span></button>`).join("")}</span>`;
	};
	const offerHtml = () => {
		const l = SALE[st.open];
		if (!l) return "";
		return `<div class="pin offer" style="${under(l)};margin-top:10px"><div class="card" role="dialog" aria-label="${l.name}"><div class="head"><h3>${l.name}</h3><button class="icon-btn" data-act="close" aria-label="Close ${l.name}">${ic.x}</button></div><p>${l.words}</p><button class="btn primary" data-act="buy" ${st.coins < l.price ? "disabled" : ""}>Buy ${coin()} ${l.price}</button></div></div>`;
	};
	const tipHtml = () => (st.tip ? `<span class="pin locked-tip" style="${under(SALE[st.tip])};margin-top:10px">${SALE[st.tip].name} opens at Level ${SALE[st.tip].level}</span>` : "");
	const saveHtml = () => `<div class="save" role="group" aria-label="Where your farm is saved"><div class="head"><h3>Where your farm is saved</h3><button class="icon-btn" data-act="info" aria-label="Close the note">${ic.x}</button></div><p>Your farm is saved in this browser only, so clearing its data or using another browser starts a new farm.</p></div>`;
	const boardHtml = () => {
		const n = readyCount();
		return `<div class="scrim" data-act="shut"><div class="board" role="dialog" aria-label="Orders"><div class="head"><div><h3>Orders</h3><p>${n ? `${n} ready to deliver` : "None ready yet"}</p></div><button class="icon-btn" data-act="shut" aria-label="Close Orders">${ic.x}</button></div><ul class="slips">${ORDERS.map((need, i) => st.sent.has(i) ? '<li class="slip wait">Next order in 2 min</li>' : `<li class="slip ${isReady(i) ? "ready" : ""}">${img("wheat", "pic")}<span class="have"><b>${st.wheat}</b> / ${need}</span><span class="pay"><span>${coin()}${need * 3}</span><span>${img("xp")}${need}</span></span><button class="btn primary" data-act="deliver" data-i="${i}" ${isReady(i) ? "" : "disabled"}>Deliver</button></li>`).join("")}</ul></div></div>`;
	};
	const levelHtml = () => `<div class="scrim level"><div class="dialog" role="dialog" aria-label="You reached Level 2"><div class="dialog-head"><h2>You reached Level 2</h2><button class="icon-btn" data-act="continue" aria-label="Close">${ic.x}</button></div><p class="coins-line">${coin()}20 level-up coins</p><ul><li>Feed mill, unlocked to buy</li><li>Chicken pen, unlocked to buy</li><li>2 more plots to buy</li><li>1 more order slot on the order board</li><li>Orders may now ask for chicken feed and eggs</li></ul><button class="btn primary" data-act="continue">Continue</button></div></div>`;

	// ---------- acting ----------
	const plant = (i) => {
		if (st.plots[i]?.s !== "empty" || st.coins < 2) return false;
		st.plots[i] = { s: "growing", at: Date.now() + GROW };
		st.coins -= 2;
		return true;
	};
	const harvest = (i) => {
		if (st.plots[i]?.s !== "ripe") return false;
		st.plots[i] = { s: "empty", at: 0 };
		st.wheat += 2;
		gainXp(1);
		const b = box(PLOTS[i]);
		for (const scene of scenes()) {
			const fx = document.createElement("span");
			fx.className = "pin gain";
			fx.style.cssText = `left:${b.x + b.w / 2}px;top:${b.y - 14}px`;
			fx.innerHTML = `${img("wheat")}+2`;
			scene.querySelector(".fx").append(fx);
			setTimeout(() => fx.remove(), 1200);
		}
		return true;
	};
	const gainXp = (n) => {
		const was = level();
		st.xp += n;
		if (level() > was && level() === 2) {
			st.coins += 20;
			st.levelUp = true;
		}
	};
	let tipTimer = 0;
	const onClick = (scene, e) => {
		if (scene.dataset.dragged === "1") return;
		const t = e.target.closest("[data-act]");
		let act = t?.dataset.act ?? "";
		let i = t?.dataset.plot === undefined ? null : Number(t.dataset.plot);
		// A pointer picks the plot whose tile it is on: the lots' boxes overlap.
		if (e.detail > 0 && !e.target.closest(".pin, .hud, .tray, .scrim")) {
			const hit = plotAt(scene, e);
			if (hit !== null) [act, i] = ["plot", hit];
			else if (act === "plot") act = "";
		}
		if (act === "shut" && t.classList.contains("scrim") && e.target !== t) return;
		const wasBuy = stepOf() === "buy" && isQuiet();
		if (act !== "crop" && !e.target.closest(".strip-pop")) {
			const was = st.strip;
			st.strip = null;
			if (act === "plot" && st.plots[i].s === "empty" && was !== i) st.strip = i;
		}
		if (act === "plot") harvest(i);
		else if (act === "crop") {
			plant(st.strip);
			st.strip = null;
		} else if (act === "orders") st.board = true;
		else if (act === "shut") st.board = false;
		else if (act === "deliver") {
			const n = Number(t.dataset.i);
			st.sent.add(n);
			st.wheat -= ORDERS[n];
			st.coins += ORDERS[n] * 3;
			gainXp(ORDERS[n]);
		} else if (act === "continue") st.levelUp = false;
		else if (act === "info") st.note = !st.note;
		else if (act === "lot") {
			const id = t.dataset.lot ?? t.dataset.lotTag;
			if (!st.owned.has(id)) {
				if (level() < SALE[id].level) {
					st.tip = id;
					clearTimeout(tipTimer);
					tipTimer = setTimeout(() => {
						st.tip = null;
						drawAll();
					}, 2400);
				} else {
					st.open = st.open === id ? null : id;
					if (st.open) glideTo(scene, SALE[id], 0.3);
				}
			}
		} else if (act === "buy") {
			st.coins -= SALE[st.open].price;
			st.owned.add(st.open);
			st.popped = st.open;
			st.open = null;
		} else if (act === "zoom-in" || act === "zoom-out") zoom(scene, act === "zoom-in" ? 1.25 : 0.8);
		else if (act === "recentre") {
			views.delete(scene);
			applyView(scene, true);
		} else if (st.open && !e.target.closest(".offer")) st.open = null;
		if (act === "close") st.open = null;
		// The map brings the first building in once, as the way there opens.
		if (!wasBuy && stepOf() === "buy" && isQuiet()) for (const s of scenes()) bringIn(s, SALE.mill);
		drawAll();
	};
	const zoom = (scene, k) => {
		const c = view(scene);
		const m = mapBox(isPhone(scene));
		const [mx, my] = [m.x + m.w / 2, m.y + m.h / 2];
		const s = Math.min(3, Math.max(0.6, c.s * k));
		views.set(scene, { s, x: mx - ((mx - c.x) * s) / c.s, y: my - ((my - c.y) * s) / c.s });
		applyView(scene, true);
	};
	const pointIn = (scene, e) => {
		const z = zoomOf(scene);
		const r = scene.getBoundingClientRect();
		return [(e.clientX - r.left) / z, (e.clientY - r.top) / z];
	};
	const plotAt = (scene, e) => {
		const c = view(scene);
		const [px, py] = pointIn(scene, e);
		const gx = ((px - c.x) / c.s - tile.w / 2) / (tile.w / 2);
		const gy = (py - c.y) / c.s / (tile.h / 2);
		const [col, row] = [Math.floor((gx + gy) / 2), Math.floor((gy - gx) / 2)];
		const i = PLOTS.findIndex((p) => p.col === col && p.row === row);
		return i === -1 ? null : i;
	};
	// One press handler: a drag from the wheat plants, a swipe from a ripe plot harvests, any other pans.
	const press = (scene) => {
		scene.addEventListener("pointerdown", (e) => {
			scene.dataset.dragged = "0";
			const crop = e.target.closest('[data-act="crop"]');
			const free = !e.target.closest(".pin, .hud, .tray, .scrim");
			if (!crop && !free) return;
			const c0 = view(scene);
			const p0 = pointIn(scene, e);
			const start = free ? plotAt(scene, e) : null;
			const mode = crop ? "plant" : start !== null && st.plots[start].s === "ripe" ? "harvest" : "pan";
			let ghost = null;
			const move = (m) => {
				const p = pointIn(scene, m);
				const [dx, dy] = [p[0] - p0[0], p[1] - p0[1]];
				if (scene.dataset.dragged === "0") {
					if (Math.hypot(dx, dy) < 4) return;
					scene.dataset.dragged = "1";
					if (mode === "pan") scene.classList.add("dragging");
					if (mode === "harvest") harvest(start);
					if (mode === "plant") {
						plant(st.strip);
						Object.assign(st, { strip: null, carry: "wheat" });
						ghost = Object.assign(document.createElement("img"), { className: "carried", src: src("wheat"), alt: "" });
						scene.append(ghost);
					}
					drawAll();
				}
				if (mode === "pan") {
					views.set(scene, { ...c0, x: c0.x + dx, y: c0.y + dy });
					applyView(scene);
					return;
				}
				if (ghost) Object.assign(ghost.style, { left: `${p[0]}px`, top: `${p[1]}px` });
				const i = plotAt(scene, m);
				if (i !== null && (mode === "plant" ? plant(i) : harvest(i))) drawAll();
			};
			const up = () => {
				removeEventListener("pointermove", move);
				removeEventListener("pointerup", up);
				removeEventListener("pointercancel", up);
				scene.classList.remove("dragging");
				ghost?.remove();
				st.carry = null;
				setTimeout(() => (scene.dataset.dragged = "0"), 0);
				drawAll();
			};
			addEventListener("pointermove", move);
			addEventListener("pointerup", up);
			addEventListener("pointercancel", up);
		});
	};

	// ---------- page ----------
	const SAYS = { plant: "plant wheat", more: "fill the other plots", wait: "wait for the wheat", harvest: "harvest", deliver: "deliver an order", buy: "buy the first building" };
	const drawAll = () => {
		for (const s of scenes()) {
			if (!s.firstChild) build(s);
			draw(s);
		}
		st.popped = null;
		const r = globalThis.ROUTE();
		const step = stepOf();
		document.querySelector("#state").innerHTML = `<b>${step === null ? "No step waits: the first building is bought, so hints never show again." : `Step waiting: ${SAYS[step]}.`}</b> ${step === null ? "" : isQuiet() ? "The tag shows at once and moves on when the step is done." : "The tag waits while something else is open."}`;
		for (const b of document.querySelectorAll("[data-state]")) b.setAttribute("aria-pressed", String(b.dataset.state === r.state));
	};
	const route = () => {
		const r = globalThis.ROUTE();
		if (r.frame) {
			document.body.dataset.solo = "";
			document.querySelector("#stage").dataset.show = r.frame;
		} else delete document.body.dataset.solo;
		reset(r.state);
		views.clear();
		drawAll();
		for (const s of scenes()) {
			applyView(s);
			if (stepOf() === "buy") bringIn(s, SALE.mill);
			keepIn(s);
		}
	};
	setInterval(() => {
		let grown = false;
		for (const p of st.plots) if (p.s === "growing" && p.at <= Date.now()) {
			p.s = "ripe";
			grown = true;
		}
		if (grown) drawAll();
		else for (const s of scenes()) draw(s);
	}, 250);

	document.querySelector("#states").innerHTML = Object.entries(STATES).map(([id, x]) => `<button class="chip" data-state="${id}">${x.label}</button>`).join("");
	document.querySelector("#states").addEventListener("click", (e) => {
		const b = e.target.closest("[data-state]");
		if (b && !globalThis.GO({ state: b.dataset.state })) route();
	});
	document.querySelector("#addresses").innerHTML = Object.entries(STATES).map(([id, x]) => `<p>${x.label}: <a href="#a-phone-${id}">phone</a> · <a href="#a-desktop-${id}">desktop</a></p>`).join("");
	addEventListener("keydown", (e) => {
		if (e.key !== "Escape") return;
		Object.assign(st, { open: null, strip: null, board: false, note: false });
		drawAll();
	});
	addEventListener("hashchange", route);
	route();
}
