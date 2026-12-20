/* global document, addEventListener, setInterval, setTimeout, clearTimeout, requestAnimationFrame */
// PROTOTYPE, throwaway (#1056), draft 2: the map at the game's sizes, the pens as their parts (parts.js). The pen popover in three layouts over one small farm:
// a: the docked panel with a window into the pen; b: bubbles on the map; c: the feed trail.
// Rules and numbers copy packages/sim (pens/index.ts, content v3); refusals copy words/index.ts.
{
	const S = globalThis.SPRITES;
	const src = (n) => (n === "cow" ? cow : S[n].src);
	const coin = (s = "sm") => globalThis.KIT_COIN(s);
	const icon = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
	const ic = {
		x: icon('<path d="M18 6 6 18M6 6l12 12"/>'),
		lock: icon('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
		up: icon('<path d="m6 15 6-6 6 6"/>', 2.5),
		next: icon('<path d="m9 6 6 6-6 6"/>', 2.5),
		arrow: icon('<path d="M4 12h15m-6-6 6 6-6 6"/>', 2.5),
		gap: icon('<path d="M3 12h3m4 0h3m4 0h3"/>', 2.5),
		check: icon('<path d="M20 6 9 17l-5-5"/>', 2.5),
		plus: icon('<path d="M12 5v14M5 12h14"/>', 2.5),
		alert: icon('<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>'),
		zoomOut: icon('<path d="M5 12h14"/>'),
		info: icon('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
		locate: icon('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
	};
	// A stand-in: the game has no cow picture yet (no `cow` in the sprite manifest).
	const cow = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M14 46v12h6V48h20v10h6V44" fill="#f7f2e7" stroke="#665b4d" stroke-width="2.5" stroke-linejoin="round"/><rect x="10" y="24" width="40" height="24" rx="10" fill="#f7f2e7" stroke="#665b4d" stroke-width="2.5"/><path d="M28 25c8-1 13 2 12 8s-12 6-14 1 0-9 2-9ZM14 36c4-2 8 1 7 5s-6 6-9 3Z" fill="#665b4d"/><rect x="38" y="12" width="20" height="24" rx="9" fill="#f7f2e7" stroke="#665b4d" stroke-width="2.5"/><path d="M39 15l-6-3m24 3 5-3" stroke="#665b4d" stroke-width="3.5" stroke-linecap="round"/><rect x="39" y="26" width="18" height="11" rx="5.5" fill="#e0b5a0" stroke="#665b4d" stroke-width="2"/><circle cx="44" cy="21" r="1.8" fill="#3a332b"/><circle cx="52" cy="21" r="1.8" fill="#3a332b"/></svg>')}`;

	// ---------- content v3 ----------
	const PEN = {
		chicken: { name: "Chicken pen", sprite: "chicken-pen", one: "chicken", many: "chickens", feed: "chicken-feed", feedName: "chicken feed", product: "egg", pOne: "egg", pMany: "eggs", doing: "laying", s: 180, xp: 1, base: 3,
			trough: [{ price: 40, cap: 2, level: 3 }, { price: 80, cap: 3, level: 5 }], animals: [{ price: 50, level: 4 }, { price: 100, level: 5 }] },
		cow: { name: "Cow pen", sprite: "cow-pen", one: "cow", many: "cows", feed: "cow-feed", feedName: "cow feed", product: "milk", pOne: "milk", pMany: "milk", doing: "making milk", s: 300, xp: 2, base: 2, trough: [], animals: [] },
	};
	const RECIPES = [
		{ out: "chicken-feed", name: "Chicken feed", from: "wheat", need: 2, n: 2, s: 60, tier: 1 },
		{ out: "cow-feed", name: "Cow feed", from: "corn", need: 2, n: 2, s: 120, tier: 2 },
	];
	const XP = [0, 10, 30, 60, 100];
	const STATES = {
		empty: { label: "Empty trough", animals: [null, null, null], feed: 4 },
		short: { label: "Short of feed", animals: [null, null, null], feed: 0 },
		lastfeed: { label: "Last feed", animals: [null, null, null], feed: 1 },
		coming: { label: "Feed on its way", animals: [null, null, null], feed: 0, job: 46 },
		working: { label: "Some fed, eggs waiting", animals: [80, 150, null], feed: 3, products: 1 },
		full: { label: "Full", animals: [40, 95, 170], trough: 1, feed: 5 },
		upgrade: { label: "Can upgrade", level: 4, coins: 240, xp: 74, animals: [64, 110, 172], feed: 4 },
		nocoins: { label: "Short of coins", level: 4, coins: 28, xp: 74, animals: [64, 110, 172], feed: 4 },
		maxed: { label: "Fully upgraded", level: 5, coins: 410, xp: 138, cap: 3, animals: [22, 60, 95, 140, 176], trough: 2, feed: 6 },
		cows: { label: "Cow pen", kind: "cow", level: 4, coins: 96, xp: 81, tier: 2, animals: [130, null], feed: 3 },
		nomill: { label: "No feed mill yet", coins: 34, xp: 12, animals: [null, null, null], feed: 0, mill: false },
	};

	// ---------- state ----------
	const st = {};
	const load = (id, view) => {
		const x = STATES[id];
		Object.assign(st, {
			id, t: 0, kind: x.kind ?? "chicken", level: x.level ?? 2, coins: x.coins ?? 35, xp: x.xp ?? 16,
			pen: { animals: x.animals.map((s) => (s === null ? null : s)), trough: x.trough ?? 0, cap: x.cap ?? 1, products: x.products ?? 0 },
			store: { "chicken-feed": 0, "cow-feed": 0, egg: 2, milk: 0, wheat: 8, corn: 4 },
			mill: x.mill ?? true, tier: x.tier ?? 1, jobs: x.job ? [{ r: 0, start: x.job - 60, end: x.job }] : [],
			// A state starts on the closed map; "-open" opens the pen's panel, as a press would (states.json
			// presses it, so each state is reached as a player reaches it).
			open: view === "open" || view === "upgrades" || view === "ask" ? "pen" : view === "mill" ? "mill" : null,
			sub: view === "upgrades" || view === "ask", ask: view === "ask" && x.level ? "trough" : null,
			hover: null, pinned: view === "hover", presses: 0, frozen: document.body.dataset.solo !== undefined,
		});
		st.store[P().feed] = x.feed;
	};
	const P = () => PEN[st.kind];
	const feedIn = () => st.store[P().feed];
	const fed = () => st.pen.animals.filter((a) => a !== null);
	const hungry = () => st.pen.animals.length - fed().length;
	const eat = (at) => {
		st.pen.animals = st.pen.animals.map((a) => {
			if (a !== null || st.pen.trough === 0) return a;
			st.pen.trough--;
			return at + P().s;
		});
	};
	// One second at a time, so each animal produces, then eats the next portion if the trough has one.
	const advance = (secs) => {
		for (let k = 0; k < secs; k++) {
			st.t++;
			st.pen.animals = st.pen.animals.map((a) => {
				if (a === null || a > st.t) return a;
				st.pen.products++;
				return null;
			});
			eat(st.t);
		}
	};
	const refuseFeed = () => {
		const room = st.pen.cap - st.pen.trough;
		if (room <= 0) return { kind: "full", text: "The trough is full." };
		if (feedIn() === 0) return { kind: "goods", text: `Needs ${room} ${P().feedName} from the feed mill.` };
		return null;
	};
	const portion = () => Math.min(st.pen.cap - st.pen.trough, feedIn());
	const nextUp = (k) => P()[k][k === "trough" ? P().trough.filter((s) => s.cap <= st.pen.cap).length : st.pen.animals.length - P().base] ?? null;
	const refuseUp = (k) => {
		const n = nextUp(k);
		if (!n) return { kind: "max", text: "No more to buy." };
		if (n.level > st.level) return { kind: "locked", text: `Reach Level ${n.level} to unlock` };
		const short = n.price - st.coins;
		return short > 0 ? { kind: "coins", text: `Needs ${short} more ${short === 1 ? "coin" : "coins"}.` } : null;
	};
	const upName = (k) => (k === "trough" ? "Larger trough" : `Add a ${P().one}`);
	const upWhat = (k) => (k === "trough" ? `holds ${nextUp(k)?.cap} portions` : `makes ${st.pen.animals.length + 1} ${P().many}`);
	const hasUps = () => P().trough.length > 0;

	// ---------- words ----------
	const time = (s) => {
		const v = Math.max(0, Math.ceil(s));
		const m = Math.floor(v / 60);
		return m === 0 ? `${v} s` : `${m} min${v % 60 ? ` ${v % 60} s` : ""}`;
	};
	const count = (n) => `${n} ${n === 1 ? P().one : P().many}`;
	const nextAt = () => (fed().length ? Math.min(...fed()) : null);
	const nextLine = () => `Next ${P().pOne} in ${time(nextAt() - st.t)}`;
	const hungryLine = () => {
		const n = hungry();
		if (n === 0) return st.pen.animals.length === 1 ? "Fed" : `All ${st.pen.animals.length} ${P().many} are fed`;
		return n === 1 ? `1 ${P().one} is hungry` : `${n} ${P().many} are hungry`;
	};
	const line = () => (hungry() === 0 ? nextLine() : fed().length === 0 ? hungryLine() : `${hungry()} hungry, ${nextLine().replace("Next", "next")}`);
	// What the feed mill can do about it now.
	const millRecipe = () => RECIPES.find((r) => r.out === P().feed);
	const millSays = () => {
		const r = millRecipe();
		if (!st.mill) return { title: "Buy the feed mill", text: `It makes ${P().feedName}`, short: "Buy the mill" };
		const mine = st.jobs.filter((j) => RECIPES[j.r].out === r.out);
		const ready = mine.filter((j) => j.end <= st.t).length * r.n;
		if (ready) return { title: `${ready} ready at the feed mill`, text: "Collect it there, then feed", short: `${ready} ready` };
		const run = mine[0];
		if (run) return { title: `${r.n} ready in ${time(run.end - st.t)}`, text: "At the feed mill", short: time(run.end - st.t) };
		return { title: `Make ${P().feedName}`, text: `At the feed mill, from ${r.from}`, short: "Make feed" };
	};

	// ---------- pictures ----------
	const ringP = (a) => `${Math.round(Math.min(1, 1 - (a - st.t) / P().s) * 360)}deg`;
	const bang = '<span class="pip" aria-hidden="true">!</span>';
	const penRing = () => {
		const at = nextAt();
		return at === null ? `<img src="${src(P().feed)}" alt="">${bang}` : `<img src="${src(P().product)}" alt="">`;
	};
	const penDeg = () => (nextAt() === null ? "0deg" : ringP(nextAt()));
	const trough = (cls = "") => `<span class="trough ${cls} n${st.pen.cap}" role="img" aria-label="Trough: ${st.pen.trough} of ${st.pen.cap} portions">${Array.from({ length: st.pen.cap }, (_, i) => (i < st.pen.trough ? `<i><img src="${src(P().feed)}" alt=""></i>` : '<i class="none"></i>')).join("")}</span>`;
	const animalName = (a) => `${P().one[0].toUpperCase()}${P().one.slice(1)}: ${a === null ? "hungry" : `${P().doing}, ${time(a - st.t)} left`}`;
	const herd = () => st.pen.animals.map((a) => `<li class="ring${a === null ? " off" : ""}" style="--p:${a === null ? "0deg" : ringP(a)}" role="img" aria-label="${animalName(a)}"><img src="${src(P().one)}" alt="">${a === null ? bang : ""}</li>`).join("");

	// ---------- pour: drag the feed onto the pen (draft 3) ----------
	// Like planting's drag (#1091): press the feed and drag it; its picture follows the pointer
	// (#1158). Over the pen (a part on the map, or the pen's window in a panel) it feeds at once, then
	// again every 450 ms while held there, one sim `feed` each, so three hungry chickens on a
	// 1-portion trough take one hold, with no sim change. It stops by itself when the trough is full
	// or the barn runs out or every animal is fed, and says why once. A press without a drag is a
	// tap: one feed, which may also fill the trough ahead.
	const pourEvery = 450;
	const isPourTarget = (el) => el?.closest(".lot.pen, .yard, .pen-window") ?? null;
	const startPour = (scene, e, from) => {
		if (e.button !== 0) return;
		e.preventDefault();
		const [x0, y0] = [e.clientX, e.clientY];
		let carried = null;
		let timer = 0;
		let over = null;
		let said = false;
		const pour = () => {
			const no = refuseFeed();
			if (no || hungry() === 0) {
				clearInterval(timer);
				timer = 0;
				if (!said) refused(scene, no ? no.text : "Every chicken is fed.".replace("chicken", P().one));
				said = true;
				carried?.classList.add("spent");
				return;
			}
			st.frozen = false;
			st.presses++;
			feed(scene, carried ?? from);
			all();
		};
		const move = (ev) => {
			if (!carried && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
			if (!carried) {
				carried = document.createElement("img");
				carried.className = "carried";
				carried.src = src(P().feed);
				carried.alt = "";
				scene.querySelector(".fx").append(carried);
				scene.classList.add("pouring");
				// A drag closes the hover card: it would sit over the animals being fed (admin, 20 Dec).
				if (st.hover) {
					st.hover = null;
					draw(scene);
				}
			}
			const b = scene.getBoundingClientRect();
			const z = b.width / scene.offsetWidth || 1;
			carried.style.transform = `translate(${(ev.clientX - b.left) / z - 24}px,${(ev.clientY - b.top) / z - 40}px)`;
			const under = document.elementFromPoint(ev.clientX, ev.clientY);
			// G: the sack passed over a hungry animal feeds that one, as a sweep does.
			const hen = under?.closest(".herd-map .hen.hungry");
			if (hen && !said) {
				const done = feedOne(scene, [...scene.querySelectorAll(".herd-map .hen")].indexOf(hen), carried);
				if (done === null) said = true;
				if (done) {
					st.frozen = false;
					st.presses++;
					all();
				}
			}
			const now = hen ? null : isPourTarget(under);
			if (now === over) return;
			over = now;
			clearInterval(timer);
			timer = 0;
			scene.querySelectorAll(".drop-on").forEach((el) => el.classList.remove("drop-on"));
			if (!over) return;
			over.classList.add("drop-on");
			pour();
			if (!said) timer = setInterval(pour, pourEvery);
		};
		const up = () => {
			removeEventListener("pointermove", move);
			removeEventListener("pointerup", up);
			removeEventListener("pointercancel", up);
			clearInterval(timer);
			scene.querySelectorAll(".drop-on").forEach((el) => el.classList.remove("drop-on"));
			scene.classList.remove("pouring");
			if (carried) {
				carried.remove();
				st.swallowClick = true;
			}
		};
		addEventListener("pointermove", move);
		addEventListener("pointerup", up);
		addEventListener("pointercancel", up);
	};

	// ---------- G · the animals on the map (draft 3) ----------
	// Each animal stands in its pen (parts.js `animals`; #1238 decides the real count and places). A
	// hungry one thinks of its feed over its head; a fed one shows nothing until its product waits in
	// the pen's token. A tap on a hungry animal feeds it; a drag from one across the others feeds each
	// one it passes (Township, Hay Day). Short of feed, the thought shows the feed mill, and a tap goes
	// there. A press on the pen's parts opens F's small card: the flock, the chain, the upgrades.
	const drawHerd = (scene) => {
		const box = scene.querySelector(".herd-map");
		if (!["g", "h"].includes(scene.dataset.v)) return setHtml(box, "");
		const spots = M.animals(st.kind);
		const isShort = refuseFeed()?.kind === "goods";
		setHtml(box, st.pen.animals.map((a, i) => {
			const p = spots[i] ?? spots[spots.length - 1];
			const h = a === null;
			const label = `${P().one[0].toUpperCase()}${P().one.slice(1)} ${i + 1}: ${h ? (isShort ? `hungry, no ${P().feedName} left: go to the feed mill` : `hungry. Tap to feed, or drag across the ${P().many} to feed each`) : `${P().doing}, ${time(a - st.t)} left`}`;
			const think = h ? `<span class="think${isShort ? " quiet" : ""}"><img src="${src(P().feed)}" alt="">${isShort ? `<img class="mini" src="${src("feed-mill")}" alt="">` : ""}</span>` : "";
			return `<button class="hen${h ? " hungry" : ""}" ${h ? (isShort ? 'data-act="goto"' : `data-act="feed-one" data-i="${i}" data-sweep`) : 'data-act="pen"'} aria-label="${label}" style="left:${p.x - p.w / 2}px;top:${p.y - p.w}px;width:${p.w}px;height:${p.w}px;z-index:${Math.floor(p.depth)}"><img src="${src(P().one)}" alt="">${think}</button>`;
		}).join(""));
	};
	const feedOne = (scene, i, from) => {
		if (st.pen.animals[i] !== null) return false;
		const no = refuseFeed();
		if (no) {
			refused(scene, no.text);
			return null;
		}
		// The sim's `feed`: one trough-full, and an idle animal eats it at once; here the one fed is
		// the one under the pointer.
		st.store[P().feed] -= 1;
		st.pen.animals[i] = st.t + P().s;
		const hen = scene.querySelectorAll(".herd-map .hen")[i];
		fly(scene, from, hen, P().feed, 1, () => squash(hen?.querySelector("img")));
		return true;
	};
	const startSweep = (scene, e, from) => {
		if (e.button !== 0) return;
		e.preventDefault();
		const [x0, y0] = [e.clientX, e.clientY];
		let carried = null;
		let stopped = false;
		const move = (ev) => {
			if (!carried && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
			if (!carried) {
				carried = document.createElement("img");
				carried.className = "carried";
				carried.src = src(P().feed);
				carried.alt = "";
				scene.querySelector(".fx").append(carried);
				scene.classList.add("pouring");
				// A drag closes the hover card: it would sit over the animals being fed (admin, 20 Dec).
				if (st.hover) {
					st.hover = null;
					draw(scene);
				}
			}
			const b = scene.getBoundingClientRect();
			const z = b.width / scene.offsetWidth || 1;
			carried.style.transform = `translate(${(ev.clientX - b.left) / z - 24}px,${(ev.clientY - b.top) / z - 40}px)`;
			const hen = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".herd-map .hen.hungry");
			if (!hen || stopped) return;
			const i = [...scene.querySelectorAll(".herd-map .hen")].indexOf(hen);
			const done = feedOne(scene, i, carried);
			if (done === null) {
				stopped = true;
				carried.classList.add("spent");
			}
			st.frozen = false;
			if (done) st.presses++;
			all();
		};
		const up = () => {
			removeEventListener("pointermove", move);
			removeEventListener("pointerup", up);
			removeEventListener("pointercancel", up);
			scene.classList.remove("pouring");
			if (carried) {
				carried.remove();
				st.swallowClick = true;
			}
		};
		addEventListener("pointermove", move);
		addEventListener("pointerup", up);
		addEventListener("pointercancel", up);
	};

	// ---------- actions on a pen ----------
	const feed = (scene, from) => {
		const no = refuseFeed();
		if (no) return refused(scene, no.text);
		const n = portion();
		st.store[P().feed] -= n;
		st.pen.trough += n;
		const was = hungry();
		eat(st.t);
		const target = scene.querySelector(".layer .trough") ?? scene.querySelector(".lot.pen .spr");
		const good = P().feed;
		fly(scene, from, target, good, n, () => squash(scene.querySelector(".lot.pen .spr")));
		if (was > hungry()) squash(scene.querySelector(".yard .animal"));
		return null;
	};
	const buy = () => {
		const k = st.ask;
		if (!k || refuseUp(k)) return;
		const n = nextUp(k);
		st.coins -= n.price;
		if (k === "trough") st.pen.cap = n.cap;
		else {
			st.pen.animals.push(null);
			eat(st.t);
		}
	};
	const collect = (scene, el, lot) => {
		const tile = scene.querySelector(".storage .tile");
		if (lot === "pen") {
			const n = st.pen.products;
			st.pen.products = 0;
			st.store[P().product] += n;
			st.xp += n * P().xp;
			fly(scene, el, tile, P().product, n, () => rise(scene, tile, `+${n}<img src="${src(P().product)}" alt="">`));
		} else {
			const j = st.jobs.find((x) => x.end <= st.t);
			const r = RECIPES[j.r];
			st.jobs = st.jobs.filter((x) => x !== j);
			st.store[r.out] += r.n;
			st.xp += 1;
			fly(scene, el, tile, r.out, r.n, () => rise(scene, tile, `+${r.n}<img src="${src(r.out)}" alt="">`));
		}
	};
	const start = (scene, el, i) => {
		const r = RECIPES[i];
		const slots = st.tier === 1 ? 2 : 3;
		if (st.jobs.length >= slots) return refused(scene, "The queue is full.");
		const short = r.need - st.store[r.from];
		if (short > 0) return refused(scene, `Needs ${short} ${r.from} from a plot.`);
		st.store[r.from] -= r.need;
		const from = Math.max(st.t, st.jobs.at(-1)?.end ?? 0);
		st.jobs.push({ r: i, start: from, end: from + Math.floor(r.s * (st.tier === 1 ? 1 : 0.8)) });
		const mill = scene.querySelector(".lot.mill .spr");
		fly(scene, el, mill, r.out, 1, () => {
			squash(mill);
			rise(scene, mill, `+1<img src="${src(r.out)}" alt="">queued`);
		});
		return null;
	};

	// ---------- motion ----------
	const rel = (scene, el) => {
		const b = scene.getBoundingClientRect();
		const z = b.width / scene.offsetWidth || 1;
		const r = el.getBoundingClientRect();
		return { x: (r.left - b.left) / z, y: (r.top - b.top) / z, w: r.width / z, h: r.height / z };
	};
	const squash = (el) => el?.animate([{ scale: "1 1" }, { scale: "1.04 .95" }, { scale: ".98 1.03" }, { scale: "1 1" }], { duration: 320, easing: "ease-out" });
	const fly = (scene, from, to, good, n, then) => {
		const f = rel(scene, from);
		const t = rel(scene, to);
		const [x0, y0, x1, y1] = [f.x + f.w / 2 - 18, f.y + f.h / 2 - 18, t.x + t.w / 2 - 18, t.y + t.h / 2 - 18];
		for (let k = 0; k < Math.min(n, 4); k++) {
			const img = document.createElement("img");
			img.src = src(good);
			img.style.width = "36px";
			scene.querySelector(".fx").append(img);
			img.animate([{ transform: `translate(${x0}px,${y0}px)` }, { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 50}px) scale(1.1)`, offset: 0.45 }, { transform: `translate(${x1}px,${y1}px) scale(.6)`, opacity: 0.7 }], { duration: 650, delay: k * 110, easing: "cubic-bezier(.3,.1,.3,1)", fill: "both" }).finished.then(() => {
				img.remove();
				if (k === 0) then?.();
			});
		}
	};
	const float = (scene, el, html, cls, x, y, ms) => {
		const s = document.createElement("span");
		s.className = cls;
		s.innerHTML = html;
		scene.querySelector(".fx").append(s);
		const left = Math.max(8, Math.min(x - s.offsetWidth / 2, scene.offsetWidth - s.offsetWidth - 8));
		s.style.transform = `translate(${left}px,${y}px)`;
		s.animate([{ opacity: 0, translate: "0 6px" }, { opacity: 1, translate: "0 0", offset: 0.15 }, { opacity: 1, translate: "0 -10px", offset: 0.8 }, { opacity: 0, translate: "0 -16px" }], { duration: ms, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" }).finished.then(() => s.remove());
	};
	const rise = (scene, el, html) => {
		const r = rel(scene, el);
		float(scene, el, html, "rising", r.x + r.w / 2, r.y + r.h * 0.4, 1200);
	};
	// A refused press: the reason rises beside the building on a linen plate, as on #1055.
	const refused = (scene, text) => {
		const r = rel(scene, scene.querySelector(st.open === "mill" ? ".lot.mill .spr" : ".lot.pen .spr"));
		float(scene, null, ic.alert + text, "rising danger", r.x + r.w / 2, r.y + r.h * 0.45, 2500);
	};

	// ---------- the map ----------
	const scenes = () => [...document.querySelectorAll("#stage .scene")];
	const isPhone = (scene) => scene.offsetWidth < 700 && scene.closest(".phone") !== null;
	const M = globalThis.MAP;
	const cam = (scene) => M.cameras[scene.closest(".phone") ? "phone" : "desktop"];
	// The pen's picture: its parts and decorations, each where the game draws it (#952), in depth
	// order. Only a part takes a press (#952, ADR-0010 "Hit areas" rule 5); a decoration takes none.
	const drawPen = (pen) => {
		if (pen.dataset.kind === st.kind) return;
		pen.dataset.kind = st.kind;
		const { box, parts } = M.layout(st.kind);
		Object.assign(pen.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
		pen.querySelector(".spr").innerHTML = parts.map((p) => `<img class="${p.isDecor ? "decor" : "part"}" data-name="${p.name}" src="${p.src}" alt="" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px${p.flip ? ";scale:-1 1" : ""}">`).join("");
	};
	// The camera, as the game's (view.ts): it starts at the starting view; a drag pans it; the tray's
	// buttons zoom by 1.25 about the middle of the map's box, within 0.6 to 3; Recentre goes back.
	const views = new WeakMap();
	const view = (scene) => views.get(scene) ?? { ...cam(scene) };
	const applyView = (scene) => {
		const v = view(scene);
		scene.style.setProperty("--s", String(v.s));
		const ground = scene.querySelector(".ground");
		if (ground) ground.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.s})`;
		if (ground) place(scene);
	};
	const zoom = (scene, factor) => {
		const v = view(scene);
		const { mx, my } = cam(scene);
		const s = Math.min(3, Math.max(0.6, v.s * factor));
		const k = s / v.s;
		views.set(scene, { s, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k });
		applyView(scene);
	};
	// B on desktop: opening the pen glides the map up, so its bubbles end inside the map's box
	// (84 px from the top, 88 px from the bottom, hud/index.tsx) with 16 px to spare. Never past the
	// point where the pen's top would go under the HUD. Not decided in the game: #1056 asks.
	const fitBubbles = (scene, isAtOnce = false) => {
		const bub = scene.querySelector(".layer .bub");
		if (!bub || isPhone(scene)) return;
		const b = rel(scene, bub);
		const pen = rel(scene, scene.querySelector(".lot.pen .spr"));
		const over = b.y + b.h - (scene.offsetHeight - 88 - 16);
		const room = pen.y - (84 + 16);
		const dy = -Math.max(0, Math.min(over, room));
		if (dy === 0) return;
		const from = view(scene);
		const ms = isAtOnce || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 360;
		const t0 = performance.now();
		const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
		const step = (now) => {
			const t = ms ? Math.min(1, (now - t0) / ms) : 1;
			views.set(scene, { ...from, y: from.y + dy * ease(t) });
			applyView(scene);
			if (t < 1) requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
	};
	// Where a world point lands on screen, at the camera now.
	const onScreen = (scene, x, y) => ({ x: view(scene).x + x * view(scene).s, y: view(scene).y + y * view(scene).s });
	// A drag on the map pans it, past 4 px from the press (view.ts `dragThreshold`); the click that ends a drag does nothing.
	const drag = (scene) => {
		let from = null;
		let moved = false;
		scene.addEventListener("pointerdown", (e) => {
			if (e.button !== 0 || e.target.closest("[data-act], .hud, .tray, .layer > *")) return;
			from = { px: e.clientX, py: e.clientY, ...view(scene) };
			moved = false;
		});
		scene.addEventListener("pointermove", (e) => {
			if (!from) return;
			const [dx, dy] = [e.clientX - from.px, e.clientY - from.py];
			if (!moved && Math.hypot(dx, dy) < 4) return;
			if (!moved) scene.setPointerCapture(e.pointerId);
			moved = true;
			scene.classList.add("dragging");
			views.set(scene, { s: from.s, x: from.x + dx, y: from.y + dy });
			applyView(scene);
		});
		const end = () => {
			from = null;
			scene.classList.remove("dragging");
		};
		scene.addEventListener("pointerup", end);
		scene.addEventListener("pointercancel", end);
		scene.addEventListener("click", (e) => {
			if (!moved) return;
			moved = false;
			e.stopImmediatePropagation();
		}, true);
	};
	const build = (scene) => {
		scene.style.setProperty("--s", String(view(scene).s));
		scene.innerHTML = `
			<div class="ground" style="transform:translate(${view(scene).x}px,${view(scene).y}px) scale(${view(scene).s})">
				${M.plots.map((p, i) => `<img class="deco" style="left:${p.x - 48}px;top:${p.y - 80}px" src="${src(i % 2 ? "wheat-2" : "wheat-3")}" alt="">`).join("")}
				<button class="lot mill" data-act="mill" style="left:${M.mill.x}px;top:${M.mill.y}px;width:${M.mill.w}px;height:${M.mill.h}px"><img class="spr" src="${src("feed-mill")}" alt=""><span class="slot"></span><span class="name">Feed mill</span></button>
				<button class="lot pen" data-act="pen" aria-haspopup="dialog"><span class="spr"></span><span class="ring"></span><span class="name"></span></button>
				<div class="token-slot" data-of="pen"></div><div class="token-slot" data-of="mill"></div><div class="cue-slot"></div><div class="herd-map"></div>
			</div>
			<div class="hud" aria-label="Farm status">
				<div class="top"><button class="me" aria-label=""><span class="who"><span class="face">P</span><span class="lvl"></span></span><span class="me-plate"><span class="me-line"><b>Poppy</b><span class="xp-num"></span></span><span class="track"><span class="fill"></span></span></span></button>
				<p class="tally coins"><span class="hud-piece">${coin("lg")}</span><span class="hud-pill"></span></p></div>
				<div class="tiles"><button class="icon-btn info-btn" aria-label="About this game">${ic.info}</button><button class="tile-btn" aria-label="Orders, 2 to deliver"><span class="tile"><img src="${src("order-board")}" alt=""></span><span class="badge attention">2</span></button><button class="tile-btn storage" aria-label="Storage"><span class="tile"><img src="${src("barn")}" alt=""></span></button></div>
			</div>
			${scene.closest(".phone") ? "" : `<span class="tray corner"><button class="icon-btn" data-act="zoom-in" aria-label="Zoom in">${ic.plus}</button><button class="icon-btn" data-act="zoom-out" aria-label="Zoom out">${ic.zoomOut}</button><button class="icon-btn" data-act="recentre" aria-label="Recentre">${ic.locate}</button></span>`}
			<div class="layer"></div><div class="fx"></div><div class="tooltip" role="tooltip"></div>`;
		drag(scene);
		// A card over the pen follows the camera's glide to its end.
		scene.querySelector(".ground").addEventListener("transitionend", () => place(scene));
		scene.addEventListener("pointerdown", (e) => {
			const t = e.target.closest("[data-pour]");
			if (t && t.getAttribute("aria-disabled") !== "true") startPour(scene, e, t);
			const h = e.target.closest("[data-sweep]");
			if (h) startSweep(scene, e, h);
		});
		scene.addEventListener("click", onClick);
		scene.addEventListener("pointermove", onMove);
		scene.addEventListener("pointerleave", () => hoverOff(scene));
		for (const type of ["pointerover", "focusin"]) scene.addEventListener(type, (e) => tip(scene, e.target.closest("[data-tip]")));
		scene.addEventListener("focusout", () => tip(scene, null));
	};

	const setHtml = (el, html) => {
		if (el.dataset.html === html) return;
		const t = document.createElement("template");
		t.innerHTML = html;
		sync(el, t.content);
		el.dataset.html = html;
	};
	// Patches in place, so focus, scroll and entrances survive the clock's redraw.
	const sync = (a, b) => {
		const an = [...a.childNodes];
		const bn = [...b.childNodes];
		bn.forEach((n, i) => {
			const o = an[i];
			if (!o) a.append(n.cloneNode(true));
			else if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName || (n.nodeType === 1 && o.classList[0] !== n.classList[0])) o.replaceWith(n.cloneNode(true));
			else if (n.nodeType === 3) {
				if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue;
			} else {
				for (const { name } of [...o.attributes]) if (!n.hasAttribute(name) && !(name === "style" && o.dataset.placed)) o.removeAttribute(name);
				for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
				sync(o, n);
			}
		});
		for (const o of an.slice(bn.length)) o.remove();
	};

	const draw = (scene) => {
		const q = (s) => scene.querySelector(s);
		const pen = q(".lot.pen");
		drawPen(pen);
		pen.querySelector(".name").textContent = P().name;
		pen.setAttribute("aria-label", `${P().name}: ${line()}`);
		pen.classList.toggle("open", st.open === "pen");
		pen.classList.toggle("working", fed().length > 0);
		pen.classList.toggle("hovering", st.hover === scene && st.open === null);
		const ring = pen.querySelector(".ring");
		ring.style.setProperty("--p", penDeg());
		setHtml(ring, scene.dataset.v === "h" ? eggBadge() : penRing());
		// H: the badge is the egg on its way, as a facility's good being made; with none on the way it
		// keeps its place (the hover card grows from it) but isn't shown.
		ring.classList.toggle("idle", scene.dataset.v === "h" && nextAt() === null);
		const mill = q(".lot.mill");
		const run = st.jobs.find((j) => j.end > st.t);
		mill.setAttribute("aria-label", st.mill ? `Feed mill: ${run ? "working" : "idle"}` : "Feed mill, for sale for 30 coins");
		mill.classList.toggle("sale", !st.mill);
		mill.classList.toggle("open", st.open === "mill");
		mill.classList.toggle("working", run !== undefined);
		setHtml(mill.querySelector(".slot"), !st.mill ? `<span class="badge price-tag">${coin()}30</span>` : run ? `<span class="ring" style="--p:${Math.round((1 - (run.end - st.t) / (run.end - run.start)) * 360)}deg"><img src="${src(RECIPES[run.r].out)}" alt=""></span>` : "");
		const done = st.jobs.filter((j) => j.end <= st.t);
		token(scene, "pen", st.pen.products, P().product);
		drawHerd(scene);
		const cue = q(".cue-slot");
		setHtml(cue, ["f", "g", "h"].includes(scene.dataset.v) ? cueF() : "");
		const tr = pen.querySelector('img[data-name="feed_trough_1"]');
		if (tr) {
			cue.style.left = `${pen.offsetLeft + tr.offsetLeft + tr.offsetWidth / 2}px`;
			cue.style.top = `${pen.offsetTop + tr.offsetTop + tr.offsetHeight * 0.3}px`;
		}
		token(scene, "mill", done.length ? RECIPES[done[0].r].n : 0, done.length ? RECIPES[done[0].r].out : "");
		q(".tally .hud-pill").textContent = st.coins.toLocaleString("en");
		q(".lvl").textContent = String(st.level);
		const top = st.level === 5;
		const [lo, hi] = [XP[st.level - 1], XP[st.level] ?? 0];
		const gained = Math.min(st.xp - lo, hi - lo);
		q(".me .xp-num").textContent = top ? `${st.xp} XP` : `${gained} / ${hi - lo} XP`;
		q(".me .fill").style.width = top ? "100%" : `${(gained / (hi - lo)) * 100}%`;
		q(".me").setAttribute("aria-label", `Poppy, Level ${st.level}, ${top ? "the top Level" : `${hi - lo - gained} XP to Level ${st.level + 1}`}`);
		// Going to the mill moves the camera to it, so it stands clear of its panel.
		// On a phone the pen starts half off the left edge and the mill off screen (the game's starting
		// view), so opening either brings it to the top middle, clear of the sheet.
		// On desktop, going to the mill pans to it too (admin, 18 Dec): the mill starts off the left edge.
		const focus = st.open === null || (!isPhone(scene) && st.open !== "mill") ? null : st.open === "mill" ? { x: M.mill.x + M.mill.w / 2, y: M.mill.y + M.mill.h / 2 } : { x: pen.offsetLeft + pen.offsetWidth / 2, y: pen.offsetTop + pen.offsetHeight / 2 };
		const at = focus && onScreen(scene, focus.x, focus.y);
		// D and F open their card over the pen, so on a phone the pen goes lower, leaving room above it.
		const focusY = st.open === "pen" && ["d", "f", "g"].includes(scene.dataset.v) ? 470 : 240;
		// Desktop: the middle of the map left of the 400 px panel.
		const [fx, fy] = isPhone(scene) ? [180, focusY] : [(scene.offsetWidth - 416) / 2, scene.offsetHeight / 2];
		q(".ground").style.translate = at ? `${fx - at.x}px ${fy - at.y}px` : "0 0";
		const v = scene.dataset.v;
		const html = st.open === "mill" ? millPanel() : st.open === "pen" ? { a: panelA, b: bubblesB, c: trailC, d: stripD, e: panelE, f: cardF, g: cardF, h: panelH }[v]() : st.hover === scene && !isPhone(scene) ? (v === "h" ? hoverH() : hoverCard()) : "";
		const was = q(".hpop");
		setHtml(q(".layer"), html);
		place(scene);
		const now = q(".hpop");
		if (now && !was) grow(now);
	};
	const token = (scene, lot, n, good) => {
		const slot = scene.querySelector(`.token-slot[data-of="${lot}"]`);
		setHtml(slot, n === 0 ? "" : `<button class="goods-token" data-act="collect" data-lot="${lot}" aria-label="Collect ${n} ${good.replace("-", " ")}">${`<img src="${src(good)}" alt="">`.repeat(Math.min(n, 3))}${n > 1 ? `<b>×${n}</b>` : ""}</button>`);
		const at = scene.querySelector(`.lot.${lot}`);
		slot.style.left = `${at.offsetLeft + at.offsetWidth / 2}px`;
		slot.style.top = `${at.offsetTop + (lot === "pen" ? at.offsetHeight * 0.3 : 0)}px`;
	};
	const place = (scene) => {
		const pen = scene.querySelector(".lot.pen");
		const b = scene.querySelector(".layer .bub");
		if (b?.classList.contains("above")) {
			// Over the pen, as the plot popover (#1091): above it, or below it where the HUD is in the way.
			const r = rel(scene, pen.querySelector(".spr"));
			b.dataset.placed = "1";
			const top = r.y - b.offsetHeight - 10;
			b.style.left = `${Math.max(8, Math.min(r.x + r.w / 2 - b.offsetWidth / 2, scene.offsetWidth - b.offsetWidth - 8))}px`;
			b.style.top = `${top >= 84 ? top : r.y + r.h + 10}px`;
		} else if (b) {
			const tag = rel(scene, pen.querySelector(".name"));
			b.dataset.placed = "1";
			b.style.left = `${Math.max(8, Math.min(tag.x + tag.w / 2 - b.offsetWidth / 2, scene.offsetWidth - b.offsetWidth - 8))}px`;
			b.style.top = `${tag.y + tag.h + 10}px`;
		}
		const h = scene.querySelector(".layer .hpop");
		if (h) {
			const r = rel(scene, pen.querySelector(".ring"));
			h.dataset.placed = "1";
			h.style.left = `${r.x - 8}px`;
			h.style.top = `${r.y - 8}px`;
		}
	};
	const grow = (pop) => {
		const [w, h] = [pop.offsetWidth, pop.offsetHeight];
		pop.animate([{ clipPath: `inset(8px ${w - 56}px ${h - 56}px 8px round 24px)` }, { clipPath: "inset(0 0 0 0 round 24px)" }], { duration: 260, easing: "cubic-bezier(.3,0,.15,1)" });
	};
	let tipTimer = 0;
	const tip = (scene, el, ms = 0) => {
		const t = scene.querySelector(".tooltip");
		clearTimeout(tipTimer);
		t.classList.toggle("on", el !== null);
		if (!el) return;
		t.textContent = el.dataset.tip;
		// The chain's tooltips are its labels, not help text: bigger and bolder (admin, 18 Dec).
		t.classList.toggle("label", el.closest(".chain") !== null);
		const r = rel(scene, el);
		t.style.left = `${Math.max(8, Math.min(r.x + r.w / 2 - t.offsetWidth / 2, scene.offsetWidth - t.offsetWidth - 8))}px`;
		t.style.top = `${r.y - t.offsetHeight - 8}px`;
		if (ms) tipTimer = setTimeout(() => tip(scene, null), ms);
	};

	// ---------- shared parts ----------
	const hoverCard = () => `<div class="hpop" role="group" aria-label="${P().name}"><div class="hp-head"><span class="ring" style="--p:${penDeg()}">${penRing()}</span><div><b>${P().name}</b><p class="small">${line()}</p></div></div><ul class="hp-body" style="padding:0;margin-block:0;list-style:none">${herd()}<li>${trough()}</li></ul></div>`;
	// The pen in small: its parts as they stand on the map, scaled into a square (admin, 18 Dec). The
	// game has no single pen picture, so this stands where a facility's heading shows its building.
	const penMini = (w, h = w) => {
		const { box, parts } = M.layout(st.kind);
		const k = Math.min(w / box.w, h / box.h);
		const [dx, dy] = [(w - box.w * k) / 2, (h - box.h * k) / 2];
		return `<span class="pen-mini" style="width:${w}px;height:${h}px">${parts.filter((q) => !q.isDecor).map((q) => `<img src="${q.src}" alt="" style="left:${(dx + q.x * k).toFixed(1)}px;top:${(dy + q.y * k).toFixed(1)}px;width:${(q.w * k).toFixed(1)}px;height:${(q.h * k).toFixed(1)}px${q.flip ? ";scale:-1 1" : ""}">`).join("")}</span>`;
	};
	const head = (name, sprite, sub) => `<div class="dock-head">${sprite === P().sprite ? penMini(56, 40) : `<img src="${src(sprite)}" alt="">`}<div><h3>${name}</h3><p class="small">${sub}</p></div><button class="icon-btn" data-act="close" aria-label="Close ${name}">${ic.x}</button></div>`;
	const feedBtn = () => {
		const no = refuseFeed();
		const n = no ? st.pen.cap - st.pen.trough : portion();
		return `<button class="btn primary wide" data-act="feed"${no ? ' aria-disabled="true"' : ""}>Feed${no?.kind === "full" ? "" : `<span class="sep"></span><span class="uses"><img src="${src(P().feed)}" alt="${P().feedName}">${n}</span>`}</button>`;
	};
	const barnLine = () => `${feedIn()} ${P().feedName} in the barn`;
	const upAt = (k) => {
		const no = refuseUp(k);
		if (no?.kind === "max") return `${ic.check}Maxed`;
		if (no?.kind === "locked") return `${ic.lock}Level ${nextUp(k).level}`;
		return `${coin()}<b>${nextUp(k).price}</b>`;
	};
	const upPic = (k) => (k === "trough" ? troughPic() : `<img src="${src(P().one)}" alt="">`);
	const upAttrs = (k) => {
		const no = refuseUp(k);
		return no ? `data-act="tip" data-tip="${no.text}" aria-disabled="true" aria-label="${upName(k)}. ${no.text}"` : `data-act="ask" data-k="${k}" data-tip="${upName(k)}, ${upWhat(k)}" aria-label="${upName(k)}, ${upWhat(k)}, ${nextUp(k).price} coins"`;
	};
	const yesNo = () => `<button class="yn no" data-act="cancel" aria-label="Cancel">${ic.x}</button><button class="yn" data-act="buy" aria-label="Buy for ${nextUp(st.ask).price} coins">${ic.check}</button>`;

	// ---------- the chain: a small row, crop → feed mill → feed → trough → animals (draft 3) ----------
	// C's trail, cut down to one quiet line for the foot of a panel. Each stop shows its count; the
	// one that holds things up gets the warning ring and a word, never red (the One Red Rule: the
	// panel's red is its next action). A press on the mill or the crop goes there.
	// The trough's own prop picture (admin, 18 Dec), where the art is present; a drawn trough without it.
	const troughPic = () => (S["props/feed_trough_1"] ? `<img class="prop" src="${S["props/feed_trough_1"].src}" alt="Trough">` : '<span class="minitrough" role="img" aria-label="Trough"></span>');
	const chain = () => {
		// Wheat > feed mill > feed (admin, 18 Dec), each a bubble with its count and a short label. The
		// last stop is the feed in the barn, not the trough: the trough is the trough upgrade's picture.
		const r = RECIPES.find((x) => x.out === P().feed);
		const run = st.jobs.find((j) => j.end > st.t && RECIPES[j.r].out === P().feed);
		const stuck = feedIn() > 0 ? (hungry() > 0 && st.pen.trough === 0 ? "trough" : null) : run ? null : !st.mill ? "mill" : st.store[r.from] < r.need ? "crop" : "mill";
		// Each stop's words live in its tooltip, on hover or focus; a tap on a stop without its own action
		// shows it for a moment, for touch (admin, 18 Dec).
		const stop = (k, pic, n, word, act = "") => `<li class="${stuck === k ? "held" : ""}"><button class="stop" data-tip="${word}" ${act || `data-act="tip" aria-label="${word}"`}>${pic}${n === "" ? "" : `<b class="num">${n}</b>`}</button></li>`;
		const arrow = `<li class="to" aria-hidden="true">${ic.next}</li>`;
		const millWord = !st.mill ? "Buy the mill" : run ? `Ready in ${time(run.end - st.t)}` : stuck === "mill" ? "Make feed" : "Feed mill";
		return `<ol class="chain by" aria-label="Where ${P().feedName} comes from">
			${stop("crop", `<img src="${src(r.from)}" alt="${r.from}">`, st.store[r.from], stuck === "crop" ? `Need ${r.need}` : `${r.from[0].toUpperCase()}${r.from.slice(1)}`)}${arrow}
			${stop("mill", `<img src="${src("feed-mill")}" alt="">`, "", millWord, `data-act="goto" aria-label="Feed mill: ${millWord}. Go to the feed mill"`)}${arrow}
			${stop("trough", `<img src="${src(P().feed)}" alt="">`, feedIn(), stuck === "trough" ? "Feed!" : `${P().feedName[0].toUpperCase()}${P().feedName.slice(1)}`)}
		</ol>`;
	};

	// ---------- draft 3: shared pieces ----------
	// Hunger is calm (the critique: no red "!" on animals): a hungry animal is pale and thinks of its feed;
	// a fed one has a ring filling round its product.
	const flock = (cls = "") => `<ul class="flock-row ${cls}">${st.pen.animals.map((a) => `<li role="img" aria-label="${animalName(a)}"><span class="animal${a === null ? " hungry" : ""}"><img class="body" src="${src(P().one)}" alt="">${a === null ? `<span class="want"><img src="${src(P().feed)}" alt=""></span>` : `<span class="ring" style="--p:${ringP(a)}"><img src="${src(P().product)}" alt=""></span>`}</span></li>`).join("")}</ul>`;
	const canFeed = () => !refuseFeed() && hungry() > 0;
	const short = () => refuseFeed()?.kind === "goods" && hungry() > 0;
	const sackLabel = () => `Feed the ${P().many}: ${barnLine()}. Tap to feed, or drag it onto the pen to keep feeding.`;
	const upRow = () => (hasUps() ? (["trough", "animals"].every((k) => !nextUp(k)) ? `<p class="small maxed">${ic.check}Fully upgraded</p>` : `<div class="ups">${["trough", "animals"].map((k) => `<button class="btn up" ${upAttrs(k)}><span class="pic">${upPic(k)}</span><span>${upName(k)}</span><span class="at">${upAt(k)}</span></button>`).join("")}</div>`) : "");
	const askRow = () => st.ask && `<div class="asking-line"><p><b>${upName(st.ask)}</b>, ${upWhat(st.ask)}? <span class="price">${coin()}${nextUp(st.ask).price}</span></p><div class="cf-btns"><button class="btn" data-act="cancel">Cancel</button><button class="btn primary" data-act="buy">Buy</button></div></div>`;
	const millGo = () => `<button class="btn ${short() ? "primary" : ""} wide" data-act="goto"><img class="ico" src="${src("feed-mill")}" alt="">${millSays().title}${ic.next}</button>`;

	// ---------- D · the feed strip: planting's twin ----------
	// A tap on the pen opens a strip over it, as an empty plot's crop strip (#1091): the flock and its
	// trough on a small card, and one feed bubble. A tap on the bubble feeds; a drag from it onto the
	// pen pours. Short of feed, the bubble fades and the reason line names the mill, as the crop
	// strip's "1 coin short" line does. "More" turns the card over: the chain and the upgrades.
	const stripD = () => {
		const no = refuseFeed();
		const bub = (attrs, pic, text, cls = "") => `<button class="bubble-btn ${cls}" ${attrs}><span class="bubble">${pic}</span><span class="line">${text}</span></button>`;
		if (st.sub || st.ask) return `<div class="bub above strip-d" role="dialog" aria-label="${P().name}"><div class="plate more"><p class="say">${P().name}</p>${chain()}${askRow() || upRow()}<button class="btn wide" data-act="sub">Back</button></div></div>`;
		const feedB = bub(`data-act="feed" data-pour ${no ? `aria-disabled="true"` : ""} aria-label="${no ? `Feed. ${no.text}` : sackLabel()}"`, `<img src="${src(P().feed)}" alt="">`, `${feedIn()} in barn`, canFeed() ? "next" : "");
		const millB = short() ? bub(`data-act="goto" aria-label="${millSays().title}"`, `<img src="${src("feed-mill")}" alt="">`, "Feed mill") : "";
		const reason = short() ? `<p class="reason-line">No ${P().feedName} left: make some at the feed mill.</p>` : no?.kind === "full" && hungry() === 0 ? "" : "";
		return `<div class="bub above strip-d" role="dialog" aria-label="${P().name}"><div class="plate"><p class="say">${line()}</p>${flock("sm")}</div><div class="bubbles">${feedB}${millB}${bub('data-act="sub" aria-label="Where feed comes from, and upgrades"', ic.up, "More")}</div>${reason}</div>`;
	};

	// ---------- E · the pen panel: drag the sack in ----------
	// The facility's docked panel. Its hero is the window into the pen; the feed sack waits at the
	// window's edge, on the barn's shelf. Drag it into the pen to pour, or tap it to feed once. The
	// sack carries the panel's one red while feeding is the next step; short of feed, the red moves to
	// the feed mill. The chain and the upgrades sit quietly at the foot.
	const panelE = () => {
		const no = refuseFeed();
		const sack = `<button class="sack${canFeed() ? " next" : ""}" data-act="feed" data-pour ${no ? 'aria-disabled="true"' : ""} aria-label="${no ? `Feed. ${no.text}` : sackLabel()}"><img src="${src(P().feed)}" alt=""><b class="num">${feedIn()}</b></button>`;
		const win = `<div class="yard pen-window" data-n="${st.pen.animals.length}"><span class="fence"></span>${flock()}${trough()}${sack}</div>`;
		const say = short() ? `<p class="reason-line">No ${P().feedName} left.</p>${millGo()}` : canFeed() ? `<p class="small hint">Drag the sack into the pen, or tap it.</p>` : `<p class="small hint">${no ? no.text : ""} ${barnLine()}.</p>`;
		return `<section class="dock" role="dialog" aria-label="${P().name}">${head(P().name, P().sprite, line())}<div class="dock-body">${win}${say}</div><div class="dock-foot quiet">${chain()}${askRow() || upRow()}</div></section>`;
	};

	// ---------- F · feed on the map ----------
	// No panel to feed: a hungry pen thinks of its feed over its trough, on the map. A tap on that
	// thought feeds; a drag from it onto the pen pours. Short of feed, the thought shows the feed mill
	// and a tap goes there. A press on the pen itself opens a small card: the flock, the chain, the
	// upgrades. The two-minute player feeds every pen without opening anything.
	const cueF = () => {
		if (hungry() === 0) return "";
		if (short()) return `<button class="cue quiet" data-act="goto" aria-label="${P().name}: ${hungryLine()}. No ${P().feedName} left: go to the feed mill."><img src="${src(P().feed)}" alt=""><img class="mini" src="${src("feed-mill")}" alt=""></button>`;
		if (refuseFeed()) return "";
		return `<button class="cue" data-act="feed" data-pour aria-label="${P().name}: ${hungryLine()}. ${sackLabel()}"><img src="${src(P().feed)}" alt=""><b class="num">${feedIn()}</b></button>`;
	};
	const cardF = () => `<div class="bub above card-f" role="dialog" aria-label="${P().name}"><div class="plate"><div class="cf-head"><p class="say">${line()}</p><button class="icon-btn sm" data-act="close" aria-label="Close ${P().name}">${ic.x}</button></div>${flock("sm")}${chain()}${askRow() || upRow()}</div></div>`;

	// ---------- H · the combination (draft 3, round 3) ----------
	// The map is G and F: the animals stand in the pen, each hungry one thinks of its feed, and the
	// feed sack waits over the trough; tap or drag across them, or hold over the pen. The pen's badge is
	// the egg on its way with its ring, as a facility's (#1055); hovering grows the card's head out of
	// it: the egg, the pen's name and when the next one is laid. No queue: a pen makes only one good
	// (admin, 18 Dec). A press on the pen opens E's panel, now for following production: the chain
	// and the upgrades. Feeding stays on the map, which the panel leaves in view.
	const eggBadge = () => `<img src="${src(P().product)}" alt="">`;
	const eggLine = () => (st.pen.products && nextAt() === null ? `${P().pMany[0].toUpperCase()}${P().pMany.slice(1)} ready to collect` : nextAt() === null ? `No ${P().pMany} on the way` : `${P().doing[0].toUpperCase()}${P().doing.slice(1)} · next in ${time(nextAt() - st.t)}`);
	const hoverH = () => `<div class="hpop h-pop" role="group" aria-label="${P().name}"><div class="hp-head"><span class="ring${nextAt() === null ? " none" : ""}" style="--p:${penDeg()}">${nextAt() === null ? penMini(40, 34) : eggBadge()}</span><div><b>${P().name}</b><p class="small">${eggLine()}</p></div></div></div>`;
	const panelH = () => {
		const say = short() ? `<p class="reason-line">No ${P().feedName} left.</p>${millGo()}` : hungry() ? `<p class="small hint">${hungryLine()}: drag the feed across them on the map.</p>` : "";
		return `<section class="dock dock-h" role="dialog" aria-label="${P().name}">${head(P().name, P().sprite, eggLine())}<div class="dock-body"><h4 class="sec">Where ${P().feedName} comes from</h4>${chain()}${say}</div><div class="dock-foot quiet">${askRow() || upRow()}</div></section>`;
	};

	// ---------- A · a window into the pen ----------
	const panelA = () => {
		const no = refuseFeed();
		const m = millSays();
		const yard = `<div class="yard" data-n="${st.pen.animals.length}"><span class="fence"></span><ul>${st.pen.animals.map((a) => `<li role="img" aria-label="${animalName(a)}"><span class="animal${a === null ? " hungry" : ""}"><img class="body" src="${src(P().one)}" alt="">${a === null ? `<span class="want"><img src="${src(P().feed)}" alt=""></span>` : `<span class="ring" style="--p:${ringP(a)}"><img src="${src(P().product)}" alt=""></span>`}</span></li>`).join("")}</ul>${trough()}<span class="badge tsay">${st.pen.trough} of ${st.pen.cap}</span></div>`;
		const under = no?.kind === "goods" ? `<p class="reason">${no.text}</p><button class="source" data-act="goto"><img src="${src("feed-mill")}" alt=""><b>${m.title}</b>${ic.next}</button>` : `<p class="small">${no ? `${no.text} ` : ""}${barnLine()}</p>`;
		const ask = st.ask && `<p class="say">${upName(st.ask)} for <span class="price">${coin()}${nextUp(st.ask)?.price}</span>?</p><div class="cf-btns"><button class="btn" data-act="cancel">Cancel</button><button class="btn primary" data-act="buy">Buy</button></div>`;
		const ups = ["trough", "animals"].every((k) => !nextUp(k)) ? `<button class="btn wide" disabled>${ic.check}Fully upgraded</button>` : `<div class="ups">${["trough", "animals"].map((k) => `<button class="btn up" ${upAttrs(k)}><span class="pic">${upPic(k)}</span><span>${upName(k)}</span><span class="at">${upAt(k)}</span></button>`).join("")}</div>`;
		return `<section class="dock" role="dialog" aria-label="${P().name}">${head(P().name, P().sprite, line())}<div class="dock-body">${yard}<div class="feed">${feedBtn()}${under}</div></div>${hasUps() ? `<div class="dock-foot">${ask || ups}</div>` : ""}</section>`;
	};

	// ---------- B · bubbles on the map ----------
	const bubblesB = () => {
		const no = refuseFeed();
		const m = millSays();
		const bub = (attrs, pic, text, cls = "") => `<button class="bubble-btn ${cls}" ${attrs}><span class="bubble">${pic}</span><span class="line">${text}</span></button>`;
		const plate = `<div class="plate${st.pen.animals.length > 3 ? " many" : ""}"><p class="say">${line()}</p><ul class="herd">${herd()}<li>${trough()}</li></ul></div>`;
		let row;
		if (st.ask) row = `<div class="askcard"><p><b>${upName(st.ask)}</b>? <span class="price">${coin()}${nextUp(st.ask).price}</span></p>${yesNo()}</div>`;
		else if (st.sub && hasUps()) row = `<div class="bubbles">${bub('data-act="sub" aria-label="Back to feeding"', `<img src="${src(P().feed)}" alt="">`, "Back")}${["trough", "animals"].map((k) => bub(upAttrs(k), `${upPic(k)}${refuseUp(k)?.kind === "locked" ? `<span class="lock">${ic.lock}</span>` : ""}`, refuseUp(k)?.kind === "max" ? "Maxed" : refuseUp(k)?.kind === "locked" ? `Level ${nextUp(k).level}` : `${k === "trough" ? "Trough" : P().one[0].toUpperCase() + P().one.slice(1)} ${coin()}${nextUp(k).price}`)).join("")}</div>`;
		else {
			const feedB = bub(`data-act="feed" ${no ? `aria-disabled="true" data-tip="${no.text}"` : ""} aria-label="Feed. ${no ? no.text : barnLine()}"`, `<img src="${src(P().feed)}" alt="">`, no?.kind === "full" ? "Full" : `Feed ×${feedIn()}`, no ? "" : "next");
			const millB = no?.kind === "goods" ? bub(`data-act="goto" aria-label="${m.title}. ${m.text}"`, `<img src="${src("feed-mill")}" alt="">`, m.short, "next") : "";
			row = `<div class="bubbles">${feedB}${millB}${hasUps() ? bub('data-act="sub" aria-label="Upgrades"', ic.up, "Upgrade") : ""}</div>`;
		}
		return `<div class="bub" role="dialog" aria-label="${P().name}">${plate}${row}</div>`;
	};

	// ---------- C · the feed trail ----------
	const trailC = () => {
		const no = refuseFeed();
		const m = millSays();
		const short = no?.kind === "goods";
		const n = st.pen.animals.length;
		const plus = (k) => {
			if (!hasUps()) return "";
			const r = refuseUp(k);
			return r?.kind === "max" ? `<span class="reset">Fully upgraded</span>` : `<button class="btn plusb" ${upAttrs(k)}>${r?.kind === "locked" ? `${ic.lock}Level ${nextUp(k).level}` : `${ic.plus}${coin()}${nextUp(k).price}`}</button>`;
		};
		const trail = `<ol class="trail">
			<li><button class="stn${short ? " here" : ""}" data-act="goto" aria-label="Go to the feed mill"><img src="${src("feed-mill")}" alt=""></button><b>Feed mill</b><span class="small stock"><img src="${src(P().feed)}" alt="${P().feedName}">${feedIn()} in barn</span></li>
			<li class="link${feedIn() ? "" : " off"}" aria-hidden="true">${feedIn() ? ic.arrow : ic.gap}</li>
			<li><span class="stn${no ? "" : " here"}">${trough()}</span><b>Trough</b><span class="small">${st.pen.trough === 0 ? "empty" : st.pen.trough === st.pen.cap ? "full" : `${st.pen.trough} of ${st.pen.cap}`}</span>${plus("trough")}</li>
			<li class="link${hungry() && !st.pen.trough ? " off" : ""}" aria-hidden="true">${hungry() && !st.pen.trough ? ic.gap : ic.arrow}</li>
			<li><span class="stn"><span class="flock${n > 3 ? " many" : ""}">${st.pen.animals.map((a) => `<img class="${a === null ? "hungry" : "fed"}" src="${src(P().one)}" alt="">`).join("")}</span></span><b>${count(n)}</b><span class="small">${hungry() ? `${hungry()} hungry` : "all fed"}</span>${plus("animals")}</li></ol>`;
		const ask = st.ask ? `<div class="asking-line"><p><b>${upName(st.ask)}</b>, ${upWhat(st.ask)}? <span class="price">${coin()}${nextUp(st.ask).price}</span></p><span>${yesNo()}</span></div>` : "";
		const main = short ? `<button class="btn primary wide" data-act="goto">${/^\d/.test(m.title) ? "Go to the feed mill" : m.title}${ic.next}</button><p class="small">${/^\d/.test(m.title) ? `${m.title.replace(" at the feed mill", " to collect")}.` : no.text}</p>` : `${feedBtn()}${no ? `<p class="small">${no.text}</p>` : ""}`;
		return `<section class="dock" role="dialog" aria-label="${P().name}">${head(P().name, P().sprite, fed().length ? nextLine() : `No ${P().pMany} on the way`)}<div class="dock-body">${trail}${ask}</div><div class="dock-foot feed">${main}</div></section>`;
	};

	// ---------- the feed mill (cut down from the locked #1055) ----------
	const millPanel = () => {
		const slots = st.tier === 1 ? 2 : 3;
		const q = Array.from({ length: slots }, (_, i) => {
			const j = st.jobs[i];
			if (!j) return '<li><span class="free"></span><span class="small">Free</span></li>';
			const left = j.end - st.t;
			const deg = Math.round(Math.max(0, Math.min(1, (st.t - j.start) / (j.end - j.start))) * 360);
			return `<li><span class="ring" style="--p:${deg}deg"><img src="${src(RECIPES[j.r].out)}" alt=""></span><span class="small">${left <= 0 ? "Ready" : j.start > st.t ? "Next" : time(left)}</span></li>`;
		}).join("");
		const tiles = RECIPES.map((r, i) => ({ r, i })).filter(({ r }) => r.tier <= st.tier).map(({ r, i }) => `<li><button class="rtile" data-act="start" data-i="${i}" aria-label="Make ${r.name.toLowerCase()}"><img src="${src(r.out)}" alt=""><b>${r.name}</b><span class="need${st.store[r.from] < r.need ? " low" : ""}"><img src="${src(r.from)}" alt="${r.from}">${st.store[r.from]}/${r.need}</span></button></li>`).join("");
		return `<section class="dock" role="dialog" aria-label="Feed mill">${head("Feed mill", "feed-mill", `Tier ${st.tier} of 3, ${slots} slots`)}<div class="dock-body"><ul class="queue" aria-label="Queue">${q}</ul><ul class="rtiles" aria-label="Recipes">${tiles}</ul></div><div class="dock-foot"><button class="btn wide" data-act="back">Back to the ${P().name.toLowerCase()}</button></div></section>`;
	};

	// ---------- input ----------
	let hoverTimer = 0;
	const onMove = (e) => {
		const scene = e.currentTarget;
		if (e.pointerType !== "mouse" || e.buttons !== 0 || st.open || isPhone(scene) || scene.classList.contains("dragging") || scene.classList.contains("pouring")) return;
		if (e.target.closest(".lot.pen, .hpop") || (scene.dataset.v === "h" && !scene.classList.contains("pouring") && e.target.closest(".herd-map .hen"))) {
			clearTimeout(hoverTimer);
			hoverTimer = 0;
			if (st.hover !== scene) {
				st.hover = scene;
				draw(scene);
			}
		} else hoverOff(scene);
	};
	const hoverOff = (scene) => {
		if (st.hover !== scene || hoverTimer || st.pinned) return;
		hoverTimer = setTimeout(() => {
			hoverTimer = 0;
			st.hover = null;
			draw(scene);
		}, 300);
	};
	const close = () => Object.assign(st, { open: null, sub: false, ask: null, hover: null, pinned: false });
	const buyMill = (scene) => {
		if (st.coins < 30) return refused(scene, `Needs ${30 - st.coins} more coins.`);
		st.coins -= 30;
		st.mill = true;
		return null;
	};
	function onClick(e) {
		const scene = e.currentTarget;
		// The click that ends a pour is the pour's: it already fed.
		if (st.swallowClick) {
			st.swallowClick = false;
			return null;
		}
		const t = e.target.closest("[data-act]");
		if (!t) {
			if (st.open && !e.target.closest(".dock, .bub, .hud, .tray")) close();
			return all();
		}
		st.frozen = false;
		const act = t.dataset.act;
		if (act === "tip") return tip(scene, t, 2200);
		// The camera's buttons move the map only: what is open stays open.
		if (act === "zoom-in" || act === "zoom-out") return zoom(scene, act === "zoom-in" ? 1.25 : 1 / 1.25);
		if (act === "recentre") {
			views.delete(scene);
			return applyView(scene);
		}
		st.presses++;
		if (act === "pen") {
			const was = st.open;
			close();
			if (was !== "pen") {
				st.open = "pen";
				if (scene.dataset.v === "b") requestAnimationFrame(() => fitBubbles(scene));
			}
		} else if (act === "mill") {
			const was = st.open;
			if (!st.mill) buyMill(scene);
			close();
			if (st.mill && was !== "mill") st.open = "mill";
		} else if (act === "goto") {
			// To the mill: its panel opens, or, not bought yet, its price tag hops for a press.
			close();
			if (st.mill) st.open = "mill";
			else requestAnimationFrame(() => scene.querySelector(".price-tag")?.animate([{ translate: "-50% 0" }, { translate: "-50% -10px" }, { translate: "-50% 0" }], { duration: 520, iterations: 3 }));
		} else if (act === "back") {
			close();
			st.open = "pen";
		} else if (act === "close") close();
		else if (act === "feed") feed(scene, t);
		else if (act === "feed-one") feedOne(scene, Number(t.dataset.i), t);
		else if (act === "collect") collect(scene, t, t.dataset.lot);
		else if (act === "start") start(scene, t, Number(t.dataset.i));
		else if (act === "sub") st.sub = !st.sub;
		else if (act === "ask") st.ask = t.dataset.k;
		else if (act === "cancel") st.ask = null;
		else if (act === "buy") {
			buy();
			st.ask = null;
		}
		tip(scene, null);
		const hadFocus = scene.contains(document.activeElement);
		all();
		// Keyboard: focus follows into what opened, and back to the pen when it closes.
		if (hadFocus && e.detail === 0 && !scene.contains(document.activeElement)) (scene.querySelector(".layer button") ?? scene.querySelector(".lot.pen")).focus();
		return null;
	}
	addEventListener("keydown", (e) => {
		if (e.key !== "Escape" || !st.open) return;
		const scene = document.activeElement?.closest?.(".scene");
		if (st.ask) st.ask = null;
		else close();
		all();
		scene?.querySelector(".lot.pen").focus();
	});

	const report = () => {
		document.querySelector("#state").innerHTML = `<b>${st.presses} ${st.presses === 1 ? "press" : "presses"}</b>. Level ${st.level}, ${st.coins} coins. Barn: ${barnLine().replace(" in the barn", "")}, ${st.store[P().product]} ${P().pMany}. Silo: ${st.store.wheat} wheat. Trough ${st.pen.trough} of ${st.pen.cap}, ${hungry()} of ${st.pen.animals.length} hungry.`;
		for (const b of document.querySelectorAll("[data-state]")) b.setAttribute("aria-pressed", String(b.dataset.state === st.id));
	};
	const all = () => {
		for (const s of scenes()) {
			if (!s.firstChild) build(s);
			draw(s);
		}
		report();
	};
	const route = () => {
		const r = globalThis.ROUTE();
		if (r.frame) document.body.dataset.solo = "";
		else delete document.body.dataset.solo;
		if (r.frame) document.querySelector("#stage").dataset.show = r.frame;
		load(r.state, r.view);
		if (st.pinned) st.hover = scenes().find((s) => s.closest(".desktop")) ?? null;
		all();
		// A state starts at the starting view; one that opens B's pen fits its bubbles at once.
		for (const s of scenes()) {
			views.delete(s);
			applyView(s);
			if (st.open === "pen" && s.dataset.v === "b") requestAnimationFrame(() => fitBubbles(s, true));
		}
	};

	document.querySelector("#states").innerHTML = Object.entries(STATES).map(([id, x]) => `<button class="chip" data-state="${id}">${x.label}</button>`).join("");
	document.querySelector("#states").addEventListener("click", (e) => {
		const b = e.target.closest("[data-state]");
		if (!b) return;
		if (globalThis.ROUTE().state === b.dataset.state) route();
		else globalThis.GO({ state: b.dataset.state, view: null });
	});
	for (const b of document.querySelectorAll("[data-skip]")) b.addEventListener("click", () => {
		advance(Number(b.dataset.skip));
		all();
	});
	document.querySelector("#addresses").innerHTML = `<table><thead><tr><th>State</th>${["h"].map((v) => `<th>${v.toUpperCase()} phone</th><th>${v.toUpperCase()} desktop</th>`).join("")}</tr></thead><tbody>${Object.entries(STATES).map(([id, x]) => `<tr><td>${x.label}</td>${["h"].flatMap((v) => ["phone", "desktop"].map((f) => `<td><a href="#${v}-${f}-${id}">#${v}-${f}-${id}</a></td>`)).join("")}</tr>`).join("")}</tbody></table>`;
	addEventListener("hashchange", route);
	route();
	addEventListener("load", all);
	document.fonts?.ready.then(all);
	setInterval(() => {
		if (st.frozen) return;
		advance(1);
		all();
	}, 1000);
}
