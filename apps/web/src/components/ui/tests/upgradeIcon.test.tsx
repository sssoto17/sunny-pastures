import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { setUpServedArt } from "@/client/sprites/tests/servedArt";

import { UpgradeIcon } from "../index";

describe("UpgradeIcon (#1580)", () => {
	const { serveFrom, settle } = setUpServedArt();

	it("draws each button's own arrow until the art has decoded, then the same art on both", async () => {
		const url = serveFrom("upgrade", "upgrade.webp");
		const { container } = render(
			<>
				<UpgradeIcon arrow={<b>one</b>} />
				<UpgradeIcon arrow={<b>two</b>} />
			</>,
		);
		expect(container.textContent).toBe("onetwo");

		await settle(url, true);
		expect(Array.from(container.querySelectorAll("img"), ({ src }) => src)).toEqual([url, url]);
		expect(container.textContent).toBe("");
	});
});
