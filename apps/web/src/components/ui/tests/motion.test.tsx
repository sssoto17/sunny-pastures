import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { artUrl } from "@/client/art/tests/artUrl";

import {
	BellToken,
	CarriedGood,
	CoinFountain,
	Flight,
	GoodsToken,
	HoverCard,
	RisingGoods,
	RisingWords,
	SpriteButton,
	spritePartClass,
	Tally,
	TileButton,
	ToolCursor,
	type ScreenPoint,
} from "../index";

// The map's goods and coins (#1054): the atoms that move. jsdom runs no CSS animation, so these
// read the classes and custom properties the keyframes use, and the timers that end each effect.

describe("GoodsToken", () => {
	it("is a button named in words, fanning at most three pictures with ×n beside them", async () => {
		const onPress = vi.fn();
		render(
			<GoodsToken
				label="Collect 4 bread from the bakery"
				pictures={["a", "b", "c", "d"].map((id) => (
					<i key={id}>{id}</i>
				))}
				count={4}
				onPress={onPress}
			/>,
		);

		const token = screen.getByRole("button", { name: "Collect 4 bread from the bakery" });
		expect(token.querySelectorAll("[data-piece]")).toHaveLength(3);
		expect(token.textContent).toContain("×4");
		await userEvent.setup().click(token);
		expect(onPress).toHaveBeenCalledOnce();
	});

	it("shows no ×n for one piece", () => {
		render(<GoodsToken label="Collect 1 egg" pictures={[<i key="e">e</i>]} count={1} />);

		expect(screen.getByRole("button").textContent).not.toContain("×");
	});

	it("waves its pictures one after another, 90 ms apart, for every player", () => {
		render(
			<GoodsToken label="Collect 2 eggs" pictures={[<i key="a" />, <i key="b" />]} count={2} />,
		);

		const pieces = [...screen.getByRole("button").querySelectorAll<HTMLElement>("[data-piece]")];
		expect(pieces.every((piece) => piece.className.includes("goods-wave"))).toBe(true);
		expect(pieces.map((piece) => piece.style.animationDelay)).toEqual(["0ms", "90ms"]);
	});

	it("keeps a 44 px tap area and grows back as the map zooms out", () => {
		render(<GoodsToken label="Collect 1 egg" pictures={[]} count={1} />);

		const token = screen.getByRole("button");
		expect(token.className).toContain("min-h-11");
		expect(token.className).toContain("min-w-11");
		expect(token.parentElement?.style.scale).toBe("max(1, calc(1 / var(--map-zoom, 1)))");
	});

	it("pops and shakes its pill, keeping one button, so focus stays on it", () => {
		const { rerender } = render(
			<GoodsToken label="Collect 1 egg" pictures={[]} count={1} motion="pop" />,
		);
		const token = screen.getByRole("button");
		expect(token.querySelector("[data-pill]")?.className).toContain("token-pop");

		rerender(
			<GoodsToken label="Collect 1 egg" pictures={[]} count={1} motion="shake" motionKey={2} />,
		);
		expect(screen.getByRole("button")).toBe(token);
		expect(token.querySelector("[data-pill]")?.className).toContain("token-shake");
	});
});

