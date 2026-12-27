import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { TipPicture } from "../index";

const line = "Turns milk into cream.";

function setup() {
	render(
		<>
			<TipPicture
				size="big"
				picture={<i />}
				name="Dairy"
				line={line}
				making={{ from: [<i key="milk">milk</i>], to: <i>cream</i> }}
			/>
			<TipPicture size="small" picture={<i />} mark="+2" name="2 more plots" line="Buy them." />
			<TipPicture size="small" picture={<i />} mark="up" name="Bigger barn" line="Holds 75." />
			<button type="button">Continue</button>
		</>,
	);
	return userEvent.setup();
}

const readTip = () => screen.queryByRole("tooltip")?.textContent ?? null;

describe("TipPicture (#1486)", () => {
	it("is a button named with its name and its line, the big one's name also under it", () => {
		setup();

		expect(screen.getByRole("button", { name: `Dairy. ${line}` }).textContent).toBe("Dairy");
		expect(screen.getByRole("button", { name: "2 more plots. Buy them." }).textContent).toBe("+2");
	});

	it("draws an arrow for an upgrade", () => {
		setup();

		expect(screen.getByRole("button", { name: /^Bigger barn/ }).querySelector("svg")).toBeTruthy();
	});

	it("opens its tooltip on a tap, with what goes in and what comes out, and closes on the second", async () => {
		const user = setup();
		const dairy = screen.getByRole("button", { name: /^Dairy/ });

		await user.pointer({ keys: "[TouchA]", target: dairy });
		expect(readTip()).toBe(`Dairy${line}milkcream`);

		await user.pointer({ keys: "[TouchA]", target: dairy });
		expect(readTip()).toBeNull();
	});

	it("closes on a tap elsewhere", async () => {
		const user = setup();
		await user.pointer({
			keys: "[TouchA]",
			target: screen.getByRole("button", { name: /^Dairy/ }),
		});

		await user.click(screen.getByRole("button", { name: "Continue" }));
		expect(readTip()).toBeNull();
	});

	it("opens on keyboard focus, and Escape closes it", async () => {
		const user = setup();

		await user.tab();
		expect(readTip()).toContain("Dairy");

		await user.keyboard("{Escape}");
		expect(readTip()).toBeNull();
	});
});
