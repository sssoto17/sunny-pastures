// Screenshots a prototype in named states, at the sizes a build is compared at.
//   node shoot.mjs <prototype> [state ...] [--size 360x720 ...] [--art <URL or folder>] [--out <folder>]
//   node shoot.mjs <prototype> --list     its states
//   node shoot.mjs <prototype> --motion [name ...] [--every 40]   film strips of its motions (motion.json)
//   node shoot.mjs <prototype> --motion --list                    its motions
//   node shoot.mjs --serve                only serve the folder, to open a prototype in a browser
// <prototype> is a folder name or its issue number. Playwright is the repo's own: run this from a
// checkout of main with `pnpm install` done, or name that checkout with --repo.
// Each prototype's states.json says how to click to a state. The page's clock stands still except in
// a `tick` step and Math.random repeats, so a state shows the same times and counts on every run.
import { readFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { filmStrip, motionArgs } from "./strip.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const { values: opt, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		size: { type: "string", multiple: true },
		art: { type: "string" },
		out: { type: "string" },
		repo: { type: "string" },
		list: { type: "boolean" },
		serve: { type: "boolean" },
		motion: { type: "boolean" },
		every: { type: "string" },
	},
});
const fail = (message) => {
	console.error(message);
	process.exit(1);
};

const prototypes = readdirSync(root).filter((d) => existsSync(join(root, d, "states.json")));
const [wanted, ...stateNames] = positionals;
const name = prototypes.find((d) => d === wanted || d.split("-")[0] === wanted);
if (!name && !opt.serve) fail(`Name a prototype: ${prototypes.join(", ")}`);