describe("BellToken (#1275)", () => {
	const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("is a button named in words that a tap or Enter presses", async () => {
		const onPress = vi.fn();
		render(<BellToken label="Orders: 2 orders ready to deliver" onPress={onPress} />);

		const bell = screen.getByRole("button", { name: "Orders: 2 orders ready to deliver" });
		const user = userEvent.setup();
		await user.click(bell);
		bell.focus();
		await user.keyboard("{Enter}");
		expect(onPress).toHaveBeenCalledTimes(2);
	});

	it("is the goods token's pill, keeping 44 px at every zoom, grown from its middle", () => {
		render(<BellToken label="Orders" />);

		const bell = screen.getByRole("button");
		expect(bell.className).toContain("min-h-11");
		expect(bell.className).toContain("min-w-11");
		expect(bell.querySelector("[data-pill]")?.className).toContain("shadow-raised");
		expect(bell.parentElement?.style.scale).toBe("max(1, calc(1 / var(--map-zoom, 1)))");
		expect(bell.parentElement?.style.transformOrigin).toBe("center");
	});

	it("draws the pack's bell from the manifest, or its placeholder once the art fails (#1353)", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/v3");
		render(<BellToken label="Orders" />);

		const picture = screen.getByRole("button").querySelector("img");
		expect(picture?.getAttribute("src")).toBe(
			artUrl("icons/bell.webp", "https://art.example.test/v4"),
		);
		// Decoration: the button's name is the bell's only name.
		expect(picture?.getAttribute("alt")).toBe("");
		if (picture !== null) fireEvent.error(picture);
		expect(picture?.getAttribute("src")).toBe("/sprites/placeholder/icons/bell.svg");
	});

	it("mirrors the bell, with no tilt of its own, and rings it every 4 s, first 1 s in, for every player", () => {
		render(<BellToken label="Orders" />);

		const ringing = screen.getByRole("button").querySelector("img");
		// The picture's own tilt, leaning the other way (#1364): the mirror sits on the picture itself,
		// inside the ring's swing, so the ring keeps its direction.
		expect(ringing?.getAttribute("class")).toContain("-scale-x-100");
		expect(ringing?.closest("[data-pill]")?.innerHTML).not.toContain("rotate-");
		expect(ringing?.getAttribute("class")).toContain("size-7");
		expect(ringing?.getAttribute("class")).toContain(
			"animate-[feed-ring_4s_var(--ease-in-out)_1s_infinite]",
		);
		expect(ringing?.getAttribute("class")).not.toContain("motion-safe");
		expect(css).toMatch(/@keyframes feed-ring \{/);
	});

	it("pops its pill as the goods token does, the button staying", () => {
		const { rerender } = render(<BellToken label="Orders" />);
		const bell = screen.getByRole("button");

		rerender(<BellToken label="Orders" motion="pop" />);
		expect(screen.getByRole("button")).toBe(bell);
		expect(bell.querySelector("[data-pill]")?.className).toContain("token-pop");
	});
});

describe("SpriteButton", () => {
	// jsdom runs no CSS transition, so these read the classes that set the hover and its timing.
	const renderPiece = (variant: "piece" | "plot") => {
		const { unmount } = render(
			<SpriteButton variant={variant}>
				<img alt="Bakery" src="/bakery.svg" />
			</SpriteButton>,
		);
		const classes = screen.getByRole("button").className.split(" ");
		unmount();
		return classes;
	};

	it("brightens every piece by the plots' amount on hover, and lifts none (#1189)", () => {
		const pieces = [renderPiece("piece"), renderPiece("plot")];

		for (const classes of pieces) {
			expect(classes).toEqual(
				expect.arrayContaining(["data-hovered:brightness-110", "data-hovered:saturate-105"]),
			);
			expect(classes.filter((name) => /(hovered|pressed).*translate/.test(name))).toEqual([]);
		}
	});

	it("fades its brightening over 240 ms in-out for every player; the lift keeps 150 ms", () => {
		const classes = renderPiece("piece");

		const transition = classes.find((name) => name.startsWith("[transition:"));
		expect(transition).toBe(
			"[transition:filter_var(--duration-base)_var(--ease-in-out),translate_var(--duration-fast)_var(--ease-out)]",
		);
		expect(
			classes.some((name) => name.startsWith("motion-safe:") && name.includes("transition")),
		).toBe(false);
	});

	it("lights a part with its button: the button's filter, faded the same, on data-lit (#1291)", () => {
		const button = renderPiece("piece");
		const part = spritePartClass.split(" ");

		expect(part).toEqual(
			expect.arrayContaining(["data-lit:brightness-110", "data-lit:saturate-105"]),
		);
		expect(button).toEqual(expect.arrayContaining(part.filter((name) => name.startsWith("data-"))));
		expect(part).toContain("[transition:filter_var(--duration-base)_var(--ease-in-out)]");
	});

	it("lifts an open plot 6 px over a warm shadow that fades in with the brightening", () => {
		const classes = renderPiece("plot");

		expect(classes).toEqual(
			expect.arrayContaining([
				"aria-expanded:-translate-y-1.5",
				"aria-expanded:brightness-110",
				"aria-expanded:saturate-105",
				"aria-expanded:drop-shadow-[0_8px_10px_rgb(60_40_20/0.28)]",
			]),
		);
	});
});

