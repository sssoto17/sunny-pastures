/* global document, addEventListener, setTimeout, clearTimeout, requestAnimationFrame */
// PROTOTYPE, throwaway (#1146), round 2. Three layouts of the Storage dialog over the farm as staging has it
// on 18 Dec 2026 (main b1fee691): #1132's HUD and the map's lots, the Dialog's dock (#1144) and the order
// board's SheetDialog (#1147) as the frames. The map and HUD are stand-ins: don't build them from here.
// Numbers are the game's content (packages/sim/src/content, rules version 3). State is in memory,
// one farm per frame; a state chip or a fixed address (address.js) starts it again.
{
	const { read, go } = globalThis.ADDRESS;
	const icons = {
		x: '<path d="M18 6 6 18M6 6l12 12"/>',
		alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
		check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
		up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
		plus: '<path d="M5 12h14M12 5v14"/>',
		minus: '<path d="M5 12h14"/>',
		locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
		info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
	};
	const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]}</svg>`;
	const coinSvg = document.querySelector(".strip .coin").outerHTML.replace(/class="[^"]*"/, 'class="coin"');
	const coinLg = coinSvg.replace('class="coin"', 'class="coin lg"');
	const price = (n) => `<span class="price">${coinSvg}${n}</span>`;
	const src = (name) => globalThis.SPRITES[name]?.src ?? "";
	const pic = (name, cls = "") => `<img src="${src(name)}" class="${cls}" alt="">`;

	// ---- Content: production order, as words/ lists it ----
	const G = {
		wheat: { n: "Wheat", s: "wheat", store: "silo", level: 1, from: "From a plot", makes: ["chickenFeed", "bread", "cookies"] },
		corn: { n: "Corn", s: "corn", store: "silo", level: 3, from: "From a plot", makes: ["cowFeed"] },
		strawberries: { n: "Strawberries", s: "strawberries", store: "silo", level: 4, from: "From a plot", makes: ["strawberryCake"] },
		chickenFeed: { n: "Chicken feed", s: "chicken-feed", store: "barn", level: 2, from: "From the feed mill", feeds: "chickens", makes: [] },
		cowFeed: { n: "Cow feed", s: "cow-feed", store: "barn", level: 3, from: "From the feed mill", feeds: "cows", makes: [] },
		egg: { n: "Eggs", s: "egg", store: "barn", level: 2, from: "From the chicken pen", makes: ["cookies", "strawberryCake"] },
		milk: { n: "Milk", s: "milk", store: "barn", level: 4, from: "From the cow pen", makes: ["cream", "cheese"] },
		bread: { n: "Bread", s: "bread", store: "barn", level: 3, from: "From the bakery", makes: [] },
		cookies: { n: "Cookies", s: "cookies", store: "barn", level: 4, from: "From the bakery", makes: [], idle: true },
		strawberryCake: { n: "Strawberry cake", s: "strawberry-cake", store: "barn", level: 5, from: "From the bakery", makes: [], idle: true },
		cream: { n: "Cream", s: "cream", store: "barn", level: 4, from: "From the dairy", makes: ["butter", "strawberryCake"] },
		butter: { n: "Butter", s: "butter", store: "barn", level: 5, from: "From the dairy", makes: [] },
		cheese: { n: "Cheese", s: "cheese", store: "barn", level: 5, from: "From the dairy", makes: [] },
	};
	const ids = Object.keys(G);
	const stores = { barn: { n: "Barn", levels: [2, 4] }, silo: { n: "Silo", levels: [3, 5] } };
	const steps = [{ price: 60, cap: 75 }, { price: 150, cap: 100 }];
	// What today's open orders ask for, all orders together.
	const asks = { 1: { wheat: 6 }, 3: { wheat: 4, egg: 2, bread: 1 }, 4: { wheat: 4, bread: 2, egg: 3, milk: 2, cream: 1 }, 5: { corn: 5, bread: 2, cheese: 1, butter: 2, milk: 3 } };

	const fresh = (state) => {
		const farm = (level, xp, coins, barnCap, siloCap, goods) => ({ level, xp, coins, cap: { barn: barnCap, silo: siloCap }, goods });
		const some = { wheat: 12, corn: 8, strawberries: 4, chickenFeed: 6, cowFeed: 4, egg: 9, milk: 5, bread: 4, cookies: 3, cream: 2 };
		const near = { wheat: 22, corn: 14, strawberries: 8, chickenFeed: 14, cowFeed: 10, egg: 16, milk: 12, bread: 8, cookies: 5, cream: 3 };
		return {
			stocked: () => farm(4, [24, 40], 240, 75, 50, some),
			empty: () => farm(1, [0, 10], 50, 50, 50, {}),
			siloempty: () => farm(3, [12, 30], 90, 50, 50, { chickenFeed: 4, egg: 6, bread: 2 }),
			nearly: () => farm(4, [24, 40], 240, 75, 50, near),
			full: () => farm(4, [24, 40], 240, 75, 50, { ...near, wheat: 26, corn: 16, egg: 19, milk: 14, bread: 10 }),
			short: () => farm(4, [24, 40], 38, 75, 50, near),
			locked: () => farm(3, [12, 30], 240, 75, 50, { wheat: 20, corn: 9, chickenFeed: 18, cowFeed: 12, egg: 24, bread: 11 }),
			max: () => farm(5, null, 320, 100, 100, { ...some, wheat: 24, corn: 14, strawberries: 8, egg: 16, milk: 11, butter: 4, cheese: 3, strawberryCake: 2 }),
		}[state]();
	};
	const stateNames = { stocked: "Stocked", empty: "New farm, empty", siloempty: "Silo empty", nearly: "Nearly full", full: "Full", short: "Short of coins", locked: "Barn upgrade locked", max: "Fully upgraded" };

	// ---- The map as staging lays it out (map/lots.ts; the stand-in of #1147's prototype) ----
	const LOTS = [
		...[[3, 1], [4, 1], [6, 1], [2, 2], [4, 3], [5, 3]].map(([col, row], i) => ({ plot: i, col, row, f: 1, level: 1, start: true })),
		{ art: "chicken-pen", col: 5, row: 5, f: 2, level: 2, token: "egg" }, { art: "cow-pen", col: 7, row: -2, f: 2, level: 4 },
		{ art: "feed-mill", col: -1, row: 4, f: 1, level: 2 }, { art: "bakery", col: 3, row: -1, f: 2, level: 3, token: "bread" }, { art: "dairy", col: 9, row: 3, f: 2, level: 4, w: 256 },
		{ art: "barn-building", col: 0, row: 1, f: 2, level: 1, start: true, act: "open", name: "Barn: open Storage" }, { art: "order-stall", col: 1, row: 6, f: 1, level: 1, start: true, act: "orders", name: "Order stall" },
	];
	const boxOf = (l) => ({ x: (l.col - l.row - l.f + 1) * 64, y: (l.col + l.row) * 37, w: 128 * l.f, h: 74 * l.f });
	const sizes = {};
	// Real art is drawn at 1/6 of its natural size, as the map draws it.
	const artWidth = (l) => l.w ?? (l.art && globalThis.SPRITES[l.art]?.real ? (sizes[l.art] ?? 128 * l.f * 6) / 6 : 128 * l.f);

	class Scene {
		constructor(root, address) {
			this.root = root;
			this.v = root.dataset.v;
			this.f = fresh(address.state);
			this.ui = { open: address.view !== "closed", tab: null, ask: null, good: null };
			this.view = address.view;
			this.ripe = this.f.level < 3 ? ["wheat", "wheat", "wheat", null, "wheat", null] : this.f.level < 4 ? ["corn", "wheat", "wheat", null, "corn", null] : ["wheat", "corn", "strawberries", null, "wheat", null];
			this.waiting = { egg: this.f.level >= 2 ? 3 : 0, bread: this.f.level >= 3 ? 1 : 0 };
			this.build();
			if (this.ui.open) this.reset();
			if (address.view === "silo") this.ui.tab = "silo";
			if (address.view === "confirm") this.ui.ask = this.upgrade("barn").why ? (this.upgrade("silo").why ? null : "silo") : "barn";
			if (this.ui.ask) this.ui.tab = this.ui.ask;
			// C1 shows a store's upgrade in the details, so the store is the pick there.
			if (this.v === "c1" && this.ui.ask) this.ui.good = `store:${this.ui.ask}`;
			if (this.v === "c1" && address.view === "store") this.ui.good = `store:${this.fill("barn").tone === "full" || this.fill("silo").tone !== "full" ? "barn" : "silo"}`;
			this.render();
			const opening = () => {
				if (address.view === "good") {
					const t = root.querySelector('[data-act="good"]');
					if (t && this.v[0] !== "c") this.tip(t, this.goodTip(t.dataset.good));
				} else if (this.ui.open && !this.ui.ask && this.v[0] !== "c" && ["short", "locked", "empty"].includes(address.state)) {
					const b = root.querySelector('.panel-root [aria-disabled="true"]');
					if (b) this.tip(b, b.dataset.why);
				}
			};
			if (document.fonts?.ready) document.fonts.ready.then(() => requestAnimationFrame(opening));
		}
		reset() {
			this.ui.ask = null;
			this.ui.tab = this.used("barn") > 0 || this.used("silo") === 0 ? "barn" : "silo";
			this.ui.good = ids.find((g) => this.f.goods[g] > 0) ?? "wheat";
		}

		// ---- Reads ----
		used(s) { return ids.filter((g) => G[g].store === s).reduce((n, g) => n + (this.f.goods[g] ?? 0), 0); }
		held(s) { return ids.filter((g) => G[g].store === s && this.f.goods[g] > 0); }
		known(s) { return ids.filter((g) => (!s || G[g].store === s) && (G[g].level <= this.f.level || this.f.goods[g] > 0)); }
		fill(s) {
			const used = this.used(s), cap = this.f.cap[s], left = cap - used;
			const tone = left <= 0 ? "full" : used / cap >= 0.8 ? "near" : "";
			return { used, cap, left, tone, words: tone === "full" ? "Full" : `Room for ${left}` };
		}
		upgrade(s) {
			const i = steps.findIndex((x) => x.cap > this.f.cap[s]);
			if (i < 0) return { max: true, why: "It holds as much as it can." };
			const { price: p, cap } = steps[i], level = stores[s].levels[i], short = p - this.f.coins;
			return { price: p, cap, why: this.f.level < level ? `Reach Level ${level} to unlock` : short > 0 ? `Needs ${short} more coin${short === 1 ? "" : "s"}.` : null };
		}
		goodTip(id) {
			const g = G[id], made = g.makes.filter((m) => G[m].level <= this.f.level).map((m) => G[m].n.toLowerCase());
			const list = made.length > 1 ? `${made.slice(0, -1).join(", ")} and ${made.at(-1)}` : made[0];
			const use = g.feeds ? `Feeds the ${g.feeds}` : list ? `For ${list}` : g.idle ? null : "For orders";
			return `<b>${g.n}</b>${g.from}${use ? `<br>${use}` : ""}`;
		}

		// ---- The scene ----
		build() {
			const L = this.f.level;
			const lots = LOTS.filter((l) => l.level <= L).sort((a, b) => a.col + a.row + 2 * a.f - b.col - b.row - 2 * b.f);
			const xp = this.f.xp ? `${this.f.xp[0]} / ${this.f.xp[1]} XP` : "118 XP";
			const lot = (l) => {
				const b = boxOf(l);
				if (l.plot !== undefined) return `<img data-plot="${l.plot}" alt="" style="left:${b.x + b.w / 2}px;top:${b.y + b.h}px;width:${artWidth(l)}px"><button class="plot" data-act="plot" data-i="${l.plot}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"></button>`;
				return `<img src="${src(l.art)}" alt="" style="left:${b.x + b.w / 2}px;top:${b.y + b.h}px;width:${artWidth(l)}px">${l.act ? `<button data-act="${l.act}" aria-label="${l.name}" style="left:${b.x}px;top:${b.y - 50}px;width:${b.w}px;height:${b.h + 50}px"></button>` : ""}${l.token ? `<span class="token-at" style="left:${b.x + b.w / 2}px;top:${b.y - 24 * l.f}px"><button class="goods-token" data-act="token" data-good="${l.token}"></button></span>` : ""}`;
			};
			this.root.innerHTML = `
				<div class="grass" style="background-image:url(${src("grass-tile")})"></div>
				<div class="world">${lots.map(lot).join("")}</div>
				<section class="hud" aria-label="Farm status"><div class="top"><div class="me" role="img" aria-label="Juniper, Level ${L}, ${xp}"><span class="who"><span class="face">J</span><span class="lvl">${L}</span></span><span class="plate"><span class="line"><b>Juniper</b><span>${xp}</span></span><span class="track"><span class="fill" style="width:${this.f.xp ? (100 * this.f.xp[0]) / this.f.xp[1] : 100}%"></span></span></span></div>
					<p class="tally"><span class="hud-piece">${coinLg}</span><span class="hud-pill" data-coins>${this.f.coins}</span></p></div>
					<div class="tiles"><button class="icon-btn info-btn" data-act="info" aria-label="About this game">${ic("info")}</button><button class="tile-btn" data-act="orders" aria-label="Orders"><span class="tile">${pic("veggie-crate")}</span></button>
						<span class="storage-slot"><button class="tile-btn" data-act="tile" data-tile aria-label="Storage" aria-haspopup="dialog"><span class="tile">${pic("barn")}</span></button><span class="landed"></span></span></div></section>
				<div class="tray"><button class="icon-btn" aria-label="Zoom in">${ic("plus")}</button><button class="icon-btn" aria-label="Zoom out">${ic("minus")}</button><button class="icon-btn" aria-label="Recentre">${ic("locate")}</button></div>
				<div class="panel-root"></div><div class="fx"></div><div class="sr" role="status"></div>`;
			this.farm();
			this.aim();
		}
		// The game's first view (map/lots.ts, findStartingFrame): the zoom fits the starting lots, the
		// centre is every lot's, inside the box the HUD leaves (#1132). The panel never moves it.
		aim() {
			const phone = this.root.offsetWidth < 700;
			const bounds = (list) => {
				const boxes = list.map(boxOf);
				const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
				return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
			};
			const start = bounds(LOTS.filter((l) => l.start)), all = bounds(LOTS);
			const area = phone ? { t: 76, r: 76, b: 0 } : { t: 84, r: 0, b: 88 };
			const w = this.root.offsetWidth - area.r, h = this.root.offsetHeight - area.t - area.b;
			const k = Math.min(1, w / start.w, h / (start.h + 128));
			const world = this.root.querySelector(".world");
			world.style.transform = `translate(${w / 2 - (all.x + all.w / 2) * k}px, ${area.t + h / 2 - (all.y + all.h / 2) * k}px) scale(${k})`;
			world.style.setProperty("--k", k);
		}
		farm() {
			for (const img of this.root.querySelectorAll("[data-plot]")) {
				const crop = this.ripe[img.dataset.plot];
				img.src = src(crop ? `${G[crop].s}-3` : "plot-empty");
				const b = this.root.querySelector(`.plot[data-i="${img.dataset.plot}"]`);
				b.setAttribute("aria-label", crop ? `Harvest ${G[crop].n.toLowerCase()}` : "Empty plot");
				b.classList.toggle("ripe", Boolean(crop));
			}
			for (const t of this.root.querySelectorAll(".goods-token")) {
				const n = this.waiting[t.dataset.good];
				t.hidden = n === 0;
				t.style.display = n === 0 ? "none" : "";
				t.innerHTML = `${pic(G[t.dataset.good].s, "good xs")}${n > 1 ? `×${n}` : ""}`;
				t.setAttribute("aria-label", `Collect ${n} ${G[t.dataset.good].n.toLowerCase()}`);
			}
		}
		say(words) { this.root.querySelector('[role="status"]').textContent = words; }

		// ---- Pieces the variants share ----
		meter(s, extra = "") {
			const m = this.fill(s);
			return `<div class="meter" data-tone="${m.tone}" role="meter" aria-label="${stores[s].n}" aria-valuemin="0" aria-valuemax="${m.cap}" aria-valuenow="${m.used}" aria-valuetext="${m.used} of ${m.cap}. ${m.words}"><span class="meter-label">${stores[s].n}</span><span class="meter-value n">${m.used} / ${m.cap}</span><span class="track"><span class="fill" data-fill="${s}" style="display:block;width:${Math.min(100, (100 * m.used) / m.cap)}%"></span></span>${extra}</div>`;
		}
		room(s) {
			const m = this.fill(s);
			return `<p class="room ${m.tone}">${m.tone ? ic("alert") : ""}${m.words}</p>`;
		}
		ask(s) {
			const u = this.upgrade(s);
			return `<div class="ask" role="group" aria-label="Upgrade the ${s}?"><p class="q">Upgrade the ${s} to hold ${u.cap} for ${price(u.price)}?</p>
				<div class="yn"><button class="btn" data-act="cancel">Cancel</button><button class="btn primary" data-act="confirm" data-store="${s}">${ic("up")}Upgrade</button></div>
				<p class="ba"><span class="step" aria-label="Holds ${this.f.cap[s]} now, ${u.cap} after">${pic(s, "si")}<span><span class="cap-word">Increase capacity</span> <span class="nw">${this.f.cap[s]} → ${u.cap}</span></span></span><span class="step" aria-label="${this.f.coins} coins now, ${this.f.coins - u.price} after">${coinSvg.replace('class="coin"', 'class="coin si"')}${this.f.coins} → ${this.f.coins - u.price}</span></p></div>`;
		}
		// The small Upgrade of A and C: secondary, since two stand side by side; red when its store is full and it can be bought.
		smallUp(s) {
			const u = this.upgrade(s);
			if (u.max) return `<span class="btn a-up done">${ic("check")}${this.v === "a" ? "Fully<br>upgraded" : "Fully upgraded"}</span>`;
			const next = ["barn", "silo"].find((t) => !this.upgrade(t).why && this.fill(t).tone === "full");
			const tone = s === next ? "primary" : "";
			return `<button class="btn a-up ${tone}" data-act="${u.why ? "why" : "ask"}" data-store="${s}" ${u.why ? `aria-disabled="true" data-why="${u.why}"` : ""} aria-label="Upgrade the ${s} to hold ${u.cap} for ${u.price} coins${u.why ? `: ${u.why}` : ""}"><span>Upgrade</span>${price(u.price)}</button>`;
		}
		tile(g, body, cls = "", attrs = "") {
			return `<button class="gtile ${cls}" data-act="good" data-good="${g}" aria-label="${G[g].n}: ${this.f.goods[g] ?? 0}" ${attrs}>${body}</button>`;
		}
		ghosts(s) { return this.known(s).length === 0 ? "" : `<span class="ghosts" aria-hidden="true">${this.known(s).slice(0, 3).map((g) => pic(G[g].s)).join("")}</span>`; }
		// The header: in the dock, the Dialog's with the barn as its picture, as the facility panel has its building.
		head(withPic = true) {
			const title = withPic ? `<div class="lead"><span class="pic">${pic("barn")}</span><div><h3>Storage</h3></div></div>` : "<h3>Storage</h3>";
			return `<div class="modal-head${withPic ? " has-pic" : ""}">${title}<button class="icon-btn" data-act="close" aria-label="Close Storage">${ic("x")}</button></div>`;
		}
		dock(cls, inner) { return `<div class="dock-veil" data-act="scrim"><section class="dock-card dock ${cls}" role="dialog" aria-modal="true" aria-label="Storage">${inner}</section></div>`; }

		// ---- A: both stores, one panel ----
		a() {
			const empty = { barn: "Empty. Everything but crops lands here.", silo: "Empty. Harvested crops land here." };
			const store = (s) => `<section class="a-store" aria-label="${stores[s].n}">
				${this.ui.ask === s ? this.ask(s) : `<div class="a-head">${pic(s)}${this.meter(s, this.room(s))}${this.smallUp(s)}</div>`}
				${this.held(s).length ? `<ul class="gridlist a-grid">${this.held(s).map((g) => `<li>${this.tile(g, `${pic(G[g].s, "good sm")}<span class="x">${this.f.goods[g]}</span>`)}</li>`).join("")}</ul>` : `<div class="a-empty">${this.ghosts(s)}<p>${empty[s]}</p></div>`}</section>`;
			return this.dock("a-dock", `${this.head()}<div class="dock-body a-body">${store("barn")}${store("silo")}</div>`);
		}

		// ---- B: store cards as tabs ----
		b() {
			const s = this.ui.tab, u = this.upgrade(s), m = this.fill(s);
			const tab = (t) => `<button class="b-tab ${t === s ? "" : "on-inset"}" role="tab" aria-selected="${t === s}" tabindex="${t === s ? 0 : -1}" data-act="tab" data-store="${t}">${pic(t)}${this.meter(t)}</button>`;
			const lines = { barn: "What your buildings and animals make lands here.", silo: "Harvested crops land here." };
			const foot = u.max
				? `<span class="btn wide" style="cursor:default">${ic("check")}Fully upgraded</span><p class="what">The ${s} holds as much as it can.</p>`
				: this.ui.ask === s
					? this.ask(s)
					: `<button class="btn primary wide" data-act="${u.why ? "why" : "ask"}" data-store="${s}" ${u.why ? `aria-disabled="true" data-why="${u.why}"` : ""} aria-label="Upgrade the ${s} for ${u.price} coins${u.why ? `: ${u.why}` : ""}">${ic("up")}Upgrade the ${s}<span class="sep"></span>${price(u.price)}</button><p class="what">Holds ${u.cap} instead of ${m.cap}</p>`;
			return this.dock("b-dock", `${this.head()}
				<div class="b-tabs" role="tablist" aria-label="Stores">${tab("barn")}${tab("silo")}</div>
				<div class="dock-body b-panel" role="tabpanel" aria-label="${stores[s].n}">${this.held(s).length ? `${this.room(s)}<ul class="gridlist b-grid">${this.held(s).map((g) => `<li>${this.tile(g, `${pic(G[g].s, "good")}<b>${G[g].n}</b><span class="x">×${this.f.goods[g]}</span>`)}</li>`).join("")}</ul>` : `<div class="b-empty">${this.ghosts(s)}<strong>The ${s} is empty</strong><p>${lines[s]}</p></div>`}</div>
				<div class="b-foot">${foot}</div>`);
		}

		// ---- C, round 3: one grid with good details; three ways to offer a store's upgrade ----
		// C1: a store is picked like a good, and its upgrade is a wide button in the details.
		// C2: a round raised ↑ on each store's meter; the question takes the stores' row.
		// C3: no button: the store card itself asks, and a strip under the stores speaks up as one fills.
		c1() { return this.c("c1"); }
		c2() { return this.c("c2"); }
		c3() { return this.c("c3"); }
		upLabel(s) { const u = this.upgrade(s); return `Upgrade the ${s} to hold ${u.cap} for ${u.price} coins${u.why ? `: ${u.why}` : ""}`; }
		// The one moment an upgrade asks for attention: the store is full and it can be bought now.
		urgent(s) { return !this.upgrade(s).why && this.fill(s).tone === "full"; }
		c(mode) {
			const sel = this.ui.good;
			// Round 4: the card is the store's picture, name and meter; "n / cap" and the meter's colour say how full.
			const top = (s) => `<div class="top">${pic(s)}${this.meter(s)}</div>`;
			// The small ↑ on C1's and C3's cards: says an upgrade is there, never a button of its own.
			const glyph = (s) => (this.upgrade(s).max ? `<span class="c-glyph done" aria-hidden="true">${ic("check")}</span>` : `<span class="c-glyph ${this.urgent(s) ? "hot" : ""}" aria-hidden="true">${ic("up")}</span>`);
			const store = (s) => {
				const u = this.upgrade(s);
				if (mode === "c1") return `<button class="c-store c-pick" data-act="good" data-good="store:${s}" aria-pressed="${sel === `store:${s}`}" aria-label="${stores[s].n}: ${this.fill(s).used} of ${this.fill(s).cap}">${top(s)}${glyph(s)}</button>`;
				if (mode === "c3") return u.max
					? `<div class="c-store c-pick still">${top(s)}${glyph(s)}</div>`
					: `<button class="c-store c-pick" data-act="${u.why ? "why" : "ask"}" data-store="${s}" ${u.why ? `aria-disabled="true" data-why="${u.why}"` : ""} aria-label="${this.upLabel(s)}">${top(s)}${glyph(s)}</button>`;
				const plus = u.max
					? `<span class="c-plus done" aria-label="The ${s} is fully upgraded">${ic("check")}</span>`
					: `<button class="btn ${this.urgent(s) ? "primary" : "raised"} c-plus" data-act="${u.why ? "why" : "ask"}" data-store="${s}" ${u.why ? `aria-disabled="true" data-why="${u.why}"` : ""} aria-label="${this.upLabel(s)}">${ic("up")}</button>`;
				return `<div class="c-store c-row">${top(s)}${plus}</div>`;
			};
			// C3's strip: only while a store is nearly full or full; it names the fix, or why it can't be had yet.
			const nudge = () => {
				if (mode !== "c3" || this.ui.ask) return "";
				const s = ["barn", "silo"].find((t) => this.fill(t).tone && !this.upgrade(t).max);
				if (!s) return "";
				const m = this.fill(s), u = this.upgrade(s);
				const said = m.tone === "full" ? `The ${s} is full.` : `The ${s} is nearly full.`;
				return `<div class="c-nudge ${m.tone}">${ic("alert")}<p><b>${said}</b> ${u.why ? u.why.replace(/ to unlock$|\.$/, "") + " to make it bigger." : `Make it hold ${u.cap}.`}</p>${u.why ? "" : `<button class="btn ${m.tone === "full" ? "primary" : ""} sm" data-act="ask" data-store="${s}" aria-label="${this.upLabel(s)}">${ic("up")}${price(u.price)}</button>`}</div>`;
			};
			const stocked = mode === "c1" && sel.startsWith("store:") ? null : sel;
			const detail = stocked ? this.goodDetail(stocked) : this.storeDetail(sel.slice(6));
			const row = mode !== "c1" && this.ui.ask ? this.ask(this.ui.ask) : store("barn") + store("silo");
			return `<div class="sheet-veil c-scrim" data-act="scrim"><div class="sheet-frame"><span class="sheet-pic" aria-hidden="true">${pic("barn-building")}</span><section class="sheet c-sheet ${mode}" role="dialog" aria-modal="true" aria-label="Storage">${this.head(false)}
				<div class="c-stores">${row}</div>${nudge()}
				<div class="c-main"><ul class="gridlist c-grid">${this.known().map((x) => `<li>${this.tile(x, `${pic(G[x].store, "st")}${pic(G[x].s, "good sm")}<span class="x">${this.f.goods[x] ?? 0}</span>`, this.f.goods[x] ? "" : "none", `aria-pressed="${x === sel}"`)}</li>`).join("")}</ul></div>
				${detail}</section></div></div>`;
		}
		goodDetail(g) {
			const d = G[g], have = this.f.goods[g] ?? 0, ask = asks[this.f.level]?.[g] ?? 0;
			const makes = d.makes.filter((m) => G[m].level <= this.f.level);
			const uses = d.feeds ? `<dt>Feeds</dt><dd>The ${d.feeds}</dd>` : makes.length ? `<dt>Makes</dt><dd>${makes.map((m) => `<span>${pic(G[m].s)}${G[m].n}</span>`).join("")}</dd>` : "";
			const orders = ask ? `<dt>Orders</dt><dd><span class="${have >= ask ? "ok" : "low"}">${have >= ask ? `Ask for ${ask}, you have enough` : `Ask for ${ask}, you need ${ask - have} more`}</span></dd>` : `<dt>Orders</dt><dd>${d.idle ? "None ask for it yet" : "None ask for it now"}</dd>`;
			return `<aside class="c-detail" aria-label="${d.n}">${pic(d.s, "good")}<h4>${d.n} <span class="n">×${have}</span></h4><p class="where">${d.from}, kept in the ${d.store}</p><dl>${uses}${orders}</dl></aside>`;
		}
		// C1: the picked store, with what lands in it, its room and its upgrade, asked in place.
		storeDetail(s) {
			const m = this.fill(s), u = this.upgrade(s);
			const lands = { barn: "What your buildings and animals make", silo: "The crops you harvest" }[s];
			const act = u.max
				? `<p class="c-done">${ic("check")}Fully upgraded: it holds as much as it can.</p>`
				: this.ui.ask === s
					? this.ask(s)
					: `<button class="btn ${u.why ? "" : "primary"} wide" data-act="${u.why ? "why" : "ask"}" data-store="${s}" ${u.why ? `aria-disabled="true" data-why="${u.why}"` : ""} aria-label="${this.upLabel(s)}">${ic("up")}Upgrade<span class="sep"></span>${price(u.price)}</button>${u.why ? `<p class="reason">${u.why}</p>` : `<p class="what"><span class="step" aria-label="Holds ${m.cap} now, ${u.cap} after">${pic(s, "si")}<span><span class="cap-word">Increase capacity</span> <span class="nw">${m.cap} → ${u.cap}</span></span></span></p>`}`;
			return `<aside class="c-detail store" aria-label="${stores[s].n}">${pic(s, "good")}<h4>${stores[s].n} <span class="n">${m.used} / ${m.cap}</span></h4><p class="where">${lands} lands here.</p><div class="c-act">${act}</div></aside>`;
		}

		// ---- Drawing and motion ----
		render({ enter = false, got = null } = {}) {
			const host = this.root.querySelector(".panel-root");
			const top = host.querySelector(".dock-body, .c-main")?.scrollTop ?? 0;
			const was = Object.fromEntries([...host.querySelectorAll("[data-fill]")].map((e) => [e.dataset.fill, e.style.width]));
			this.tip(null);
			host.innerHTML = this.ui.open ? this[this.v]() : "";
			const scroller = host.querySelector(".dock-body, .c-main");
			if (scroller) scroller.scrollTop = top;
			if (enter) for (const el of host.querySelectorAll(".dock, .sheet-frame, .dock-veil, .sheet-veil")) el.classList.add("enter");
			if (got) host.querySelector(`[data-good="${got}"]`)?.classList.add("got");
			// A fill that changed grows or shrinks from its old width (the panel is drawn again, so a CSS
			// transition would have no start): 400 ms, ease-out, as the meter's own transition.
			for (const e of host.querySelectorAll("[data-fill]")) {
				const to = e.style.width;
				if (!was[e.dataset.fill] || was[e.dataset.fill] === to) continue;
				e.animate([{ width: was[e.dataset.fill] }, { width: to }], { duration: 400, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
			}
			this.root.querySelector("[data-tile]").setAttribute("aria-expanded", String(this.ui.open));
		}
		box(el) {
			const r = el.getBoundingClientRect(), o = this.root.getBoundingClientRect(), z = o.width / this.root.offsetWidth;
			return { x: (r.left - o.left) / z, y: (r.top - o.top) / z, w: r.width / z, h: r.height / z };
		}
		tip(el, html) {
			clearTimeout(this.tipTimer);
			this.root.querySelector(".tip")?.remove();
			if (!el) return;
			const t = document.createElement("div");
			t.className = "tooltip tip";
			t.setAttribute("role", "tooltip");
			t.innerHTML = html;
			this.root.append(t);
			const b = this.box(el), W = this.root.offsetWidth, H = this.root.offsetHeight;
			// Below first, so it never covers a meter or the ×; above for the buttons at a panel's foot.
			const isFoot = el.closest(".b-foot") || b.y + b.h + 8 + t.offsetHeight > H - 8;
			const y = isFoot ? b.y - t.offsetHeight - 8 : b.y + b.h + 8;
			t.style.left = `${Math.max(8, Math.min(W - t.offsetWidth - 8, b.x + b.w / 2 - t.offsetWidth / 2))}px`;
			t.style.top = `${y}px`;
		}
		fly(el, good, n) {
			const a = this.box(el), b = this.box(this.root.querySelector("[data-tile]")), fx = this.root.querySelector(".fx");
			const from = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, to = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
			const peak = Math.min(0, to.y - from.y) - 110;
			const ms = Math.min(1400, Math.max(650, (650 * Math.hypot(to.x - from.x, to.y - from.y)) / 320));
			for (let i = 0; i < n; i++) {
				const e = document.createElement("img");
				e.src = src(G[good].s);
				e.className = "good sm";
				fx.append(e);
				const at = (p) => ({ transform: `translate(${from.x - 20 + (to.x - from.x) * p}px, ${from.y - 20 + 2 * p * (1 - p) * peak + p * p * (to.y - from.y)}px) scale(${1 - 0.45 * p})`, opacity: p > 0.9 ? 0.5 : 1 });
				const anim = e.animate(Array.from({ length: 16 }, (_, k) => at(k / 15)), { duration: ms, delay: i * 110, easing: "cubic-bezier(.45,0,.55,1)", fill: "both" });
				anim.onfinish = () => { e.remove(); if (i === n - 1) this.land(good, n); };
			}
		}
		land(good, n) {
			const tile = this.root.querySelector("[data-tile]");
			tile.classList.remove("bump");
			void tile.offsetWidth;
			tile.classList.add("bump");
			this.root.querySelector(".landed").innerHTML = `<span class="rising" aria-hidden="true">${pic(G[good].s, "good xs")}+${n}</span>`;
			this.say(`Collected ${n} ${G[good].n.toLowerCase()}.`);
		}
		// Goods count as stored on the tap, as the sim does; the flight is only the picture.
		collect(el, good, n) {
			const s = G[good].store;
			if (this.fill(s).left < n) {
				el.classList.remove("shake");
				void el.offsetWidth;
				el.classList.add("shake");
				const b = this.box(el), w = document.createElement("span");
				w.className = "rising danger";
				w.innerHTML = `${ic("alert")}${stores[s].n} full!`;
				w.style.left = `${Math.max(8, Math.min(this.root.offsetWidth - 110, b.x + b.w / 2 - 50))}px`;
				w.style.top = `${b.y - 6}px`;
				this.root.querySelector(".fx").append(w);
				setTimeout(() => w.remove(), 2500);
				this.say(`${stores[s].n} full!`);
				return false;
			}
			this.fly(el, good, n);
			this.f.goods[good] = (this.f.goods[good] ?? 0) + n;
			if (this.ui.open) this.render({ got: good });
			return true;
		}
		close() {
			if (!this.ui.open) return;
			this.ui.open = false;
			this.render();
			this.root.querySelector("[data-tile]").focus({ preventScroll: true });
		}
		open() {
			this.reset();
			this.ui.open = true;
			this.render({ enter: true });
			this.root.querySelector('[data-act="close"]').focus({ preventScroll: true });
		}
		focus(sel) { this.root.querySelector(`.panel-root ${sel}`)?.focus({ preventScroll: true }); }

		press(el, e) {
			const act = el?.dataset.act, s = el?.dataset.store;
			if (act === "tile") return this.ui.open ? this.close() : this.open();
			if (act === "open") return this.ui.open ? undefined : this.open();
			if (act === "close") return this.close();
			if (act === "scrim") return e.target === el ? this.close() : undefined;
			if (act === "tab") { this.ui.tab = s; this.ui.ask = null; this.render(); return this.focus(`[data-act="tab"][data-store="${s}"]`); }
			if (act === "ask") { this.ui.ask = s; this.render(); return this.focus('[data-act="confirm"]'); }
			if (act === "cancel") { const was = this.ui.ask; this.ui.ask = null; this.render(); return this.focus(`[data-act="ask"][data-store="${was}"]`); }
			if (act === "confirm") {
				const u = this.upgrade(s);
				this.f.coins -= u.price;
				this.f.cap[s] = u.cap;
				this.ui.ask = null;
				this.root.querySelector("[data-coins]").textContent = this.f.coins;
				this.render();
				this.say(`The ${s} now holds ${u.cap}.`);
				return this.focus('[data-act="close"]');
			}
			if (act === "why") { this.tip(el, el.dataset.why); this.tipTimer = setTimeout(() => this.tip(null), 2500); return undefined; }
			if (act === "good") {
				if (this.v[0] === "c") { this.ui.good = el.dataset.good; this.ui.ask = null; this.render(); return this.focus(`[data-good="${el.dataset.good}"]`); }
				this.tip(el, this.goodTip(el.dataset.good));
				this.tipTimer = setTimeout(() => this.tip(null), 4000);
				return undefined;
			}
			if (act === "plot") {
				const crop = this.ripe[el.dataset.i];
				if (crop && this.collect(el, crop, 2)) { this.ripe[el.dataset.i] = null; this.farm(); }
				return undefined;
			}
			if (act === "token") {
				const g = el.dataset.good;
				if (this.collect(el, g, this.waiting[g])) { this.waiting[g] = 0; this.farm(); }
				return undefined;
			}
			if (act === "info") { this.tip(el, "Your farm is saved in this browser only, so clearing its data or using another browser starts a new farm."); this.tipTimer = setTimeout(() => this.tip(null), 4000); return undefined; }
			if (act === "orders") { this.tip(el, "The order board isn't in this prototype"); this.tipTimer = setTimeout(() => this.tip(null), 2000); return undefined; }
			return undefined;
		}
	}

	// ---- Wiring ----
	const stage = document.querySelector("#stage");
	let scenes = [];
	const mount = () => {
		const address = read();
		scenes = [...stage.querySelectorAll(".scene")].map((root) => new Scene(root, address));
		for (const b of document.querySelectorAll("#states .chip")) b.setAttribute("aria-pressed", String(b.dataset.s === address.state));
	};
	const bar = document.querySelector("#states");
	bar.insertAdjacentHTML("beforeend", globalThis.ADDRESS.states.map((s) => `<button class="chip" data-s="${s}">${stateNames[s]}</button>`).join(""));
	bar.addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) go({ state: b.dataset.s }); });
	const sceneOf = (e) => scenes.find((s) => s.root.contains(e.target));
	stage.addEventListener("click", (e) => {
		const el = e.target.closest("[data-act]");
		const scene = sceneOf(e);
		if (!scene) return;
		if (!el || !["why", "good", "orders", "info"].includes(el.dataset.act)) scene.tip(null);
		scene.press(el, e);
	});
	// Hover (mouse only) shows the same words a tap does, after the Tooltip atom's 400 ms.
	let hover;
	stage.addEventListener("pointerover", (e) => {
		clearTimeout(hover);
		if (e.pointerType !== "mouse") return;
		const scene = sceneOf(e), el = e.target.closest('[data-act="why"], [data-act="good"]');
		if (!scene || !el || (el.dataset.act === "good" && scene.v[0] === "c")) return;
		hover = setTimeout(() => el.isConnected && scene.tip(el, el.dataset.why ?? scene.goodTip(el.dataset.good)), 400);
	});
	stage.addEventListener("pointerout", (e) => {
		const el = e.target.closest('[data-act="why"], [data-act="good"]');
		if (e.pointerType === "mouse" && el && !el.contains(e.relatedTarget)) { clearTimeout(hover); sceneOf(e)?.tip(null); }
	});
	stage.addEventListener("scroll", (e) => { if (e.target.matches?.(".dock-body")) sceneOf(e)?.tip(null); }, true);
	addEventListener("keydown", (e) => {
		const scene = scenes.find((s) => s.root.contains(document.activeElement));
		if (e.key === "Escape") {
			for (const s of scene ? [scene] : scenes) {
				if (s.ui.ask) { s.ui.ask = null; s.render(); s.focus('[data-act="close"]'); }
				else s.close();
			}
		}
		if (scene && e.target.matches?.('[role="tab"]') && /^Arrow(Left|Right)$/.test(e.key)) {
			const other = scene.ui.tab === "barn" ? "silo" : "barn";
			scene.press(scene.root.querySelector(`[data-act="tab"][data-store="${other}"]`), e);
		}
	});
	addEventListener("hashchange", mount);
	addEventListener("resize", () => { for (const s of scenes) s.aim(); });
	// The real art's natural widths first, so each lot is drawn at the map's size.
	const real = [...new Set(LOTS.map((l) => l.art).filter((a) => a && globalThis.SPRITES[a]?.real))];
	Promise.all(real.map(async (a) => { const p = new Image(); p.src = src(a); await p.decode().catch(() => {}); sizes[a] = p.naturalWidth; })).then(mount);
}