const artOption = opt.art ?? process.env.NEXT_PUBLIC_ART_BASE_URL ?? "";
const artIsUrl = /^https?:\/\//.test(artOption);
const artFolder = artOption !== "" && !artIsUrl ? resolve(artOption) : null;
if (artFolder && !existsSync(artFolder)) fail("The --art folder does not exist.");

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp" };
const server = createServer((req, res) => {
	const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
	const fromArt = artFolder && path.startsWith("/art/");
	const base = fromArt ? artFolder : root;
	let file = resolve(base, `.${fromArt ? path.slice(4) : path}`);
	if (file !== base && !file.startsWith(base + sep)) return res.writeHead(403).end();
	if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
	if (!existsSync(file)) return res.writeHead(404).end();
	res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${server.address().port}`;
const query = artOption === "" ? "" : `?art=${encodeURIComponent(artIsUrl ? artOption : `${origin}/art`)}`;

if (opt.serve) {
	for (const p of prototypes) console.log(`${origin}/${p}/${artFolder ? query : ""}`);
	console.log("For the real art, add ?art=<base URL> to an address. Ctrl+C stops the server.");
} else {
	await (opt.motion ? film() : shoot());
	server.close();
}

async function shoot() {
	const { variant, states, sizes: ownSizes } = JSON.parse(readFileSync(join(root, name, "states.json"), "utf8"));
	if (opt.list) {
		for (const [id, s] of Object.entries(states)) console.log(`${id}${s.sizes ? ` (${s.sizes.join(", ")} only)` : ""}: ${s.shows}`);
		return;
	}
	for (const id of stateNames) if (!states[id]) fail(`No state "${id}" in ${name}. States: ${Object.keys(states).join(", ")}`);

	const sizes = sizesOf(ownSizes);
	const out = resolve(opt.out ?? join(tmpdir(), "prototype-shots", name));
	mkdirSync(out, { recursive: true });

	const browser = await playwright().chromium.launch({ proxy: proxy() });
	let failures = 0;
	const warnings = new Set();
	for (const [id, state] of Object.entries(states)) {
		if (stateNames.length > 0 && !stateNames.includes(id)) continue;
		for (const size of sizes) {
			if (state.sizes && !state.sizes.includes(size.frame)) {
				if (stateNames.length > 0) console.log(`skip  ${id} at ${size.width}x${size.height}: ${state.sizes.join(", ")} only`);
				continue;
			}
			const file = join(out, `${id}-${size.width}x${size.height}.png`);
			try {
				await capture(browser, { variant, state, size, file, warnings });
				console.log(`shot  ${file}`);
			} catch (error) {
				failures++;
				console.error(`FAIL  ${id} at ${size.width}x${size.height}: ${error.message.split("\n")[0]}`);
			}
		}
	}
	await browser.close();
	for (const w of warnings) console.warn(`warn  ${w}`);
	if (failures > 0) process.exitCode = 1;
}

function sizesOf(ownSizes) {
	return (opt.size ?? ownSizes ?? ["360x720", "1024x680"]).map((s) => {
		const m = /^(\d+)x(\d+)$/.exec(s);
		if (!m) fail(`Write a size as <width>x<height>, not "${s}".`);
		const [width, height] = [Number(m[1]), Number(m[2])];
		// A phone on its side is short. Only a prototype that names such a size has a frame for it.
		if (height < 500 && ownSizes?.includes("720x360")) return { width, height, frame: "landscape" };
		return { width, height, frame: width < 700 ? "phone" : "desktop" };
	});
}

// Film strips of the prototype's motions (motion.json): each motion's `strip` says how to get to the
// moment before it (`setup`, steps as in states.json) and what starts it (`trigger`).
async function film() {
	const sheetFile = join(root, name, "motion.json");
	if (!existsSync(sheetFile)) fail(`${name} has no motion.json yet.`);
	const { variant, states, sizes: ownSizes } = JSON.parse(readFileSync(join(root, name, "states.json"), "utf8"));
	const { motions } = JSON.parse(readFileSync(sheetFile, "utf8"));
	if (opt.list) {
		for (const m of motions) console.log(`${m.name}${m.strip?.sizes ? ` (${m.strip.sizes.join(", ")} only)` : ""}: ${m.moves}`);
		return;
	}
	for (const m of motions) if (m.strip?.state && !states[m.strip.state]) fail(`${m.name}: no state "${m.strip.state}" in states.json.`);
	for (const id of stateNames) if (!motions.some((m) => m.name === id)) fail(`No motion "${id}" in ${name}. Motions: ${motions.map((m) => m.name).join(", ")}`);
	const every = Number(opt.every ?? 40);
	if (!(every > 0)) fail("--every takes a number of ms.");
	const out = resolve(opt.out ?? join(tmpdir(), "prototype-strips", name));
	mkdirSync(out, { recursive: true });
	const browser = await playwright().chromium.launch({ proxy: proxy(), args: motionArgs });
	let failures = 0;
	const warnings = new Set();
	for (const motion of motions) {
		if (stateNames.length > 0 && !stateNames.includes(motion.name)) continue;
		if (!motion.strip) {
			console.log(`skip  ${motion.name}: no strip (${motion.noStrip ?? "not filmable"})`);
			continue;
		}
		for (const size of sizesOf(ownSizes)) {
			if (motion.strip.sizes && !motion.strip.sizes.includes(size.frame)) continue;
			const file = join(out, `${motion.name}-${size.width}x${size.height}.png`);
			try {
				const { page, frame, errors } = await openPage(browser, { variant, size, warnings });
				try {
					// The frame whole in the middle of the window, clear of the page's sticky bar, so no step
					// scrolls the page under the pointer or the bar over a frame.
					await frame.evaluate((el) => el.scrollIntoView({ block: "center" }));
					// `state` starts from a state in states.json; `setup` adds steps after it.
					for (const step of [...(states[motion.strip.state]?.steps ?? []), ...(motion.strip.setup ?? [])]) await run(page, frame, step, size.frame);
					// The pointer gets to what it clicks before the trigger, as a player's does: what hovering
					// starts is part of the scene, so the strip starts at the press.
					const press = motion.strip.trigger.find((step) => !step.only || step.only === size.frame);
					if (press?.click) await run(page, frame, { hover: press.click }, size.frame);
					await page.waitForTimeout(motion.strip.settle ?? 600);
					const result = await filmStrip(page, {
						trigger: async () => {
							for (const step of motion.strip.trigger) await run(page, frame, step, size.frame);
						},
						shoot: frame,
						out: file,
						every,
						until: motion.strip.until,
						only: motion.strip.only,
						restart: motion.strip.restart,
						crop: motion.strip.crop,
						still: motion.strip.still,
						max: motion.strip.max,
						title: `${name} · ${motion.name} · ${size.width}x${size.height}`,
					});
					writeFileSync(file.replace(/\.png$/, ".json"), `${JSON.stringify(result, null, "\t")}\n`);
					if (errors.length > 0) throw new Error(`the page threw: ${errors.join("; ")}`);
					console.log(`strip ${file} (${result.frames.length} frames to ${result.end} ms, from ${result.start} ms after the trigger)`);
				} finally {
					await page.close();
				}
			} catch (error) {
				failures++;
				console.error(`FAIL  ${motion.name} at ${size.width}x${size.height}: ${error.message.split("\n")[0]}`);
			}
		}
	}
	await browser.close();
	for (const w of warnings) console.warn(`warn  ${w}`);
	if (failures > 0) process.exitCode = 1;
}

// A page with the prototype at one size: the clock held, Math.random repeatable, the fonts loaded.
async function openPage(browser, { variant, size, warnings }) {
	// Wide enough for both frames side by side at their true size.
	const page = await browser.newPage({ viewport: { width: Math.max(1600, size.width + 600), height: size.height + 500 } });
	page.setDefaultTimeout(8000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	try {
		await page.clock.install({ time: 0 });
		await page.clock.pauseAt(1000);
		await page.addInitScript(() => {
			let n = 0;
			// The golden-ratio sequence: spread out like chance, the same on every run.
			Math.random = () => (0.5 + ++n * 0.618033988749895) % 1;
		});
		await page.goto(`${origin}/${name}/${query}#variant-${variant}`);
		const frame = page.locator(`#stage .${size.frame} .frame-body`).first();
		const fonts = await page.evaluate(async () => {
			// Load what the pages use now, or a late font shifts text that is already placed.
			const text = "Aa0 ×·→“”";
			await Promise.allSettled(["500 16px Fredoka", "600 16px Fredoka", "400 16px Nunito", "600 16px Nunito", "700 16px Nunito"].map((f) => document.fonts.load(f, text)));
			await document.fonts.ready;
			return ["Nunito", "Fredoka"].filter((f) => ![...document.fonts].some((x) => x.family.replaceAll('"', "") === f && x.status === "loaded"));
		});
		// Size the frame and let the page draw its scenes again, now with the fonts in place.
		await frame.evaluate((el, s) => {
			el.style.width = `${s.width}px`;
			el.style.height = `${s.height}px`;
			dispatchEvent(new Event("hashchange"));
		}, size);
		if (fonts.length > 0) warnings.add(`${fonts.join(" and ")} did not load from Google Fonts: text is in a fallback font, so widths and line breaks differ from the approved look.`);
		if (query !== "" && !(await page.waitForFunction(() => [...document.images].every((i) => i.complete)).then(() => page.evaluate(() => Object.values(globalThis.SPRITES).some((s) => s.real)))))
			warnings.add("No art loaded from the art address: every sprite is a placeholder.");
		return { page, frame, errors };
	} catch (error) {
		await page.close();
		throw error;
	}
}

