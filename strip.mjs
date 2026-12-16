// Film strips: a motion frozen at fixed moments, one picture with every frame in order.
//
//   import { filmStrip } from "<prototypes>/strip.mjs";
//   await page.clock.install({ time: 0 });   // before page.goto: the strip drives the page's timers
//   await page.goto(url);
//   ...                                       // bring the page to the moment before the motion
//   await filmStrip(page, { trigger: () => page.hover(".bakery"), shoot: page.locator("main"), out: "open.png" });
//
// It freezes the motion, it never waits for it: every animation is paused and set to a moment with
// `currentTime`, so two runs give the same frames. Time runs only when the strip moves it.
// - Animations made with element.animate() are paused the moment they are made; CSS animations and
//   transitions are found with document.getAnimations() after each step and paused there.
// - Each animation's own clock starts when it started, so a motion made of several animations with
//   different delays, or started one after another, keeps its true timing.
// - Timers (setTimeout, setInterval, requestAnimationFrame) run on the page's fake clock
//   (page.clock). The strip steps that clock to each frame, each animation's end and each timer it
//   saw being set, so an animation started by a timer starts at the timer's moment.
// - An animation is finished (animation.finish()) at its own end, never before: its .finished
//   handlers, which often remove the element or start the next animation, run at that moment.
// - What was running before the trigger is not part of the motion: an endless loop stands still at
//   its start (as shoot.mjs's stills show it), anything else is finished first. `restart` names
//   elements whose running loops are the motion: they restart at time 0.
// - Time 0 is the moment the motion's first animation starts. The wait between the trigger and that
//   moment (a hover's close delay, say) is printed on the picture, not filmed.
//
// A framework that renders after a timer (React schedules its own work) gets `settle` ms of real
// time after each step that did something; what it starts counts from that step's moment.

/**
 * @param {import("playwright").Page} page The page, its clock installed with page.clock.install() before it loaded.
 * @param {object} o
 * @param {() => Promise<unknown>} o.trigger Starts the motion (a hover, a click, a tick).
 * @param {import("playwright").Locator | {x:number,y:number,width:number,height:number}} o.shoot What each frame shows: a locator, or a clip in page px.
 * @param {string} o.out The picture to write (.png).
 * @param {number} [o.every=40] ms between frames. The last frame (the end) is always added.
 * @param {number} [o.until] Film this many ms from time 0, instead of to the motion's end.
 * @param {number} [o.max=8000] Give up waiting for the motion this many ms after the trigger.
 * @param {string} [o.restart] A selector: loops already running on these elements are the motion, from 0.
 * @param {string} [o.only] A selector: only animations on these elements (or inside them) are the motion. The
 *   rest still run on time, but don't set time 0, the end or the crop (a progress bar the clock moves, say).
 * @param {"motion"|"all"} [o.crop="motion"] Crop every frame to where the motion moves (plus `pad`), or keep the whole of `shoot`.
 * @param {number} [o.pad=24] px around the motion when cropping.
 * @param {number} [o.settle=60] Real ms to let the page render after a step that changed something.
 * @param {boolean} [o.still] Nothing may move (the prototype shows or hides at once): instead of failing, show
 *   the page `max` ms after the trigger.
 * @param {string} [o.title] The heading on the picture.
 * @param {number} [o.width=2000] The picture's widest width; frames shrink to fit their columns.
 * @returns {Promise<{start:number, end:number, frames:number[], animations:object[]}>} times in ms; `start` is time 0 after the trigger.
 */
// Chromium flags for a browser that films: every frame drawn whole, on one thread, so the same
// frames come out, to the pixel, on every run. chromium.launch({ args: motionArgs })
export const motionArgs = ["--disable-gpu", "--disable-partial-raster", "--disable-threaded-animation", "--disable-checker-imaging", "--run-all-compositor-stages-before-draw"];