describe("RisingWords", () => {
	it("is bold white large text with the warm text shadow, its picture shadowed too (#1133)", () => {
		render(<RisingWords icon={<i data-testid="coin" />}>+18</RisingWords>);

		const classes = screen.getByText("+18").className.split(" ");
		expect(classes).toEqual(
			expect.arrayContaining(["font-bold", "text-lg", "text-[#fff]", "text-shadow-rise"]),
		);
		// The picture takes the same warm shadow at a lower opacity; forced colours drop both.
		expect(classes).toEqual(
			expect.arrayContaining([
				"[&_img]:drop-shadow-rise",
				"[&_svg]:drop-shadow-rise",
				"forced-colors:text-[CanvasText]",
				"forced-colors:text-shadow-none",
			]),
		);
		expect(classes).not.toContain("text-ink");
	});

	it("is decoration, in the danger red when it says no", () => {
		render(<RisingWords tone="danger">Barn full!</RisingWords>);

		const words = screen.getByText("Barn full!");
		expect(words.getAttribute("aria-hidden")).toBe("true");
		expect(words.className).toContain("text-danger");
		expect(words.className).toContain("words-rise-slow");
		// On a linen plate, since the danger red is under AA on the grass.
		expect(words.className).toContain("bg-card");
	});
});

describe("RisingGoods", () => {
	it("shows each good's picture and +n, with no goods name, as decoration (#1133)", () => {
		const { container } = render(<RisingGoods goods={["bread", "bread", "cream"]} />);

		const words = container.firstElementChild;
		expect(words?.getAttribute("aria-hidden")).toBe("true");
		expect(words?.textContent).toBe("+2+1");
		const pictures = [...container.querySelectorAll("img")];
		expect(pictures.map((picture) => picture.getAttribute("src"))).toEqual([
			"/sprites/placeholder/bread.svg",
			"/sprites/placeholder/cream.svg",
		]);
		expect(pictures.every((picture) => picture.getAttribute("alt") === "")).toBe(true);
	});
});