async function capture(browser, { variant, state, size, file, warnings }) {
	const { page, frame, errors } = await openPage(browser, { variant, size, warnings });
	try {
		for (const step of state.steps) await run(page, frame, step, size.frame);
		await page.waitForTimeout(state.settle ?? 2000);
		// A building breathes for as long as it works: stop every endless loop at its start.
		await page.evaluate(() => {
			for (const a of document.getAnimations()) {
				if (a.effect?.getComputedTiming().iterations !== Infinity) continue;
				a.pause();
				a.currentTime = 0;
			}
		});
		await frame.screenshot({ path: file });
		if (errors.length > 0) throw new Error(`the page threw: ${errors.join("; ")}`);
	} finally {
		await page.close();
	}
}

// One step of a state. `only` limits it to the phone, landscape or desktop frame; `control` presses a control
// above the frames; the rest act inside the frame that is shot.
async function run(page, frame, step, frameName) {
	if (step.only && step.only !== frameName) return;
	if (step.control) return page.locator(step.control).click();
	if (step.click) {
		// Not locator.click(): it waits for aria-disabled to clear, and a refused tap is a state to show.
		await frame.locator(step.click).first().hover();
		await page.mouse.down();
		return page.mouse.up();
	}
	if (step.hover) return frame.locator(step.hover).first().hover();
	if (step.away) {
		// Over bare ground first, as a real pointer would pass, so a tooltip closes.
		const box = await frame.boundingBox();
		await page.mouse.move(box.x + box.width - 12, box.y + 90);
		return page.mouse.move(0, 0);
	}
	if (step.tick) return page.clock.runFor(step.tick);
	if (step.wait) return page.waitForTimeout(step.wait);
	if (step.drag) {
		// Press on the first, pass over the rest in turn, let go on the last.
		const points = [];
		for (const selector of step.drag) {
			const box = await frame.locator(selector).first().boundingBox();
			if (!box) throw new Error(`${selector} is not on screen`);
			points.push([box.x + box.width / 2, box.y + box.height / 2]);
		}
		await page.mouse.move(...points[0]);
		await page.mouse.down();
		for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 12 });
		if (!step.hold) await page.mouse.up();
		return;
	}
	throw new Error(`unknown step ${JSON.stringify(step)}`);
}

function playwright() {
	const from = [opt.repo, process.cwd(), root].filter(Boolean).flatMap((dir) => {
		const up = [];
		for (let d = resolve(dir); ; d = dirname(d)) {
			up.push(join(d, "apps/web/package.json"));
			if (d === dirname(d)) return up;
		}
	});
	for (const pkg of from) {
		try {
			return createRequire(pkg)("@playwright/test");
		} catch (error) {
			if (error.code !== "MODULE_NOT_FOUND") throw error;
		}
	}
	return fail("No Playwright found. Run this from a checkout of main after `pnpm install`, or pass --repo <that checkout>.");
}

// Chromium doesn't read the proxy variables itself; a sandbox or cloud session needs them for the
// fonts and the art.
function proxy() {
	const address = process.env.HTTPS_PROXY ?? process.env.https_proxy;
	if (!address) return undefined;
	const u = new URL(address);
	return { server: `${u.protocol}//${u.host}`, username: decodeURIComponent(u.username), password: decodeURIComponent(u.password), bypass: "127.0.0.1,localhost" };
}
