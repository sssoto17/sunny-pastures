/* global document, MutationObserver, setInterval, setTimeout, clearTimeout */
// PROTOTYPE, throwaway (#1055), round 17: the add-on question on one line, smaller (CSS only).
// round 16, phones only: the looped recipe's pill in the panel reads
// as a button: raised with an edge, and a "Change" chip with a chevron at its end. Earlier rounds:
// round 15, phones only: the building's popover is just its head
// (what's being made, the name, "Making X · time"), no queue or loop card, and it sits below the
// building so the ready goods above it stay clear. Earlier rounds:
// round 14, phones only: the panel shows the queue with "+" in its
// free slots (or, with the Loop on, the looped recipe's card); a tap on either slides a recipe sheet
// up over the panel to just under them. The sheet closes with its × or a swipe down. On desktop the
// recipes stay in the panel as before. Earlier rounds:
// round 13: while the Loop's recipe waits behind another recipe's
// job, its counts leave out what its queued jobs hold (they haven't started); once its own job runs,
// the counts are the barn's as they stand. On phones the panel shows no queue while the Loop is on.
// Earlier rounds:
// round 12: the loop card shows the recipe the Loop is set to, with
// its counts, even while the old recipe's job finishes (the head line still says what's being
// made); the add-on's name stays on one line in the confirmation. Earlier rounds:
// round 11: an add-on to buy shows a "+" on its icon (no price button)
// that grows on hover; a click asks right under that icon: "Buy Loop? 80" with a red × and a
// green ✓. Earlier rounds:
// round 10: the loop card counts the inputs of the recipe being made
// now (after a switch, the old one until its job ends); recipe cards 3 across with their labels on
// one line and the time in the top right corner; no "Add-ons" heading; a short input is red, not
// underlined. Earlier rounds:
// round 9: the queue back in the panel on phones only; a shorter
// hover; a refused start rises beside the building as "Barn full!" does, not as a line in the
// panel; the Loop is a switch: while it's on, a tap on a recipe loops that one from the next job
// on, and the queue's place shows the looped recipe with its inputs (have / need), greyed when it
// can't run. No "Looping" words, no Stop. Earlier rounds:
// round 8: round 7's a picked; the hover's queue starts under the
// building's name, not under the disc; the panel has no queue (nor the Loop's strip), so the
// recipes come first. One variant. Earlier rounds:
// round 7: hover b picked; a snappier grow (260 ms); the card wider
// and balanced (variants: a: more padding both sides; b: also the time on the right); recipe cards
// all one size; add-ons centred; no "Making…" line in the panel. Earlier rounds:
// round 6: the hover's grow and shrink always run (round 5 skipped
// them under reduced motion, so it jumped); a fourth hover, d: no queue, just the building's name
// with the good it's making in the ringed disc. Earlier rounds:
// round 5: add-ons filled when on (round 4's a); the panel never
// scrolls sideways (4 recipes, 3 add-ons across); light tooltips in their own layer, so they spill
// over the panel's edge; every lock says "Reach Level N to unlock"; the hover grows and shrinks
// smoothly. Variants differ in the hover only: a: just the queue while working, the first slot
// ringed where the badge was; b: round 4's card with the queue lined up under the disc; c: round 4's
// card with the building's picture in the ringed disc. Earlier rounds:
// round 4: the working badge grows into the hover, whose "+" opens
// the panel; a recipe queued from the panel arcs into the building with "+1 queued"; add-ons are
// icons side by side (locked, to buy, on/off), their names in tooltips; buying asks in place.
// Variants differ in how an add-on looks on and off: a: filled; b: a ring. Earlier rounds:
// round 3: round 2's panel with the "+" hover (its b), add-ons one
// Level ahead with their description in a tooltip, Auto Collect (was Collector), and a confirmation
// before every purchase. Variants differ in the confirmation only: a: a dialog; b: in place.
// Round 2's notes follow.
// Hover the building (desktop) for the queue and a quick queue; tap it for the panel: recipes,
// add-ons and a wide Upgrade button, no tabs. The Loop is a toggle per recipe and replaces the
// queue while it runs. The Collector's goods don't fly: "+n" rises at the building or the barn.
// The building shows it's working. Variants differ in the hover's quick queue only:
// a: recipe chips under the queue; b: a "+" in each free slot opens the chips.
// Numbers are the current content's (packages/sim/src/content, v3).
{
	const S = globalThis.SPRITES ?? {};
	const src = (n) => S[n]?.src ?? "";
	const coinSvg = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="17" r="14" fill="var(--color-warning)"/><circle cx="16" cy="15.5" r="14" fill="var(--color-scene-gold)"/><circle cx="16" cy="15.5" r="10" fill="none" stroke="var(--color-warning)" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="1.5 2.2"/><path d="M16 21.5V11m0 3.5c-1.8-.2-3.2-1.4-3.6-3.2 1.8.1 3.3 1.3 3.6 3.2Zm0 3c1.8-.2 3.2-1.4 3.6-3.2-1.8.1-3.3 1.3-3.6 3.2Z" fill="var(--color-warning)" fill-opacity=".7" stroke="var(--color-warning)" stroke-opacity=".7" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 11.5a10 10 0 0 1 6-5.2" fill="none" stroke="var(--color-card)" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/></svg>`;
	const icon = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
	const ic = {
		x: icon('<path d="M18 6 6 18M6 6l12 12"/>'),
		lock: icon('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
		clock: icon('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
		up: icon('<path d="m6 15 6-6 6 6"/>', 2.5),
		repeat: icon('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>'),
		check: icon('<path d="M20 6 9 17l-5-5"/>', 2.5),
		plus: icon('<path d="M12 5v14M5 12h14"/>', 2.5),
		box: icon('<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/>'),
	};
	const coin = (n) => `<span class="price">${coinSvg}${n.toLocaleString("en")}</span>`;

	// ---------- content (v3) ----------
	const GOODS = {
		wheat: { one: "wheat", many: "wheat", from: "a plot" },
		corn: { one: "corn", many: "corn", from: "a plot" },
		strawberries: { one: "strawberries", many: "strawberries", from: "a plot" },
		egg: { one: "egg", many: "eggs", from: "the chicken pen" },
		cream: { one: "cream", many: "cream", from: "the dairy" },
		"chicken-feed": { one: "chicken feed", many: "chicken feed" },
		"cow-feed": { one: "cow feed", many: "cow feed" },
		bread: { one: "bread", many: "bread" },
		cookies: { one: "cookies", many: "cookies" },
		"strawberry-cake": { one: "strawberry cake", many: "strawberry cakes" },
	};
	const goodName = (g, n) => (n === 1 ? GOODS[g].one : GOODS[g].many);
	const FAC = {
		feedMill: {
			name: "Feed mill", sprite: "feed-mill", verb: "Make", slots: 2, level: 2,
			tiers: [{ price: 60, slots: 3, pm: 800, level: 3 }, { price: 120, slots: 3, pm: 600, level: 5 }],
			recipes: [
				{ id: "chickenFeed", out: "chicken-feed", amount: 2, tier: 1, inputs: [["wheat", 2]], s: 60 },
				{ id: "cowFeed", out: "cow-feed", amount: 2, tier: 2, inputs: [["corn", 2]], s: 120 },
			],
		},
		bakery: {
			name: "Bakery", sprite: "bakery", verb: "Bake", slots: 2, level: 3,
			tiers: [{ price: 100, slots: 3, pm: 800, level: 4 }, { price: 200, slots: 3, pm: 600, level: 5 }],
			recipes: [
				{ id: "bread", out: "bread", amount: 1, tier: 1, inputs: [["wheat", 3]], s: 300 },
				{ id: "cookies", out: "cookies", amount: 1, tier: 2, inputs: [["wheat", 2], ["egg", 2]], s: 500 },
				{ id: "cake", out: "strawberry-cake", amount: 1, tier: 3, inputs: [["strawberries", 3], ["egg", 2], ["cream", 1]], s: 900 },
			],
		},
	};
	const ADDONS = [
		{ id: "collector", name: "Auto Collect", price: 60, level: 4, does: "Moves finished goods into storage by itself.", pic: "box" },
		{ id: "loop", name: "Loop", price: 80, level: 5, does: "While it's on, the recipe you pick runs over and over as long as its inputs last.", pic: "repeat" },
	];
	const STORES = {
		plenty: { wheat: 14, corn: 4, egg: 5, strawberries: 3, cream: 1 },
		short: { wheat: 2, corn: 0, egg: 1, strawberries: 0, cream: 0 },
	};

	// ---------- state ----------
	const sec = 1000;
	const fresh = (fac) => ({ fac, tier: 1, jobs: [], loop: null, addOns: { collector: false, loop: false }, on: { collector: true, loop: true }, last: null, seen: new Set() });
	const st = {
		t: 0, level: 2, coins: 50, storeKind: "plenty", store: { ...STORES.plenty }, barn: 6,
		f: fresh("feedMill"), open: false, sheet: false, hover: null, pick: false, ask: null,
		why: null, whyFor: null, taps: 0,
	};
	const F = () => FAC[st.f.fac];
	const tierRow = (tier) => (tier === 1 ? { slots: F().slots, pm: 1000, level: F().level } : F().tiers[tier - 2]);
	const slots = () => tierRow(st.f.tier).slots;
	const secondsOf = (r) => Math.floor((r.s * tierRow(st.f.tier).pm) / 1000);
	const done = (j) => j.readyAt <= st.t;
	const waiting = () => st.f.jobs.filter(done);
	const running = () => st.f.jobs.find((j) => !done(j)) ?? null;
	const recipe = (id) => F().recipes.find((r) => r.id === id);
	const highest = () => F().tiers.length + 1;
	const loopOn = () => st.f.addOns.loop && st.f.on.loop;
	const looping = () => (loopOn() && st.f.loop ? recipe(st.f.loop) : null);

	// How far ahead the panel shows what's coming: 1 Level at Levels 1–2, 2 at Level 3, 3 from Level 4.
	const ahead = () => (st.level <= 2 ? 1 : st.level === 3 ? 2 : 3);
	const inView = (level) => level <= st.level + ahead();
	const recipeLevel = (r) => tierRow(r.tier).level;

	const timeLeft = (ms) => {
		const s = Math.max(0, Math.ceil(ms / 1000));
		const parts = [[Math.floor(s / 3600), "h"], [Math.floor((s % 3600) / 60), "min"], [s % 60, "s"]];
		const first = parts.findIndex(([v]) => v > 0);
		if (first === -1) return "0 s";
		return parts.slice(first, first + 2).filter(([v], i) => i === 0 || v > 0).map(([v, u]) => `${v} ${u}`).join(" ");
	};
	const outName = (r) => goodName(r.out, r.amount);
	const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

	// The sim's refusal for starting a recipe, phrased as words/ does (#1052), or null.
	const refuseStart = (r, byLoop = false) => {
		if (r.tier > st.f.tier) return { kind: "tier", text: `Needs tier ${r.tier}.` };
		if (st.f.jobs.length >= slots()) return { kind: "full", text: "The queue is full." };
		for (const [g, n] of r.inputs) {
			const short = n - (st.store[g] ?? 0);
			if (short > 0) return { kind: "goods", text: `Needs ${short} ${goodName(g, short)} from ${GOODS[g].from}.` };
		}
		return null;
	};
	const nextTier = () => (st.f.tier < highest() ? { n: st.f.tier + 1, ...F().tiers[st.f.tier - 1] } : null);
	const coinsShort = (price) => (st.coins < price ? `Needs ${price - st.coins} more coin${price - st.coins === 1 ? "" : "s"}.` : null);

	// ---------- actions ----------
	const start = (id, byLoop = false) => {
		const r = recipe(id);
		const no = refuseStart(r, byLoop);
		if (no) {
			if (!byLoop) {
				st.why = no.text;
				st.whyFor = id;
			}
			return false;
		}
		for (const [g, n] of r.inputs) st.store[g] -= n;
		const prev = st.f.jobs.at(-1);
		const from = prev && prev.readyAt > st.t ? prev.readyAt : st.t;
		st.f.jobs.push({ recipe: id, startAt: from, readyAt: from + secondsOf(r) * sec });
		st.f.last = id;
		st.why = null;
		st.whyFor = null;
		return true;
	};
	// The Loop fills every free slot with its recipe while the inputs last.
	const loopFill = () => {
		const r = looping();
		if (!r) return;
		while (start(r.id, true));
	};
	const collect = (scene, auto) => {
		const ready = waiting();
		if (!ready.length) return;
		const from = scene?.querySelector(".goods-token")?.getBoundingClientRect();
		st.f.jobs = st.f.jobs.filter((j) => !done(j));
		const n = ready.reduce((a, j) => a + recipe(j.recipe).amount, 0);
		st.barn += n;
		const out = recipe(ready[0].recipe).out;
		if (auto) for (const s of scenes()) words(s, out, n);
		else if (scene && from) fly(scene, from, out, n);
		loopFill();
	};
	// With the Loop on, a tap on a recipe loops it: jobs queued but not started give their inputs
	// back and leave, the running one finishes, and the new recipe follows it.
	const pickLoop = (id) => {
		const run = running();
		st.f.jobs = st.f.jobs.filter((j) => {
			if (done(j) || j === run) return true;
			for (const [g, n] of recipe(j.recipe).inputs) st.store[g] += n;
			return false;
		});
		st.f.loop = id;
		loopFill();
	};
	// Switching the Loop on loops the recipe running or started last, if any; else the next tap picks.
	const switchLoop = () => {
		st.f.on.loop = !st.f.on.loop;
		if (st.f.on.loop) {
			st.f.loop = running()?.recipe ?? st.f.last ?? st.f.loop;
			loopFill();
		}
	};
	const buyTier = () => {
		const nt = nextTier();
		if (!nt || nt.level > st.level || coinsShort(nt.price)) return;
		st.coins -= nt.price;
		st.f.tier = nt.n;
		loopFill();
	};
	const buyAddOn = (id) => {
		const a = ADDONS.find((x) => x.id === id);
		if (st.f.addOns[id] || a.level > st.level || coinsShort(a.price)) return;
		st.coins -= a.price;
		st.f.addOns[id] = true;
		st.f.seen.add(id);
		if (id === "loop") {
			st.f.loop = running()?.recipe ?? st.f.last;
			loopFill();
		}
	};

	// ---------- the map ----------
	const scenes = () => [...document.querySelectorAll("#stage .scene")];
	const build = (scene) => {
		scene.innerHTML = `
			<div class="ground">
				${[0, 1, 2, 3].map((i) => `<img class="deco p${i}" src="${src(i % 2 ? "wheat-2" : "wheat-3")}" alt="">`).join("")}
				<img class="deco pen" src="${src("chicken-pen")}" alt="">
				<button class="building" aria-haspopup="dialog"><img class="spr" alt=""><span class="busy"></span><span class="name"></span></button>
				<div class="token-slot"></div>
			</div>
			<div class="hud-top">
				<p class="tally"><span class="hud-piece">${coinSvg}</span><span class="hud-pill num"></span></p>
				<div class="hud-meter" role="meter" aria-valuenow="50"><span class="hud-piece lvl"></span><span class="hud-pill"><span class="track"><span class="fill" style="width:50%;display:block"></span></span></span></div>
			</div>
			<div class="hud-bottom">
				<span class="storage-wrap"><button class="tile-btn storage" aria-label="Storage"><span class="tile"><img src="${src("barn")}" alt=""></span></button><span class="cap num"></span></span>
				<button class="tile-btn" aria-label="Orders"><span class="tile"><img src="${src("order-board")}" alt=""></span></button>
			</div>
			<div class="layer"></div>
			<div class="fx"></div>
			<div class="tooltip" role="tooltip" aria-hidden="true"></div>`;
		scene.addEventListener("click", onClick);
		scene.addEventListener("pointerdown", (e) => {
			const head = e.target.closest(".rsheet.shown .sh-head");
			if (!head || e.target.closest("button")) return;
			const sh = head.closest(".rsheet");
			const y0 = e.clientY;
			let dy = 0;
			sh.classList.add("dragging");
			head.setPointerCapture(e.pointerId);
			const move = (m) => {
				dy = Math.max(0, m.clientY - y0);
				sh.style.translate = `0 ${dy}px`;
			};
			const up = () => {
				head.removeEventListener("pointermove", move);
				head.removeEventListener("pointerup", up);
				head.removeEventListener("pointercancel", up);
				sh.classList.remove("dragging");
				sh.style.translate = "";
				if (dy > 60) {
					st.sheet = false;
					drawAll();
				}
			};
			head.addEventListener("pointermove", move);
			head.addEventListener("pointerup", up);
			head.addEventListener("pointercancel", up);
		});
		scene.addEventListener("pointermove", onHover);
		scene.addEventListener("pointerleave", () => hoverOff(scene));
		scene.addEventListener("pointerover", (e) => {
			const t = e.target.closest("[data-tip]");
			if (t) showTip(scene, t);
			else hideTip(scene);
		});
		scene.addEventListener("focusin", (e) => {
			const t = e.target.closest("[data-tip]");
			if (t) showTip(scene, t);
		});
		scene.addEventListener("focusout", () => hideTip(scene));
		draw(scene);
	};

	const drawAll = () => scenes().forEach(draw);
	const draw = (scene) => {
		const b = scene.querySelector(".building");
		b.querySelector(".spr").src = src(F().sprite);
		b.querySelector(".name").textContent = F().name;
		const run = running();
		b.setAttribute("aria-label", `${F().name}: ${run ? `making ${outName(recipe(run.recipe))}${looping() ? ", on the Loop" : ""}` : "idle"}`);
		b.classList.toggle("open", st.open);
		b.classList.toggle("working", run !== null);
		b.classList.toggle("hovering", st.hover === scene && !st.open);
		drawBusy(b, run);
		scene.querySelector(".tally .hud-pill").textContent = st.coins.toLocaleString("en");
		scene.querySelector(".lvl").textContent = String(st.level);
		scene.querySelector(".cap").textContent = `Barn ${st.barn}`;
		drawToken(scene);
		const layer = scene.querySelector(".layer");
		const html = st.open ? panel(scene.dataset.v) : st.hover === scene ? hoverPop(scene.dataset.v, scene.offsetWidth < 700) : "";
		const pop = layer.querySelector(".hpop");
		if (html === "" && pop && !st.open) {
			// The hover shrinks back into the badge before it goes.
			if (!pop.dataset.closing) {
				pop.dataset.closing = "1";
				shrink(pop).then(() => {
					morph(layer, "");
					layer.dataset.html = "";
				});
			}
		} else if (layer.dataset.html !== html) {
			if (pop?.dataset.closing) morph(layer, "");
			const fresh = !layer.querySelector(".hpop") && html.includes("hpop");
			morph(layer, html);
			layer.dataset.html = html;
			if (fresh) {
				place(scene);
				grow(layer.querySelector(".hpop"));
			}
		}
		place(scene);
		const dock = layer.querySelector(".dock");
		const q = dock?.querySelector(".phone-q");
		if (dock && q && q.offsetParent) dock.style.setProperty("--sheet-top", `${Math.round(q.getBoundingClientRect().bottom - dock.getBoundingClientRect().top + 10)}px`);
	};

	// Patches the layer to the new markup in place, so the panel keeps its scroll, hover, focus and
	// open tooltip, and its entrance doesn't replay on every tick.
	const morph = (el, html) => {
		const t = document.createElement("template");
		t.innerHTML = html;
		sync(el, t.content);
	};
	const sync = (a, b) => {
		const an = [...a.childNodes];
		const bn = [...b.childNodes];
		bn.forEach((n, i) => {
			const o = an[i];
			if (!o) a.append(n.cloneNode(true));
			else if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) o.replaceWith(n.cloneNode(true));
			else if (n.nodeType === 3) {
				if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue;
			} else if (n.nodeType === 1) {
				for (const { name } of [...o.attributes]) if (!n.hasAttribute(name) && name !== "style" && name !== "class") o.removeAttribute(name);
				for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
				if (o.classList.contains("tip-on") && !n.classList.contains("tip-on")) o.classList.add("tip-on");
				sync(o, n);
			}
		});
		for (const o of an.slice(bn.length)) o.remove();
	};

	// Working: the building breathes, and a badge shows what it makes, with a ring for the job's time.
	// The badge stays in the layout when idle (hidden), so the hover can grow out of its place.
	const ringHtml = (run) => {
		if (!run) return `<img src="${src(F().sprite)}" alt="">`;
		return `<img src="${src(recipe(run.recipe).out)}" alt="">`;
	};
	const ringP = (run) => (run ? `${Math.round(Math.min(1, (st.t - run.startAt) / (run.readyAt - run.startAt)) * 360)}deg` : "0deg");
	const drawBusy = (b, run) => {
		const el = b.querySelector(".busy");
		el.classList.toggle("idle", !run);
		el.style.setProperty("--p", ringP(run));
		const html = run ? ringHtml(run) : "";
		if (el.dataset.html !== html) {
			el.innerHTML = html;
			el.dataset.html = html;
		}
	};

	// Finished goods wait on the map as a token over the building (Goods waiting on the map, #1054).
	const drawToken = (scene) => {
		const slot = scene.querySelector(".token-slot");
		const ready = waiting();
		if (!ready.length) {
			slot.innerHTML = "";
			slot.dataset.html = "";
			return;
		}
		const pics = ready.slice(0, 3).map((j) => `<img src="${src(recipe(j.recipe).out)}" alt="">`).join("");
		const n = ready.reduce((a, j) => a + recipe(j.recipe).amount, 0);
		const html = `<button class="goods-token" data-act="collect" aria-label="Collect ${n} ${goodName(recipe(ready[0].recipe).out, n)}">${pics}${ready.length > 3 ? `<b class="num">×${ready.length}</b>` : ""}</button>`;
		if (slot.dataset.html !== html) {
			slot.innerHTML = html;
			slot.dataset.html = html;
		}
	};

	const rel = (scene, rect) => {
		const box = scene.getBoundingClientRect();
		const zoom = box.width / scene.offsetWidth || 1;
		return { x: (rect.left - box.left) / zoom, y: (rect.top - box.top) / zoom, w: rect.width / zoom, h: rect.height / zoom };
	};

	// A collect by hand: the goods arc to the Storage tile (650 ms, 110 ms apart), "+n" rises over it.
	const fly = (scene, from, sprite, n) => {
		const fx = scene.querySelector(".fx");
		const f = rel(scene, from);
		const t = rel(scene, scene.querySelector(".storage .tile").getBoundingClientRect());
		const x0 = f.x + f.w / 2 - 18;
		const y0 = f.y;
		const x1 = t.x + t.w / 2 - 18;
		const y1 = t.y + 8;
		for (let k = 0; k < Math.min(n, 4); k++) {
			const img = document.createElement("img");
			img.src = src(sprite);
			img.style.width = "36px";
			fx.append(img);
			const lift = Math.min(y0, y1) - 80;
			img.animate(
				[
					{ transform: `translate(${x0}px, ${y0}px) scale(1)` },
					{ transform: `translate(${(x0 + x1) / 2}px, ${lift}px) scale(1.15)`, offset: 0.45 },
					{ transform: `translate(${x1}px, ${y1}px) scale(.7)`, opacity: 0.9 },
				],
				{ duration: 650, delay: k * 110, easing: "cubic-bezier(.3,.1,.3,1)", fill: "both" },
			).finished.then(() => {
				img.remove();
				if (k === 0) {
					scene.querySelector(".storage .tile")?.animate([{ scale: 1 }, { scale: 1.12 }, { scale: 1 }], { duration: 260 });
					rise(scene, `+${n} ${goodName(sprite, n)}`, x1 - 4, y1 - 30, false);
				}
			});
		}
	};
	// A collect by the Collector: nothing flies. "+n" and the good's picture rise on a linen plate,
	// as "Barn full!" does but in ink, at the building or over the barn (the switch above the frames).
	const words = (scene, sprite, n) => {
		const r = rel(scene, scene.querySelector(".building .spr").getBoundingClientRect());
		const x = r.x + r.w * 0.62;
		const y = r.y + r.h * 0.3;
		rise(scene, `+${n}<img src="${src(sprite)}" alt="">`, x, y, true);
	};
	// A start the sim refuses: the reason rises slowly beside the building, in the danger red on a
	// linen plate with the alert icon, as "Barn full!" does (RisingWords danger), and the layout
	// doesn't move. A live region would say the same words.
	const refused = (scene, text) => {
		if (!text) return;
		const r = rel(scene, scene.querySelector(".building .spr").getBoundingClientRect());
		const fx = scene.querySelector(".fx");
		const el = document.createElement("span");
		el.className = "plus plate danger";
		el.innerHTML = `${icon('<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>', 2.5)}${text}`;
		fx.append(el);
		const W = scene.offsetWidth;
		const x = Math.max(8, Math.min(r.x + r.w * 0.55, W - el.offsetWidth - 8));
		el.style.transform = `translate(${x}px, ${r.y + r.h * 0.58}px)`;
		el.animate([{ opacity: 0, translate: "0 6px" }, { opacity: 1, translate: "0 0", offset: 0.1 }, { opacity: 1, translate: "0 -10px", offset: 0.8 }, { opacity: 0, translate: "0 -14px" }], { duration: 2500, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" }).finished.then(() => el.remove());
	};
	const rise = (scene, html, x, y, plate) => {
		const fx = scene.querySelector(".fx");
		const el = document.createElement("span");
		el.className = plate ? "plus plate" : "plus";
		el.innerHTML = html;
		el.style.transform = `translate(${x}px, ${y}px)`;
		fx.append(el);
		const kf = plate
			? [{ opacity: 0, translate: "0 6px" }, { opacity: 1, translate: "0 0", offset: 0.15 }, { opacity: 1, translate: "0 -12px", offset: 0.75 }, { opacity: 0, translate: "0 -18px" }]
			: [{ opacity: 0, translate: "0 6px" }, { opacity: 1, translate: "0 0", offset: 0.2 }, { opacity: 0, translate: "0 -18px" }];
		el.animate(kf, { duration: plate ? 1800 : 1100, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" }).finished.then(() => el.remove());
	};

	// Places the hover so its .anchor (a disc) sits exactly on the badge it grows from.
	const place = (scene) => {
		const pop = scene.querySelector(".layer .hpop");
		if (!pop) return;
		const badge = rel(scene, scene.querySelector(".building .busy").getBoundingClientRect());
		const a = pop.querySelector(".anchor");
		const ax = a ? a.offsetLeft + a.offsetWidth / 2 : 30;
		const ay = a ? a.offsetTop + a.offsetHeight / 2 : 30;
		const W = scene.offsetWidth;
		if (W < 700) {
			// Phones: centred below the building (under its name tag), so the ready goods stay clear.
			const b = scene.querySelector(".building");
			const art = rel(scene, b.getBoundingClientRect());
			const tag = b.querySelector(".name");
			const bottom = tag ? rel(scene, tag.getBoundingClientRect()).y + tag.offsetHeight : art.y + art.h;
			pop.style.left = `${Math.max(8, Math.min(art.x + art.w / 2 - pop.offsetWidth / 2, W - pop.offsetWidth - 8))}px`;
			pop.style.top = `${Math.round(bottom + 8)}px`;
			pop.style.setProperty("--ax", `${ax}px`);
			pop.style.setProperty("--ay", `${ay}px`);
			return;
		}
		const left = badge.x + badge.w / 2 - ax;
		pop.style.left = `${Math.max(8, Math.min(left, W - pop.offsetWidth - 8))}px`;
		pop.style.top = `${Math.max(64, badge.y + badge.h / 2 - ay)}px`;
		pop.style.setProperty("--ax", `${ax}px`);
		pop.style.setProperty("--ay", `${ay}px`);
	};
	// The card opens out of the badge: a rounded box that grows from the badge's circle to the full
	// card, its contents fading in behind it; closing runs it back.
	const boxes = (pop) => {
		const ax = parseFloat(pop.style.getPropertyValue("--ax")) || 30;
		const ay = parseFloat(pop.style.getPropertyValue("--ay")) || 30;
		const w = pop.offsetWidth;
		const h = pop.offsetHeight;
		const r = 26;
		return [`inset(${ay - r}px ${w - ax - r}px ${h - ay - r}px ${ax - r}px round ${r}px)`, "inset(0px 0px 0px 0px round 24px)"];
	};
	const grow = (pop) => {
		if (!pop) return;
		const [from, to] = boxes(pop);
		pop.animate([{ clipPath: from }, { clipPath: to }], { duration: 260, easing: "cubic-bezier(.3,0,.15,1)" });
		for (const c of pop.children) c.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
	};
	const shrink = (pop) => {
		const [from, to] = boxes(pop);
		return pop.animate([{ clipPath: to }, { clipPath: from }], { duration: 160, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).finished;
	};

	// Tooltips: one per frame, in a layer over everything, so none is cut by the panel's edge.
	// Above what it explains, or under it if there's no room; never past the frame's sides.
	let tipTimer = 0;
	const showTip = (scene, el, ms = 0) => {
		const tt = scene.querySelector(".tooltip");
		clearTimeout(tipTimer);
		tt.textContent = el.dataset.tip;
		tt.classList.add("on");
		const r = rel(scene, el.getBoundingClientRect());
		const W = scene.offsetWidth;
		const x = Math.max(8, Math.min(r.x + r.w / 2 - tt.offsetWidth / 2, W - tt.offsetWidth - 8));
		let y = r.y - tt.offsetHeight - 8;
		if (y < 8) y = r.y + r.h + 8;
		tt.style.left = `${x}px`;
		tt.style.top = `${y}px`;
		if (ms) tipTimer = setTimeout(() => hideTip(scene), ms);
	};
	const hideTip = (scene) => scene.querySelector(".tooltip")?.classList.remove("on");

	// A recipe queued from the panel: its picture arcs into the building, the building gives a little
	// bounce, and "+1 queued" rises there, as "+n" does on a collect.
	const arcIn = (scene, from, sprite, words) => {
		const fx = scene.querySelector(".fx");
		const f = rel(scene, from);
		const t = rel(scene, scene.querySelector(".building .spr").getBoundingClientRect());
		const x0 = f.x + f.w / 2 - 20;
		const y0 = f.y + f.h / 2 - 20;
		const x1 = t.x + t.w / 2 - 20;
		const y1 = t.y + t.h * 0.45 - 20;
		const img = document.createElement("img");
		img.src = src(sprite);
		img.style.width = "40px";
		fx.append(img);
		const lift = Math.min(y0, y1) - 70;
		img.animate(
			[
				{ transform: `translate(${x0}px, ${y0}px) scale(1)` },
				{ transform: `translate(${(x0 + x1) / 2}px, ${lift}px) scale(1.15)`, offset: 0.45 },
				{ transform: `translate(${x1}px, ${y1}px) scale(.5)`, opacity: 0.6 },
			],
			{ duration: 600, easing: "cubic-bezier(.3,.1,.3,1)", fill: "both" },
		).finished.then(() => {
			img.remove();
			scene.querySelector(".building .spr")?.animate([{ scale: "1 1" }, { scale: "1.04 .95" }, { scale: ".98 1.03" }, { scale: "1 1" }], { duration: 320, easing: "ease-out" });
			if (words) rise(scene, `+1<img src="${src(sprite)}" alt="">queued`, t.x + t.w * 0.1, t.y + t.h * 0.05, false);
		});
	};

	// ---------- shared pieces ----------
	const queueHtml = (plus, ring = false, act = "open") => {
		const run = running();
		return `<ol class="queue" aria-label="Queue: ${st.f.jobs.length} of ${slots()} slots in use">${Array.from({ length: slots() }, (_, i) => {
			const j = st.f.jobs[i];
			if (!j) {
				return plus
					? `<li class="slot free"><button class="disc plus-slot" data-act="${act}" aria-label="Queue a recipe${act === "open" ? `: open the ${F().name.toLowerCase()}` : ""}" ${act === "sheet" ? `aria-expanded="${st.sheet}"` : ""}>${ic.plus}</button><small>Add</small></li>`
					: `<li class="slot free"><span class="disc"></span><small>Free</small></li>`;
			}
			const r = recipe(j.recipe);
			if (done(j)) return `<li class="slot ready"><span class="disc"><img src="${src(r.out)}" alt=""></span><small>${ic.check}Ready</small></li>`;
			if (j === run) {
				const p = Math.min(1, (st.t - j.startAt) / (j.readyAt - j.startAt));
				if (ring) return `<li class="slot run ringed" aria-label="${cap(outName(r))}, ${timeLeft(j.readyAt - st.t)} left"><span class="disc busy anchor" style="--p:${Math.round(p * 360)}deg"><img src="${src(r.out)}" alt=""></span><small class="num">${timeLeft(j.readyAt - st.t)}</small></li>`;
				return `<li class="slot run" aria-label="${cap(outName(r))}, ${timeLeft(j.readyAt - st.t)} left"><span class="disc"><img src="${src(r.out)}" alt=""></span><span class="mini"><span style="width:${Math.round(p * 100)}%"></span></span><small class="num">${timeLeft(j.readyAt - st.t)}</small></li>`;
			}
			return `<li class="slot wait" aria-label="${cap(outName(r))}, waiting"><span class="disc"><img src="${src(r.out)}" alt=""></span><small>Next</small></li>`;
		}).join("")}</ol>`;
	};
	// While the Loop runs, one strip stands in for the queue: what it makes, the job's time, and
	// why it has stopped if it has.
	// While the Loop runs, the looped recipe stands in for the queue: its picture with the loop icon
	// over it, and each input as the good's picture and have / need. Short: the have in red, and the
	// card greyed when nothing is running.
	// The recipe shown is the one the Loop is set to, from the moment it's picked; what's being made
	// now is in the head's line. Greyed when it can't run: an input short and no job of it running.
	// Round 13: while another recipe's job is running, the Loop's recipe hasn't started, so the inputs
	// its queued jobs took count as still in the barn; once its own job runs, the barn as it stands.
	const loopHtml = () => {
		const run = running();
		const r = looping();
		const waitingTurn = run && run.recipe !== r.id;
		const held = (g) => (waitingTurn ? st.f.jobs.filter((j) => j !== run && !done(j) && j.recipe === r.id).reduce((a, j) => a + (recipe(j.recipe).inputs.find(([x]) => x === g)?.[1] ?? 0), 0) : 0);
		const haveOf = (g) => (st.store[g] ?? 0) + held(g);
		const short = r.inputs.some(([g, n]) => haveOf(g) < n);
		const stopped = short && run?.recipe !== r.id;
		const ins = r.inputs
			.map(([g, n]) => {
				const have = haveOf(g);
				return `<span class="lneed" aria-label="${cap(GOODS[g].many)}: ${have} of ${n}"><img src="${src(g)}" alt=""><b class="num${have < n ? " low" : ""}">${have}</b><span class="num">/ ${n}</span></span>`;
			})
			.join("");
		return `<div class="loopcard${stopped ? " stopped" : ""}" aria-label="${cap(outName(r))}${stopped ? ", stopped" : ""}"><span class="disc"><img src="${src(r.out)}" alt=""><i>${ic.repeat}</i></span><span class="lneeds">${ins}</span></div>`;
	};
	const needsHtml = (r) =>
		r.inputs
			.map(([g, n]) => {
				const have = st.store[g] ?? 0;
				return `<span class="need${have < n ? " short" : ""}" title="${cap(GOODS[g].many)}: have ${have}, need ${n}"><img src="${src(g)}" alt="${GOODS[g].many}"><span class="num">${have}/${n}</span></span>`;
			})
			.join("");
	const why = () => (st.why ? `<p class="reason" role="status">${st.why}</p>` : "");
	const tip = (key, text, inner, side = "") => `<span class="tipwrap${side ? ` ${side}` : ""}" data-key="${key}" data-tip="${text}">${inner}</span>`;

	// What the building is doing, in one line: the hover's (b, c) and the panel's subheading.
	const nowLine = () => {
		const run = running();
		if (run) return `Making ${outName(recipe(run.recipe))} · <span class="num">${timeLeft(run.readyAt - st.t)}</span>`;
		return waiting().length ? "Goods ready to collect" : "Idle";
	};

	// ---------- hover: grown out of the working badge (desktop) ----------
	// Round 6's b (the card, its queue lined up under the disc), with more room. The element marked
	// .anchor sits exactly where the badge was; place() lines it up. a: wider, with more padding on
	// both sides. b: as a, and the time left moves to the right of the head, so the card's weight
	// isn't all on the left.
	const hoverPop = (v, phone = false) => {
		const run = running();
		const disc = `<span class="busy hp-disc anchor${run ? "" : " still"}" style="--p:${ringP(run)}">${ringHtml(run)}</span>`;
		const body = phone ? "" : looping() ? loopHtml() : queueHtml(true);
		const what = run ? `${looping() ? "Looping" : "Making"} ${outName(recipe(run.recipe))}` : waiting().length ? "Goods ready to collect" : "Idle";
		const head = v === "b"
			? `<div class="hp-head three">${disc}<div><b>${F().name}</b><p>${what}</p></div>${run ? `<span class="hp-time num">${timeLeft(run.readyAt - st.t)}<small>left</small></span>` : ""}</div>`
			: `<div class="hp-head">${disc}<div><b>${F().name}</b><p>${nowLine()}</p></div></div>`;
		return `<div class="hpop card ${v}${phone ? " slim" : ""}" role="dialog" aria-label="${F().name}">${head}${body}</div>`;
	};

	// ---------- the panel ----------
	const panel = (v) => {
		const tiles = F().recipes
			.filter((r) => r.tier <= st.f.tier || inView(recipeLevel(r)))
			.map((r) => {
				if (r.tier > st.f.tier) {
					const lv = recipeLevel(r);
					const text = lv > st.level ? `Reach Level ${lv} to unlock` : `Buy tier ${r.tier} to unlock`;
					return `<li>${tip(`r-${r.id}`, text, `<button class="rtile locked" aria-disabled="true" data-act="tip" aria-label="${cap(outName(r))}: ${text}"><img src="${src(r.out)}" alt=""><b>${cap(outName(r))}</b><span class="lockline">${ic.lock}${lv > st.level ? `Level ${lv}` : `Tier ${r.tier}`}</span></button>`)}</li>`;
				}
				const no = refuseStart(r);
				const on = looping()?.id === r.id;
				const mark = on ? `<span class="loop-mark" aria-hidden="true">${ic.repeat}</span>` : "";
				const label = loopOn() ? `Loop ${outName(r)}${on ? ", looping now" : ""}` : `${F().verb} ${outName(r)}`;
				return `<li class="rt${on ? " on" : ""}"><button class="rtile${no && !loopOn() ? " dim" : ""}" data-act="start" data-id="${r.id}" aria-label="${label}"><img src="${src(r.out)}" alt=""><b>${cap(outName(r))}</b><span class="needs">${needsHtml(r)}</span><small class="num time">${ic.clock}${timeLeft(secondsOf(r) * sec)}</small></button>${mark}</li>`;
			})
			.join("");
		return `<section class="dock" role="dialog" aria-label="${F().name}">
			<div class="dock-head"><img src="${src(F().sprite)}" alt=""><div><h3>${F().name}</h3><p class="sub">Tier ${st.f.tier} of ${highest()} · ${slots()} slots</p></div>
				<button class="icon-btn quiet" data-act="close" aria-label="Close ${F().name}">${ic.x}</button></div>
			<div class="dock-body">
				<div class="phone-only phone-q">${looping() ? `<button class="loop-open" data-act="sheet" aria-expanded="${st.sheet}" aria-label="Change the looped recipe">${loopHtml().replace(/<\/div>$/, `<span class="change" aria-hidden="true">Change${ic.up}</span></div>`)}</button>` : queueHtml(true, false, "sheet")}</div>
				<div class="rsheet${st.sheet ? " shown" : ""}" role="group" aria-label="${looping() ? "Pick the recipe to loop" : "Recipes"}">
					<div class="sh-head phone-only"><span class="grab" aria-hidden="true"></span><button class="icon-btn quiet" data-act="sheet-close" aria-label="Close the recipes">${ic.x}</button></div>
					<ul class="rtiles" aria-label="Recipes">${tiles}</ul>
				</div>
				${addOnsHtml()}
			</div>
			<div class="dock-foot">${upgradeHtml()}</div>
		</section>`;
	};

	// Add-ons, side by side as icons, one at a time: each shows from the Level before it unlocks.
	// Locked: greyed with a lock, "Reach Level N to unlock". To buy: its price under it, which asks in
	// place. Bought: the icon is the switch, and its look says on or off. Names live in the tooltips.
	const addOnsHtml = () => {
		const shown = ADDONS.filter((a) => st.f.addOns[a.id] || a.level - 1 <= st.level);
		if (!shown.length) return "";
		const items = shown.map((a) => {
			const owned = st.f.addOns[a.id];
			const locked = !owned && a.level > st.level;
			const pic = ic[a.pic];
			if (locked) {
				const text = `Reach Level ${a.level} to unlock`;
				return `<li>${tip(`ao-${a.id}`, text, `<button class="ao locked" data-act="tip" aria-disabled="true" aria-label="Add-on, locked: ${text}">${pic}<span class="lk">${ic.lock}</span></button>`)}</li>`;
			}
			if (!owned) {
				const short = coinsShort(a.price);
				const dot = !st.f.seen.has(a.id) ? `<span class="dot" aria-hidden="true"></span>` : "";
				const asking = st.ask === a.id;
				const text = `${a.name} · ${a.price} coins. ${a.does}${short ? ` ${short}` : ""}`;
				const btn = `<button class="ao avail${asking ? " asking" : ""}" data-act="${short ? "tip" : `ask-${a.id}`}" ${short ? `aria-disabled="true"` : ""} aria-expanded="${asking}" aria-label="Buy ${a.name} for ${a.price} coins${dot ? ", new" : ""}: ${a.does}${short ? ` ${short}` : ""}">${pic}${dot}<span class="add">${ic.plus}</span></button>`;
				const ask = asking
					? `<div class="cf-mini" role="group" aria-label="Buy ${a.name}?"><p>Buy <b class="nowrap">${a.name}</b>? <span class="nowrap">${coin(a.price)}</span></p><div><button class="cf-no" data-act="cancel" aria-label="Cancel">${ic.x}</button><button class="cf-yes" data-act="confirm" aria-label="Buy ${a.name} for ${a.price} coins">${ic.check}</button></div></div>`
					: "";
				return `<li>${tip(`ao-${a.id}`, text, btn)}${ask}</li>`;
			}
			const on = st.f.on[a.id];
			const how = `Click to turn it ${on ? "off" : "on"}.`;
			const text = `${a.name} is ${on ? "on" : "off"}. ${a.does} ${how}`;
			const act = `switch-${a.id}`;
			return `<li>${tip(`ao-${a.id}`, text, `<button class="ao ${on ? "on" : "off"}" data-act="${act}" aria-pressed="${on}" aria-label="${a.name}: ${on ? "on" : "off"}. ${how}">${pic}<span class="pip">${on ? ic.check : ""}</span></button>`)}</li>`;
		});
		return `<div class="addons" role="group" aria-label="Add-ons"><ul class="aos">${items.join("")}</ul></div>`;
	};

	// What the next tier gives, in one line.
	const tierWhat = (nt) => {
		const cur = tierRow(st.f.tier);
		const unlocks = F().recipes.filter((r) => r.tier === nt.n).map((r) => outName(r));
		return [nt.slots > cur.slots ? `${nt.slots} slots` : null, `${Math.round(((cur.pm - nt.pm) * 100) / cur.pm)}% faster`, unlocks.length ? `unlocks ${unlocks.join(" and ")}` : null].filter(Boolean).join(" · ");
	};

	// The wide Upgrade button: disabled with the reason as a tooltip, "Fully upgraded" at the top tier.
	// b asks in its place: the button becomes Cancel and Upgrade.
	const upgradeHtml = () => {
		const nt = nextTier();
		if (!nt) return `<button class="btn wide" disabled>${ic.check}Fully upgraded</button>`;
		if (st.ask === "tier") {
			return `<p class="cf-q">Upgrade the ${F().name.toLowerCase()} to tier ${nt.n} for <span class="nowrap">${coin(nt.price)}?</span></p><div class="cf-btns" role="group" aria-label="Upgrade to tier ${nt.n}?"><button class="btn wide" data-act="cancel">Cancel</button><button class="btn primary wide" data-act="confirm">${ic.up}Upgrade</button></div><p class="what">Tier ${nt.n}: ${tierWhat(nt)} · ${st.coins} → ${st.coins - nt.price} coins</p>`;
		}
		const no = nt.level > st.level ? `Reach Level ${nt.level} to unlock` : coinsShort(nt.price);
		const btn = `<button class="btn primary wide" data-act="${no ? "tip" : "ask-tier"}" ${no ? `aria-disabled="true"` : ""} aria-label="Upgrade to tier ${nt.n} for ${nt.price} coins${no ? `: ${no}` : ""}">${ic.up}Upgrade to tier ${nt.n}<span class="sep"></span>${coin(nt.price)}</button>`;
		return `${no ? tip("tier", no, btn) : btn}<p class="what">Tier ${nt.n}: ${tierWhat(nt)}</p>`;
	};

	// ---------- input ----------
	let hoverTimer = 0;
	const onHover = (e) => {
		if (e.pointerType !== "mouse" || st.open) return;
		const scene = e.currentTarget;
		const over = e.target.closest(".building, .hpop");
		if (over) {
			clearTimeout(hoverTimer);
			if (st.hover !== scene) {
				st.hover = scene;
				st.pick = false;
				st.why = null;
				draw(scene);
			}
		} else hoverOff(scene);
	};
	const hoverOff = (scene) => {
		if (st.hover !== scene) return;
		clearTimeout(hoverTimer);
		hoverTimer = setTimeout(() => {
			st.hover = null;
			st.pick = false;
			st.why = null;
			draw(scene);
		}, 300);
	};
	const close = () => {
		if (st.open) for (const a of ADDONS) if (a.level <= st.level) st.f.seen.add(a.id);
		st.open = false;
		st.sheet = false;
		st.ask = null;
		st.why = null;
		st.whyFor = null;
	};
	function onClick(e) {
		const scene = e.currentTarget;
		const t = e.target.closest("[data-act], .building");
		if (!t || !scene.contains(t)) {
			if (st.open && !e.target.closest(".dock, .dialog")) {
				close();
				drawAll();
			}
			return;
		}
		const act = t.dataset.act;
		if (act === "tip") {
			const w = t.closest("[data-tip]");
			if (w) showTip(scene, w, 2200);
			return;
		}
		if (act === "cancel" && t.classList.contains("scrim") && e.target !== t) return;
		st.taps++;
		if (t.classList.contains("building")) {
			if (st.open) close();
			else {
				st.open = true;
				st.hover = null;
			}
		} else if (act === "close") close();
		else if (act === "sheet") st.sheet = !st.sheet;
		else if (act === "sheet-close") st.sheet = false;
		else if (act === "collect") collect(scene, false);
		else if (act === "start") {
			const from = t.querySelector("img")?.getBoundingClientRect();
			if (loopOn()) {
				pickLoop(t.dataset.id);
				st.sheet = false;
				if (from) arcIn(scene, from, recipe(t.dataset.id).out, false);
			} else if (!start(t.dataset.id)) {
				shake(t);
				refused(scene, st.why);
				st.why = null;
			} else if (from) arcIn(scene, from, recipe(t.dataset.id).out, true);
		} else if (act === "open") {
			st.open = true;
			st.hover = null;
		} else if (act === "switch-collector") st.f.on.collector = !st.f.on.collector;
		else if (act === "switch-loop") switchLoop();
		else if (act?.startsWith("ask-")) st.ask = act.slice(4);
		else if (act === "cancel") st.ask = null;
		else if (act === "confirm") {
			if (st.ask === "tier") buyTier();
			else if (st.ask) buyAddOn(st.ask);
			st.ask = null;
		}
		e.stopPropagation();
		hideTip(scene);
		drawAll();
		report();
	}
	const shake = (el) => el.animate([{ translate: "0" }, { translate: "-4px" }, { translate: "4px" }, { translate: "-2px" }, { translate: "0" }], { duration: 280 });

	const report = () => {
		const el = document.querySelector("#state");
		if (!el) return;
		const on = ADDONS.filter((a) => st.f.addOns[a.id]).map((a) => a.name);
		el.innerHTML = `<span class="tapcount">${st.taps} tap${st.taps === 1 ? "" : "s"}</span> · ${F().name}, tier ${st.f.tier} of ${highest()}${on.length ? ` with the ${on.join(" and ")}` : ""}${looping() ? `, looping ${outName(looping())}` : ""} · Level ${st.level} (shows ${ahead()} ahead) · ${st.coins} coins · queue ${st.f.jobs.length}/${slots()} · storage: ${Object.entries(st.store).map(([g, n]) => `${n} ${goodName(g, n)}`).join(", ")}`;
	};

	// ---------- frames and clock ----------
	const watch = new MutationObserver(() => {
		close();
		st.hover = null;
		for (const s of scenes()) if (!s.firstChild) build(s);
		drawAll();
	});
	for (const body of document.querySelectorAll("#stage .frame-body")) watch.observe(body, { childList: true });
	for (const s of scenes()) if (!s.firstChild) build(s);

	let tick = 0;
	setInterval(() => {
		tick++;
		st.t += sec;
		if (st.f.addOns.collector && st.f.on.collector && waiting().length) collect(null, true);
		loopFill();
		drawAll();
		report();
		if (tick % 6) return;
		for (const s of scenes()) s.querySelector(".goods-token")?.animate([{ translate: "0 0" }, { translate: "0 -7px", offset: 0.35 }, { translate: "0 0", offset: 0.6 }, { translate: "0 -2px", offset: 0.75 }, { translate: "0 0" }], { duration: 520, easing: "ease-in-out" });
	}, 1000);

	// ---------- controls ----------
	const press = (sel, attr, val) => {
		for (const b of document.querySelectorAll(sel)) b.setAttribute("aria-pressed", String(b.dataset[attr] === String(val)));
	};
	const on = (sel, fn) =>
		document.querySelectorAll(sel).forEach((b) =>
			b.addEventListener("click", () => {
				fn(b);
				close();
				drawAll();
				report();
			}),
		);
	on("[data-fac]", (b) => {
		st.f = fresh(b.dataset.fac);
		st.level = b.dataset.fac === "feedMill" ? 2 : 4;
		press("[data-fac]", "fac", b.dataset.fac);
		press("[data-level]", "level", st.level);
	});
	on("[data-level]", (b) => {
		st.level = Number(b.dataset.level);
		press("[data-level]", "level", st.level);
	});
	on("[data-store]", (b) => {
		st.storeKind = b.dataset.store;
		st.store = { ...STORES[st.storeKind] };
		press("[data-store]", "store", st.storeKind);
	});
	on("[data-coins]", (b) => {
		st.coins = Number(b.dataset.coins);
		press("[data-coins]", "coins", st.coins);
	});
	on("#both", () => {
		st.level = 5;
		st.coins = Math.max(st.coins, 500);
		st.f.addOns = { collector: true, loop: true };
		st.f.loop = running()?.recipe ?? st.f.last;
		st.f.seen.add("collector").add("loop");
		press("[data-level]", "level", st.level);
		press("[data-coins]", "coins", 500);
	});
	on("#skip", () => (st.t += 60 * sec));
	on("#finish", () => {
		const end = st.f.jobs.at(-1)?.readyAt;
		if (end !== undefined) st.t = Math.max(st.t, end);
	});
	on("#reset", () => {
		st.f = fresh(st.f.fac);
		st.store = { ...STORES[st.storeKind] };
		st.f.seen.clear();
		st.taps = 0;
	});
	press("[data-fac]", "fac", st.f.fac);
	press("[data-level]", "level", st.level);
	press("[data-store]", "store", st.storeKind);
	press("[data-coins]", "coins", st.coins);
	drawAll();
	report();
}