describe("Flight", () => {
	it("flies at the prototype's speed, 650 ms per 320 px, within 650 and 1,400 ms (#1164)", () => {
		// [the flight's length in px, the duration it takes]; 288 by 384 checks it is the straight line.
		const cases: readonly (readonly [ScreenPoint, string])[] = [
			[{ x: 0, y: 0 }, "650ms"],
			[{ x: 160, y: 0 }, "650ms"],
			[{ x: 320, y: 0 }, "650ms"],
			[{ x: 288, y: 384 }, "975ms"],
			[{ x: 640, y: 0 }, "1300ms"],
			[{ x: 690, y: 0 }, "1400ms"],
			[{ x: 0, y: 2000 }, "1400ms"],
		];
		const durations = cases.map(([to]) => {
			const { unmount } = render(
				<Flight from={{ x: 0, y: 0 }} to={to} pieces={[<i key="a" />]} onLand={vi.fn()} />,
			);
			const root = document.querySelector<HTMLElement>("[data-flight]");
			const duration = root?.style.getPropertyValue("--duration-fly");
			unmount();
			return duration;
		});

		expect(durations).toEqual(cases.map(([, duration]) => duration));
	});

	it("keeps globals.css's Fly token at the shortest flight's duration (#1133, #1164)", () => {
		render(
			<Flight
				from={{ x: 0, y: 0 }}
				to={{ x: 1, y: 1 }}
				pieces={[<i key="a" />]}
				onLand={vi.fn()}
			/>,
		);

		const root = document.querySelector<HTMLElement>("[data-flight]");
		expect(root?.style.getPropertyValue("--duration-fly")).toBe("650ms");
		expect(readGlobalsCss()).toMatch(/--duration-fly: 650ms;/);
	});

	it("fans the pieces 16 px apart 12 px up, sends them 110 ms apart and lands after the last", () => {
		vi.useFakeTimers();
		try {
			const onLand = vi.fn();
			render(
				<Flight
					from={{ x: 100, y: 300 }}
					to={{ x: 420, y: 300 }}
					pieces={[<i key="a" />, <i key="b" />, <i key="c" />]}
					onLand={onLand}
				/>,
			);

			const pieces = [...document.querySelectorAll<HTMLElement>("[data-flight] > span")];
			expect(pieces.map((piece) => piece.style.animationDelay)).toEqual(["0ms", "110ms", "220ms"]);
			expect(pieces.map((piece) => [piece.style.left, piece.style.top])).toEqual([
				["84px", "288px"],
				["100px", "288px"],
				["116px", "288px"],
			]);
			// Each piece flies from its own start to the tile's middle, peaking 110 px above the higher end.
			expect(pieces.map((piece) => piece.style.getPropertyValue("--fly-x"))).toEqual([
				"336px",
				"320px",
				"304px",
			]);
			expect(pieces.every((piece) => piece.style.getPropertyValue("--fly-y") === "12px")).toBe(
				true,
			);
			expect(pieces.every((piece) => piece.style.getPropertyValue("--fly-peak") === "-110px")).toBe(
				true,
			);
			// One element on one path: a translate utility would lose to the keyframes' fill.
			expect(pieces.every((piece) => piece.className.includes("fly-path"))).toBe(true);
			expect(pieces.every((piece) => !/(^|\s)-?translate-/.test(piece.className))).toBe(true);

			// 650 ms for 320 px, and the last piece leaves 220 ms after the first.
			act(() => {
				vi.advanceTimersByTime(869);
			});
			expect(onLand).not.toHaveBeenCalled();
			act(() => {
				vi.advanceTimersByTime(1);
			});
			expect(onLand).toHaveBeenCalledOnce();
		} finally {
			vi.useRealTimers();
		}
	});

	it("moves along the quadratic Bézier, eased once along the path, shrinking to 55% (#1164)", () => {
		const stops = readFlyPathStops();

		expect(stops).toHaveLength(15);
		stops.forEach((stop) => {
			const along = stop.across;
			expect(easeInOut(stop.offset)).toBeCloseTo(along, 3);
			expect(stop.peak).toBeCloseTo(2 * along * (1 - along), 3);
			expect(stop.down).toBeCloseTo(along * along, 3);
			expect(stop.scale).toBeCloseTo(1 - 0.45 * along, 3);
		});
		expect(stops.at(-1)).toMatchObject({ offset: 1, across: 1, scale: 0.55, opacity: 0.5 });
		expect(stops.filter((stop) => stop.opacity === 0.5).map((stop) => stop.across)).toEqual([
			0.9286, 1,
		]);
		expect(readKeyframes("fly-path")).not.toContain("rotate");
	});
});

/** globals.css, where the keyframes live. */
function readGlobalsCss(): string {
	return readFileSync(join(import.meta.dirname, "../../../app/globals.css"), "utf8");
}

function readKeyframes(name: string): string {
	const css = readGlobalsCss();
	const start = css.indexOf(`@keyframes ${name} {`);
	return css.slice(start, css.indexOf("\n}", start));
}

interface FlyPathStop {
	readonly offset: number;
	readonly across: number;
	readonly peak: number;
	readonly down: number;
	readonly scale: number;
	readonly opacity: number;
}

