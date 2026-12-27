import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { popIn } from "../index";

/** A motion token's value in the stylesheet, such as `240ms`. */
function readToken(name: string): string | undefined {
	const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");
	return new RegExp(`${name}: ([^;]+);`).exec(css)?.[1];
}

describe("popIn (#1345)", () => {
	it("pops an element from 86% and 40% to full, with Base's duration and ease-out as the tokens have them", () => {
		const box = document.createElement("div");
		const animate = vi.fn();
		box.animate = animate;

		popIn(box);

		expect(animate).toHaveBeenCalledExactlyOnceWith(
			[
				{ scale: "0.86", opacity: 0.4 },
				{ scale: "1", opacity: 1 },
			],
			{
				duration: Number.parseInt(readToken("--duration-base") ?? "", 10),
				easing: readToken("--ease-out"),
			},
		);
	});

	it("leaves an element alone where the browser can't animate it", () => {
		const box = document.createElement("div");

		expect(() => {
			popIn(box);
		}).not.toThrow();
	});
});