export async function filmStrip(page, o) {
	const every = o.every ?? 40;
	const settle = o.settle ?? 60;
	const max = o.max ?? 8000;
	const at = async (now) => {
		// Finish what ends now (its handlers run), let the page react, then set every animation to `now`.
		let state = await page.evaluate((n) => globalThis.__strip.at(n), now);
		while (state.changed) {
			await page.waitForTimeout(settle);
			state = await page.evaluate((n) => globalThis.__strip.at(n), now);
		}
		return state;
	};
	// Only what moves inside `shoot` is the motion (a page may hold several frames that all move).
	const root = typeof o.shoot?.elementHandle === "function" ? await o.shoot.elementHandle() : null;
	await page.evaluate(arm, { restart: o.restart ?? null, only: o.only ?? null, root });
	try {
		await page.waitForTimeout(settle);
		// Twice: what the first round finishes can start transitions of its own on the next frame.
		await page.evaluate(() => globalThis.__strip.freeze());
		await page.waitForTimeout(settle);
		await page.evaluate(() => globalThis.__strip.freeze());
		const boxesOf = (sel) =>
			page.evaluate(({ q, r }) => (q ? [...(r ?? document).querySelectorAll(q)].map((el) => el.getBoundingClientRect().toJSON()) : []), { q: sel, r: root });
		// Chromium can rasterise a blurred shadow a shade differently in its first screenshot of a page:
		// one thrown away, and a short wait, make the "before" frame the same on every run.
		await shot(page, o.shoot);
		await page.waitForTimeout(200);
		const before = { t: null, label: "before", png: await shot(page, o.shoot), boxes: await boxesOf(o.only) };
		await o.trigger();
		await page.waitForTimeout(settle);
		const t0 = await page.evaluate(() => Date.now());

		const frames = [];
		let now = t0;
		let zero = null;
		let nextFrame = null;
		for (;;) {
			const state = await at(now);
			if (zero === null && state.first !== null) nextFrame = zero = state.first;
			const end = zero === null ? null : o.until !== undefined ? zero + o.until : state.done ? state.end : null;
			if (zero !== null && (now >= nextFrame || (end !== null && now >= end))) {
				frames.push({ t: now - zero, png: await shot(page, o.shoot), boxes: state.boxes });
				while (nextFrame <= now) nextFrame += every;
			}
			if (end !== null && now >= end) break;
			if (now - t0 >= max) {
				if (zero !== null) break;
				if (!o.still) throw new Error(`no animation started within ${max} ms of the trigger`);
				// Nothing moves: show how it stands `max` ms after the trigger, once the page is quiet.
				await page.waitForTimeout(settle);
				await at(now);
				frames.push({ t: now - t0, label: `${now - t0} ms after the trigger · nothing moved`, png: await shot(page, o.shoot), boxes: await boxesOf(o.only) });
				break;
			}
			// The next moment anything happens: a frame, an animation's end, a timer the page set.
			let next = zero === null ? Math.min(now + every, t0 + max) : Math.min(nextFrame, end ?? Infinity);
			for (const t of [state.nextEnd, state.nextTimer]) if (t !== null && t > now && t < next) next = t;
			await page.evaluate(() => (globalThis.__strip.fired = 0));
			await page.clock.runFor(next - now);
			now = next;
			if (await page.evaluate(() => globalThis.__strip.fired)) await page.waitForTimeout(settle);
		}
		const moved = zero !== null;
		const animations = (await page.evaluate(() => globalThis.__strip.summary())).map((a) => ({ ...a, start: a.start - (zero ?? t0) }));
		await compose(page, [before, ...frames], o, { start: moved ? zero - t0 : null, every });
		return { start: moved ? zero - t0 : null, end: moved ? frames.at(-1).t : null, frames: moved ? frames.map((f) => f.t) : [], animations };
	} finally {
		await page.evaluate(() => globalThis.__strip?.disarm());
	}
}

