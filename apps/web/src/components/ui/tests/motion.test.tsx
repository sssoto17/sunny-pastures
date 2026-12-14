import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
	CarriedGood,
	CoinFountain,
	Flight,
	GoodsToken,
	RisingGoods,
	RisingWords,
	Tally,
	TileButton,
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
	it("flies for the named Fly duration, 850 ms, which globals.css holds too (#1133)", () => {
		render(
			<Flight
				from={{ x: 0, y: 0 }}
				to={{ x: 1, y: 1 }}
				pieces={[<i key="a" />]}
				onLand={vi.fn()}
			/>,
		);

		const root = document.querySelector<HTMLElement>("[data-flight]");
		expect(root?.style.getPropertyValue("--duration-fly")).toBe("850ms");
		const css = readFileSync(join(import.meta.dirname, "../../../app/globals.css"), "utf8");
		expect(css).toMatch(/--duration-fly: 850ms;/);
	});

	it("flies each piece from one point to the other, 140 ms apart, and lands after the last", () => {
		vi.useFakeTimers();
		try {
			const onLand = vi.fn();
			render(
				<Flight
					from={{ x: 100, y: 300 }}
					to={{ x: 400, y: 40 }}
					pieces={[<i key="a" />, <i key="b" />, <i key="c" />]}
					onLand={onLand}
				/>,
			);

			const pieces = [...document.querySelectorAll<HTMLElement>("[data-flight] > span")];
			expect(pieces.map((piece) => piece.style.animationDelay)).toEqual(["0ms", "140ms", "280ms"]);
			// Centred on its point by `fly-across` itself: a translate utility would lose to the keyframes.
			expect(pieces.every((piece) => !/(^|\s)-?translate-/.test(piece.className))).toBe(true);
			expect(pieces[0]?.style.getPropertyValue("--fly-x")).toBe("300px");
			expect(pieces[0]?.firstElementChild?.getAttribute("style")).toContain("--fly-y: -260px");

			// 850 ms for the last piece, which leaves 280 ms after the first.
			act(() => {
				vi.advanceTimersByTime(1129);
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
});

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
	it("bumps a Tally's pill and a TileButton's tile when asked", () => {
		render(
			<>
				<Tally label="18 coins" value="18" icon={null} bumpKey="18" />
				<TileButton label="Storage" icon={null} bump={1} />
			</>,
		);

		expect(screen.getByText("18 coins").parentElement?.className).toContain("piece-bump");
		const tile = screen.getByRole("button", { name: "Storage" }).firstElementChild;
		expect(tile?.className).toContain("piece-bump");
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
		expect(tile?.className).not.toContain("piece-bump");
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