/** Each stop of `fly-path`: its time and the weights on the path's three points. */
function readFlyPathStops(): readonly FlyPathStop[] {
	const pattern =
		/([\d.]+)% \{\s*translate: calc\(-50% \+ ([\d.]+) \* var\(--fly-x\)\)\s+calc\(-50% \+ ([\d.]+) \* var\(--fly-peak\) \+ ([\d.]+) \* var\(--fly-y\)\);\s*scale: ([\d.]+);(?:\s*opacity: ([\d.]+);)?/g;
	return [...readKeyframes("fly-path").matchAll(pattern)].map((match) => ({
		offset: Number(match[1]) / 100,
		across: Number(match[2]),
		peak: Number(match[3]),
		down: Number(match[4]),
		scale: Number(match[5]),
		opacity: match[6] === undefined ? 1 : Number(match[6]),
	}));
}

/** The prototype's `cubic-bezier(0.45, 0, 0.55, 1)` at a time from 0 to 1. */
function easeInOut(time: number): number {
	const curve = (s: number, a: number, b: number) =>
		3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s ** 2 * b + s ** 3;
	let low = 0;
	let high = 1;
	for (let step = 0; step < 50; step += 1) {
		const middle = (low + high) / 2;
		if (curve(middle, 0.45, 0.55) < time) low = middle;
		else high = middle;
	}
	return curve(low, 0, 1);
}

describe("CoinFountain", () => {
	it("springs 12 coins and is done after 850 ms", () => {
		vi.useFakeTimers();
		try {
			const onDone = vi.fn();
			render(<CoinFountain at={{ x: 50, y: 50 }} onDone={onDone} />);

			expect(document.querySelectorAll("[data-fountain] svg")).toHaveLength(12);
			const coins = [...document.querySelectorAll<HTMLElement>("[data-fountain] > span")];
			expect(coins.every((coin) => coin.className.includes("fly-across"))).toBe(true);
			expect(coins.every((coin) => !/(^|\s)-?translate-/.test(coin.className))).toBe(true);
			act(() => {
				vi.advanceTimersByTime(850);
			});
			expect(onDone).toHaveBeenCalledOnce();
		} finally {
			vi.useRealTimers();
		}
	});

	it("bursts as a loose spray: staggered, irregular and turning, never a shape (#1135)", () => {
		render(<CoinFountain at={{ x: 50, y: 50 }} onDone={vi.fn()} />);

		const root = document.querySelector<HTMLElement>("[data-fountain]");
		const flyMs = readMs(root?.style.getPropertyValue("--fountain-fly"));
		const coins = [...document.querySelectorAll<HTMLElement>("[data-fountain] > span")].map(
			(across) => {
				const arc = across.firstElementChild as HTMLElement;
				expect(arc.style.animationDelay).toBe(across.style.animationDelay);
				return {
					x: readPx(across.style.getPropertyValue("--fly-x")),
					peak: readPx(arc.style.getPropertyValue("--fly-peak")),
					y: readPx(arc.style.getPropertyValue("--fly-y")),
					turn: Number.parseFloat(arc.style.getPropertyValue("--fly-turn")),
					delay: readMs(across.style.animationDelay),
				};
			},
		);

		expect(coins).toHaveLength(12);
		const delays = coins.map((coin) => coin.delay);
		expect(new Set(delays).size).toBe(12);
		expect(Math.max(...delays)).toBeLessThanOrEqual(200);
		expect(Math.max(...delays) + flyMs).toBeGreaterThanOrEqual(800);
		expect(Math.max(...delays) + flyMs).toBeLessThanOrEqual(850);
		expect(coins.every((coin) => coin.turn !== 0)).toBe(true);
		expect(nearestToLine(coins.map((coin) => [coin.x, coin.peak]))).toBeGreaterThanOrEqual(2);
		expect(nearestToLine(coins.map((coin) => [coin.x, coin.y]))).toBeGreaterThanOrEqual(2);
	});
});

function readPx(value: string | undefined): number {
	return Number.parseFloat(value?.replace("px", "") ?? "");
}

function readMs(value: string | undefined): number {
	return Number.parseFloat(value?.replace("ms", "") ?? "");
}

/** The smallest distance, in px, of any point from the line through two others. */
function nearestToLine(points: readonly (readonly [number, number])[]): number {
	let nearest = Number.POSITIVE_INFINITY;
	points.forEach((a, i) => {
		points.slice(i + 1).forEach((b, j) => {
			points.slice(i + j + 2).forEach((c) => {
				const twiceArea = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
				const longest = Math.max(
					Math.hypot(b[0] - a[0], b[1] - a[1]),
					Math.hypot(c[0] - a[0], c[1] - a[1]),
					Math.hypot(c[0] - b[0], c[1] - b[1]),
				);
				nearest = Math.min(nearest, twiceArea / longest);
			});
		});
	});
	return nearest;
}

describe("bumps", () => {
	it("bumps a Tally's pill, and a TileButton's tile as the prototype's Storage tile does (#1164)", () => {
		render(
			<>
				<Tally label="18 coins" value="18" icon={null} bumpKey="18" />
				<TileButton label="Storage" icon={null} bump={1} />
			</>,
		);

		expect(screen.getByText("18 coins").parentElement?.className).toContain("piece-bump");
		const tile = screen.getByRole("button", { name: "Storage" }).firstElementChild;
		expect(tile?.className).toContain("animate-[tile-bump_var(--duration-base)_linear]");
		// To 1.1 and back, eased out over the whole bump: split where the ease reaches half way.
		const bump = readKeyframes("tile-bump");
		expect(bump).toMatch(/13\.1% \{\s*scale: 1\.1;/);
		expect(bump.match(/animation-timing-function: cubic-bezier/g)).toHaveLength(2);
	});

	it("leaves them still otherwise", () => {
		render(
			<>
				<Tally label="18 coins" value="18" icon={null} />
				<TileButton label="Storage" icon={null} />
			</>,
		);

		expect(screen.getByText("18 coins").parentElement?.className).not.toContain("piece-bump");
		const tile = screen.getByRole("button", { name: "Storage" }).firstElementChild;
		expect(tile?.className).not.toContain("tile-bump");
	});
});

describe("CarriedGood", () => {
	it("shows the good's picture at a bubble's size, and fades and shakes once refused, the shake only when motion is allowed", () => {
		const { container, rerender } = render(<CarriedGood id="wheat" isRefused={false} />);
		const carried = container.firstElementChild;

		expect(carried?.querySelector("img")?.className).toContain("size-10");
		expect(carried?.className).not.toContain("token-shake");
		rerender(<CarriedGood id="wheat" isRefused />);
		expect(carried?.getAttribute("data-refused")).toBe("true");
		expect(carried?.className).toContain("opacity-50");
		expect(carried?.className).toContain("motion-safe:animate-[token-shake");
	});
});

describe("ToolCursor", () => {
	it("shows the tool at the size it is given, and pulses for every player only while asked to", () => {
		const { container, rerender } = render(<ToolCursor id="pitchfork" size={128} isPulsing />);
		const tool = container.firstElementChild;

		expect(tool?.querySelector("img")?.getAttribute("src")).toMatch(/props\/pitchfork/);
		expect(tool?.querySelector("img")?.style.width).toBe("128px");
		// The map's own motion, so no `motion-safe:` (DESIGN.md, The Still Stall Rule).
		expect(tool?.className).toMatch(/(^| )animate-\[cue-pulse/);
		rerender(<ToolCursor id="pitchfork" size={128} isPulsing={false} />);
		expect(tool?.className).not.toContain("animate-");
	});
});

describe("HoverCard", () => {
	const discBox =
		"7px calc(100% - var(--card-disc) - 11px) calc(100% - var(--card-disc) - 11px) 7px round";
	const card = (isClosing?: boolean) => (
		<HoverCard
			label="Bakery"
			disc={<i />}
			title="Bakery"
			line="Idle"
			{...(isClosing === undefined ? {} : { isClosing })}
		/>
	);

	it("grows out of its disc as the prototype's rounded box, its contents fading in late (#1173)", () => {
		render(card());

		const root = screen.getByRole("group", { name: "Bakery" });
		expect(root.className).toContain("animate-[card-grow_260ms_cubic-bezier(.3,0,.15,1)]");
		// The words fade in; the disc, which the card opens out of, never does (#1558).
		expect(screen.getByText("Bakery").parentElement?.className).toContain("card-fade");
		expect(root.className).not.toContain("card-fade");
		// From a box 2 px wider all round than the disc, 9 px in, to the whole card. The disc is as
		// large as the map's zoom draws the badge (#1369).
		expect(root.className).toContain("[--card-disc:calc(3rem*var(--map-zoom,1))]");
		const grow = readKeyframes("card-grow");
		expect(grow).toContain(discBox);
		expect(grow).toContain("inset(0 round 24px)");
		// The prototype's ease-out over the whole fade, held at 0 until 30% of the way.
		expect(readKeyframes("card-fade")).toMatch(
			/19\.4% \{\s*opacity: 0;\s*animation-timing-function: cubic-bezier\(0\.256, 0\.421, 0\.668, 1\);/,
		);
	});

	it("shrinks back into its disc in 160 ms while it closes, and stays shrunk (#1173)", () => {
		const { rerender } = render(card(true));

		const root = screen.getByRole("group", { name: "Bakery" });
		expect(root.className).toContain("animate-[card-shrink_160ms_cubic-bezier(.4,0,1,1)_forwards]");
		expect(root.className).not.toContain("card-grow");
		expect(readKeyframes("card-shrink")).toContain(discBox);
		rerender(card(false));
		expect(root.className).toContain("card-grow");
	});
});