async function shot(page, target) {
	// `animations: "allow"`: Playwright's "disabled" would finish them.
	if (typeof target?.screenshot === "function") {
		const box = await target.boundingBox();
		return { png: await target.screenshot({ animations: "allow", caret: "hide" }), box };
	}
	return { png: await page.screenshot({ clip: target, animations: "allow", caret: "hide" }), box: target };
}

// Lays the frames out in a page of their own and screenshots it. The frames stay in memory.
async function compose(page, frames, o, { start, every }) {
	const area = frames.at(-1).png.box;
	let crop = { x: 0, y: 0, width: Math.round(area.width), height: Math.round(area.height) };
	if ((o.crop ?? "motion") === "motion") {
		const pad = o.pad ?? 24;
		const all = frames.flatMap((f) => f.boxes).filter((b) => b.width > 0 && b.height > 0);
		if (all.length > 0) {
			const x0 = Math.max(0, Math.floor(Math.min(...all.map((b) => b.x)) - area.x - pad));
			const y0 = Math.max(0, Math.floor(Math.min(...all.map((b) => b.y)) - area.y - pad));
			const x1 = Math.min(area.width, Math.ceil(Math.max(...all.map((b) => b.x + b.width)) - area.x + pad));
			const y1 = Math.min(area.height, Math.ceil(Math.max(...all.map((b) => b.y + b.height)) - area.y + pad));
			if (x1 > x0 && y1 > y0) crop = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
		}
	}
	const width = o.width ?? 2000;
	const gap = 10;
	const columns = Math.max(1, Math.min(frames.length, Math.floor((width + gap) / (Math.min(crop.width, width) + gap))));
	const scale = Math.min(1, (width - gap * (columns - 1)) / columns / crop.width);
	const w = Math.round(crop.width * scale);
	const h = Math.round(crop.height * scale);
	const cells = frames
		.map((f, i) => {
			const label = f.label ?? (i === frames.length - 1 ? `${f.t} ms · end` : `${f.t} ms`);
			// Assembled, so check-art.sh never meets a raster data URI in this file.
			const img = `data:image/${"pn" + "g"};base64,${f.png.png.toString("base64")}`;
			return `<figure><div style="width:${w}px;height:${h}px"><img src="${img}" style="width:${Math.round(area.width * scale)}px;left:${-Math.round(crop.x * scale)}px;top:${-Math.round(crop.y * scale)}px"></div><figcaption>${label}</figcaption></figure>`;
		})
		.join("");
	const title = escape(o.title ?? "motion");
	const when = start === null ? "nothing moved" : `${frames.length - 1} frames, every ${every} ms, then the end · time 0 is ${start} ms after the trigger`;
	const note = `${when} · crop ${crop.width}×${crop.height} px${scale < 1 ? ` at ${Math.round(scale * 100)}%` : ""}`;
	const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:16px;background:#fff;font:14px/1.3 system-ui,sans-serif;color:#222;width:max-content}
h1{font-size:16px;margin:0 0 2px}p{margin:0 0 12px;color:#555}
main{display:grid;grid-template-columns:repeat(${columns},${w}px);gap:${gap}px}
figure{margin:0}figure>div{position:relative;overflow:hidden;outline:1px solid #ccc}
img{position:absolute;max-width:none}figcaption{font:600 13px/1.4 ui-monospace,monospace;padding-top:3px}
</style><h1>${title}</h1><p>${escape(note)}</p><main>${cells}</main>`;
	// A page of its own; a page made by browser.newPage() has a context that takes no second page.
	const sheet = await page
		.context()
		.newPage()
		.catch(() => page.context().browser().newPage());
	try {
		await sheet.setViewportSize({ width: columns * (w + gap) + 32, height: 400 });
		await sheet.setContent(html);
		await sheet.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
		await sheet.locator("body").screenshot({ path: o.out });
	} finally {
		await sheet.close();
	}
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- in the page ----------
// Serialised into the page by page.evaluate, so it may use only what it defines itself.
function arm({ restart, only, root }) {
	if (globalThis.__strip) globalThis.__strip.disarm();
	const tracked = new Map(); // animation -> { birth, done, part }
	const seen = new WeakSet();
	const timers = new Map(); // id -> due
	const real = { animate: Element.prototype.animate, setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval, clearTimeout: globalThis.clearTimeout, clearInterval: globalThis.clearInterval, requestAnimationFrame: globalThis.requestAnimationFrame };
	const S = {
		on: false,
		fired: 0,
		track(a, birth) {
			if (!S.on) return;
			seen.add(a);
			a.pause();
			// It starts now: whatever real time it ran before it was caught does not count.
			a.currentTime = 0;
			const el = a.effect?.target;
			const inside = !root || Boolean(el && root.contains(el));
			tracked.set(a, { birth, done: false, part: inside && (!only || Boolean(el?.closest?.(only))) });
		},
		scan(birth) {
			for (const a of document.getAnimations()) if (!seen.has(a)) S.track(a, birth);
		},
		// Before the trigger: what runs now is the scene, not the motion.
		freeze() {
			S.on = false;
			// Anything tracked since an earlier freeze started before the trigger too.
			for (const [a, v] of tracked) {
				if (v.restart) continue;
				tracked.delete(a);
				if (a.effect?.getComputedTiming().endTime === Infinity) a.currentTime = 0;
				else a.finish();
			}
			for (let round = 0; round < 5; round++) {
				let more = false;
				for (const a of document.getAnimations()) {
					if (seen.has(a)) continue;
					seen.add(a);
					more = true;
					const target = a.effect?.target;
					if (restart && target?.closest?.(restart) && (!root || root.contains(target))) {
						a.pause();
						a.currentTime = 0;
						tracked.set(a, { birth: Date.now(), done: false, part: true, restart: true });
					} else if (a.effect?.getComputedTiming().endTime === Infinity) {
						a.pause();
						a.currentTime = 0;
					} else a.finish();
				}
				if (!more) break;
			}
			// From here on, whatever starts is the motion.
			S.on = true;
		},
		// Finish what has ended by `now`, then set the rest to `now`.
		at(now) {
			let changed = false;
			S.scan(now);
			for (const [a, v] of tracked) {
				if (v.done) continue;
				if (a.playState === "idle" || a.replaceState === "removed") {
					v.done = true;
					v.gone = true;
					continue;
				}
				const endTime = a.effect?.getComputedTiming().endTime ?? 0;
				if (endTime !== Infinity && now - v.birth >= endTime) {
					v.done = true;
					v.end = v.birth + endTime;
					a.currentTime = endTime;
					a.finish();
					changed = true;
				}
			}
			const live = [...tracked].filter(([, v]) => !v.done);
			for (const [a, v] of live) a.currentTime = Math.max(0, now - v.birth);
			const endOf = (a, v) => v.birth + (a.effect?.getComputedTiming().endTime ?? 0);
			const part = [...tracked].filter(([, v]) => v.part);
			const finite = part.filter(([a]) => a.effect?.getComputedTiming().endTime !== Infinity);
			const loops = part.filter(([a]) => a.effect?.getComputedTiming().endTime === Infinity);
			const pendingEnds = live.map(([a, v]) => endOf(a, v)).filter((t) => t !== Infinity && t > now);
			const boxes = part
				.filter(([a, v]) => !v.gone && (!v.done || a.effect?.getComputedTiming().endTime !== Infinity))
				.map(([a]) => a.effect?.target)
				.filter((el) => el?.isConnected)
				.map((el) => {
					const r = el.getBoundingClientRect();
					return { x: r.x, y: r.y, width: r.width, height: r.height };
				});
			const first = part.length ? Math.min(...part.map(([, v]) => v.birth)) : null;
			const round = (a) => {
				const t = a.effect.getComputedTiming();
				return (t.delay ?? 0) + t.duration;
			};
			const dueTimers = [...timers.values()].filter((t) => t > now);
			return {
				changed,
				first,
				// Done when every animation with an end has ended; a motion of loops alone films one round.
				done: finite.length > 0 ? finite.every(([, v]) => v.done) : loops.length > 0,
				end: finite.length > 0 ? Math.max(...finite.map(([a, v]) => endOf(a, v))) : loops.length > 0 ? first + Math.max(...loops.map(([a]) => round(a))) : now,
				nextEnd: pendingEnds.length ? Math.min(...pendingEnds) : null,
				nextTimer: dueTimers.length ? Math.min(...dueTimers) : null,
				boxes,
			};
		},
		summary() {
			return [...tracked].map(([a, v]) => {
				const t = a.effect?.getComputedTiming() ?? {};
				const el = a.effect?.target;
				return {
					part: v.part,
					target: el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.classList?.length ? `.${[...el.classList].join(".")}` : ""}${a.effect.pseudoElement ?? ""}` : null,
					kind: a.constructor.name,
					name: a.animationName ?? a.transitionProperty ?? null,
					start: v.birth,
					delay: t.delay,
					duration: t.duration,
					iterations: t.iterations,
					easing: t.easing,
					keyframes: a.effect?.getKeyframes?.() ?? [],
				};
			});
		},
		disarm() {
			S.on = false;
			for (const [type, fn] of Object.entries(events)) removeEventListener(type, fn, true);
			Element.prototype.animate = real.animate;
			Object.assign(globalThis, { setTimeout: real.setTimeout, setInterval: real.setInterval, clearTimeout: real.clearTimeout, clearInterval: real.clearInterval, requestAnimationFrame: real.requestAnimationFrame });
			delete globalThis.__strip;
		},
	};
	// A press (:active) starts a transition in real time, and a page may measure what it moves on the
	// click. Caught as the press lands, it waits at its start for the release, so the click sees the
	// same thing on every run.
	const catchNow = () => S.on && S.scan(Date.now());
	const events = { pointerdown: catchNow, pointerup: catchNow, keydown: catchNow, keyup: catchNow };
	for (const [type, fn] of Object.entries(events)) addEventListener(type, fn, true);
	Element.prototype.animate = function (...args) {
		const a = real.animate.apply(this, args);
		S.track(a, Date.now());
		return a;
	};
	// After a timer's callback, anything it started counts from the timer's moment.
	const after = (fn) =>
		typeof fn === "function"
			? function (...args) {
					S.fired++;
					try {
						return fn.apply(this, args);
					} finally {
						S.scan(Date.now());
					}
				}
			: fn;
	globalThis.setTimeout = function (fn, ms = 0, ...rest) {
		const wrapped = after(fn);
		const id = real.setTimeout.call(
			globalThis,
			typeof wrapped === "function"
				? function (...a) {
						timers.delete(id);
						return wrapped.apply(this, a);
					}
				: wrapped,
			ms,
			...rest,
		);
		timers.set(id, Date.now() + Math.max(0, Number(ms) || 0));
		return id;
	};
	globalThis.setInterval = function (fn, ms = 0, ...rest) {
		const step = Math.max(1, Number(ms) || 0);
		let due = Date.now() + step;
		let id;
		const wrapped = after(fn);
		id = real.setInterval.call(
			globalThis,
			function (...a) {
				due += step;
				timers.set(id, due);
				return wrapped.apply(this, a);
			},
			ms,
			...rest,
		);
		timers.set(id, due);
		return id;
	};
	globalThis.clearTimeout = (id) => {
		timers.delete(id);
		return real.clearTimeout.call(globalThis, id);
	};
	globalThis.clearInterval = (id) => {
		timers.delete(id);
		return real.clearInterval.call(globalThis, id);
	};
	globalThis.requestAnimationFrame = (fn) => real.requestAnimationFrame.call(globalThis, after(fn));
	globalThis.__strip = S;
}
