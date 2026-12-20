/* global document, location, getComputedStyle, ResizeObserver, addEventListener, CSSStyleRule */
// The prototype starter kit's behaviour (#1001): sprites, icons, the variant switcher, the phone and
// desktop frames, the atom reference strip and the "changes from base" list. A prototype never
// edits this file; it writes its variants as <template data-variant> in index.html and its
// token and atom changes in proposal.css.
{
	const icons = {
		x: '<path d="M18 6 6 18M6 6l12 12"/>',
		info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
		check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
		alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
		plus: '<path d="M5 12h14M12 5v14"/>',
		minus: '<path d="M5 12h14"/>',
		locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
		lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
		clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
	};
	const svg = (name) =>
		`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? ""}</svg>`;
	const sprites = globalThis.SPRITES ?? {};
	const coin = (s) => `<svg class="coin ${s}" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="17" r="14" fill="var(--color-warning)"/><circle cx="16" cy="15.5" r="14" fill="var(--color-scene-gold)"/><circle cx="16" cy="15.5" r="10" fill="none" stroke="var(--color-warning)" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="1.5 2.2"/><path d="M16 21.5V11m0 3.5c-1.8-.2-3.2-1.4-3.6-3.2 1.8.1 3.3 1.3 3.6 3.2Zm0 3c1.8-.2 3.2-1.4 3.6-3.2-1.8.1-3.3 1.3-3.6 3.2Z" fill="var(--color-warning)" fill-opacity=".7" stroke="var(--color-warning)" stroke-opacity=".7" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 11.5a10 10 0 0 1 6-5.2" fill="none" stroke="var(--color-card)" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/></svg>`;
	globalThis.KIT_COIN = coin;

	// Fills sprites and icons under root: <img data-sprite="barn" alt="">, <i data-icon="x"></i>.
	const hydrate = (root) => {
		for (const img of root.querySelectorAll("img[data-sprite]")) {
			const s = sprites[img.dataset.sprite];
			if (s) img.src = s.src;
			else img.dataset.missing = "";
		}
		for (const i of root.querySelectorAll("i[data-icon]")) i.outerHTML = svg(i.dataset.icon);
	};

	// The reference strip: every components/ui atom in its current look.
	const strip = () => `
		<div class="ref-group"><h4>Type scale</h4>
			<p class="t-2xl display">2xl Fredoka 600</p><p class="t-xl display">xl Fredoka 600</p>
			<p class="t-lg display">lg Fredoka 600</p><p class="t-base">base Nunito: Bake 2 bread for the order.</p>
			<p class="t-sm">sm Nunito: Ready in 2 min</p><p class="t-xs muted">xs Nunito muted: Level 3 needed</p></div>
		<div class="ref-group"><h4>Button</h4><div class="row">
			<button class="btn primary">Bake</button><button class="btn">Collect</button>
			<button class="btn quiet">Later</button><button class="btn danger">Sell</button>
			<button class="btn danger-quiet">Discard</button><button class="btn primary" disabled>Disabled</button>
			<button class="btn primary sm">Small</button><button class="btn sm">Small</button></div></div>
		<div class="ref-group"><h4>IconButton, Tray</h4><div class="row">
			<button class="icon-btn" aria-label="Close"><i data-icon="x"></i></button>
			<button class="icon-btn sm" aria-label="Dismiss"><i data-icon="x"></i></button>
			<span class="tray"><button class="icon-btn" aria-label="Zoom in"><i data-icon="plus"></i></button><button class="icon-btn" aria-label="Zoom out"><i data-icon="minus"></i></button><button class="icon-btn" aria-label="Recentre"><i data-icon="locate"></i></button></span></div></div>
		<div class="ref-group"><h4>Badge, TileButton, Tally, Meter (HUD)</h4><div class="row">
			<span class="badge">3</span><span class="badge attention">2</span><span class="badge success">Done</span><span class="badge attention lifted">5</span>
			<button class="tile-btn" aria-label="Orders 2 to deliver"><span class="tile"><img data-sprite="order-board" alt=""></span><span class="badge attention">2</span></button>
			<button class="tile-btn" aria-label="Storage"><span class="tile"><img data-sprite="barn" alt=""></span></button>
			<p class="tally"><span class="hud-piece">${coin("lg")}</span><span class="hud-pill">1,234</span></p>
			<div class="hud-meter" role="meter" aria-label="Level" aria-valuenow="60"><span class="hud-piece">3</span><span class="hud-pill"><span class="track"><span class="fill" style="width:60%;display:block"></span></span><span class="meter-value">24/40</span></span></div></div></div>
		<div class="ref-group"><h4>Panel, Meter (card), PickTile</h4><div class="row top">
			<section class="panel" style="width:16rem" aria-label="Bakery"><h3 class="t-lg">Bakery</h3>
				<div class="meter" role="meter" aria-valuenow="45"><span class="meter-label">Bread</span><span class="meter-value">45%</span><span class="track"><span class="fill" style="width:45%;display:block"></span></span></div>
				<button class="btn primary">Collect</button></section>
			<div class="row" style="width:13rem;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
				<div class="pick-tile"><button aria-pressed="true" aria-label="Bread"><img data-sprite="bread" alt=""></button></div>
				<div class="pick-tile"><button aria-pressed="false" aria-label="Cookies"><img data-sprite="cookies" alt=""></button></div>
				<div class="pick-tile"><button aria-pressed="false" aria-label="Cake"><img data-sprite="strawberry-cake" alt=""></button><button class="dismiss" aria-label="Discard"><i data-icon="x"></i></button></div></div></div></div>
		<div class="ref-group"><h4>Popover, Tooltip, Toast</h4><div class="row top">
			<div class="popover" role="group" aria-label="Wheat plot"><div class="mhead"><h3>Wheat</h3><button class="icon-btn" aria-label="Close"><i data-icon="x"></i></button></div><button class="btn primary" disabled>Harvest</button><p class="reason">Not ready to harvest yet.</p></div>
			<span class="tooltip">Reach Level 4 to unlock</span>
			<div style="display:grid;gap:8px;width:20rem">
				<div class="toast"><i data-icon="info"></i><p>The bakery started bread.</p></div>
				<div class="toast success"><i data-icon="check"></i><p>Order delivered: 40 coins.</p></div>
				<div class="toast danger"><i data-icon="alert"></i><p>Needs 2 wheat from a plot.</p></div></div></div></div>
		<div class="ref-group"><h4>Coin, GoodPicture, BubbleButton, GoodsToken, RisingWords</h4><div class="row">
			${coin("sm")}${coin("")}${coin("lg")}<img class="good" data-sprite="wheat" alt=""><img class="good sm" data-sprite="wheat" alt=""><img class="good xs" data-sprite="wheat" alt="">
			<button class="bubble-btn"><span class="bubble"><img data-sprite="wheat" alt=""></span><span class="line">Wheat</span></button>
			<button class="goods-token" aria-label="Collect 2 bread"><img data-sprite="bread" alt=""><img data-sprite="bread" alt=""><b>×2</b></button>
			<span class="rising">+2<img data-sprite="bread" alt=""></span><span class="rising danger"><i data-icon="alert"></i>Barn full!</span></div></div>
		<div class="ref-group"><h4>Dialog, TabbedDialog</h4><div class="scrim"><div class="dialog" role="group" aria-label="Storage">
			<div class="mhead"><h3>Storage</h3><button class="icon-btn" aria-label="Close Storage"><i data-icon="x"></i></button></div>
			<div class="tabs"><button class="tab" aria-selected="true"><img data-sprite="barn" alt="">Barn</button><button class="tab" aria-selected="false" aria-label="Silo"><img data-sprite="silo" alt=""></button></div></div></div></div>`;

	const stage = document.querySelector("#stage");
	const templates = [...document.querySelectorAll("template[data-variant]")];
	const proposedRoots = () => document.querySelectorAll(".proposed");
	const ids = templates.map((t) => t.dataset.variant);

	// Variant switcher: one button per <template data-variant>; the address (proto.js, ROUTE) keeps the choice.
	const variantBar = document.querySelector("#variants");
	variantBar.replaceChildren(
		...templates.map((t) => {
			const b = document.createElement("button");
			b.className = "chip";
			b.dataset.v = t.dataset.variant;
			const key = document.createElement("b");
			key.textContent = t.dataset.variant.toUpperCase();
			b.append(key, ` ${t.dataset.label ?? ""}`);
			return b;
		}),
	);
	const current = () => {
		const h = globalThis.ROUTE().variant;
		return ids.includes(h) ? h : ids[0];
	};
	const render = () => {
		const v = current();
		for (const r of proposedRoots()) r.dataset.variant = v;
		for (const b of variantBar.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.v === v));
		const t = templates.find((x) => x.dataset.variant === v);
		for (const body of stage.querySelectorAll(".frame-body")) {
			body.replaceChildren(t.content.cloneNode(true));
			hydrate(body);
		}
		diff();
	};
	variantBar.addEventListener("click", (e) => {
		const b = e.target.closest("button");
		if (b) globalThis.GO({ variant: b.dataset.v });
	});
	addEventListener("hashchange", render);

	// Widths: phone 360 px, desktop 1024 px, or both. Each frame is a container, so a component
	// answers its frame's width, not the window's (architecture review: container queries yes).
	const widthBar = document.querySelector("#widths");
	const setWidth = (w) => {
		stage.dataset.show = w;
		for (const b of widthBar.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.w === w));
		fit();
	};
	widthBar.addEventListener("click", (e) => {
		const b = e.target.closest("button");
		if (b) setWidth(b.dataset.w);
	});
	// The desktop frame shrinks (zoom) to fit a narrow pane, so it is seen whole at its true layout.
	const fit = () => {
		const desk = stage.querySelector(".frame.desktop");
		const room = stage.clientWidth;
		const both = stage.dataset.show === "both" && room > 360 + 24 + 520;
		const avail = both ? room - 360 - 24 : room;
		desk.style.zoom = String(Math.min(1, avail / 1024));
	};
	const ro = new ResizeObserver(fit);
	ro.observe(stage);

	// Changes from base: every token whose value under .proposed differs from the base, and every
	// rule in proposal.css that isn't only a token override.
	const tokenNames = () => {
		const sheet = document.querySelector("link#tokens")?.sheet;
		const names = [];
		for (const rule of sheet?.cssRules ?? [])
			for (const p of rule.style ?? []) if (p.startsWith("--")) names.push(p);
		return names;
	};
	const diff = () => {
		const base = getComputedStyle(document.querySelector(".base"));
		const probe = getComputedStyle(document.querySelector(".proposed"));
		const tokens = tokenNames()
			.map((n) => ({ n, was: base.getPropertyValue(n).trim(), now: probe.getPropertyValue(n).trim() }))
			.filter((t) => t.was !== t.now);
		const rules = [];
		for (const rule of document.querySelector("link#proposal")?.sheet?.cssRules ?? []) {
			if (!(rule instanceof CSSStyleRule)) {
				rules.push(rule.cssText);
				continue;
			}
			const own = [...rule.style].filter((p) => !p.startsWith("--"));
			if (own.length) rules.push(rule.cssText);
		}
		const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
		const swatch = (v) => (/^#|^rgb|^oklch|^color/.test(v) ? `<span class="sw" style="background:${esc(v)}"></span>` : "");
		const out = document.querySelector("#diff");
		const count = tokens.length + rules.length;
		document.querySelector("#diff-count").textContent =
			count === 0 ? "No changes from base" : `${tokens.length} token${tokens.length === 1 ? "" : "s"} and ${rules.length} atom rule${rules.length === 1 ? "" : "s"} changed from base`;
		document.body.dataset.changed = String(count > 0);
		out.innerHTML =
			(tokens.length
				? `<table><thead><tr><th>Token</th><th>Base</th><th>Proposed</th></tr></thead><tbody>${tokens
						.map((t) => `<tr><td><code>${esc(t.n)}</code></td><td>${swatch(t.was)}<code>${esc(t.was)}</code></td><td>${swatch(t.now)}<code>${esc(t.now)}</code></td></tr>`)
						.join("")}</tbody></table>`
				: "") +
			(rules.length ? `<pre>${rules.map(esc).join("\n\n")}</pre>` : "") +
			(count === 0 ? "<p>This variant uses the current tokens and atoms as they are.</p>" : "");
	};

	for (const box of document.querySelectorAll(".strip")) {
		box.innerHTML = strip();
		hydrate(box);
	}

	// Sprite sheet: every sprite by its manifest file name, marked real or placeholder.
	const gallery = document.querySelector("#sprites");
	if (gallery) {
		gallery.innerHTML = Object.entries(sprites)
			.map(([name, s]) => `<figure><img src="${s.src}" alt=""><figcaption><code>${name}</code>${s.real ? "" : " · placeholder"}</figcaption></figure>`)
			.join("");
	}

	hydrate(document);
	setWidth(stage.dataset.show ?? "both");
	render();
}
