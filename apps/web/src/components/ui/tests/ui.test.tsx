import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	Badge,
	Button,
	Dialog,
	IconButton,
	Meter,
	Panel,
	Popover,
	showToast,
	ToastRegion,
} from "../index";

describe("Button", () => {
	it("is a button named by its text, with the default variant and size", () => {
		render(<Button>Plant</Button>);

		const button = screen.getByRole("button", { name: "Plant" });
		expect(button.getAttribute("data-variant")).toBe("secondary");
		expect(button.getAttribute("data-size")).toBe("md");
	});

	it("sets data-variant and data-size from its props", () => {
		render(
			<Button variant="danger" size="sm">
				Sell
			</Button>,
		);

		const button = screen.getByRole("button", { name: "Sell" });
		expect(button.getAttribute("data-variant")).toBe("danger");
		expect(button.getAttribute("data-size")).toBe("sm");
	});

	it("fires onPress on click, Enter and Space", async () => {
		const user = userEvent.setup();
		const onPress = vi.fn();
		render(<Button onPress={onPress}>Plant</Button>);

		await user.click(screen.getByRole("button"));
		expect(onPress).toHaveBeenCalledTimes(1);

		await user.keyboard("{Enter}");
		expect(onPress).toHaveBeenCalledTimes(2);

		await user.keyboard(" ");
		expect(onPress).toHaveBeenCalledTimes(3);
	});
});

describe("IconButton", () => {
	it("takes its accessible name from label", () => {
		render(
			<IconButton label="Close">
				<svg aria-hidden="true" />
			</IconButton>,
		);

		const button = screen.getByRole("button", { name: "Close" });
		expect(button.getAttribute("data-variant")).toBe("quiet");
		expect(button.getAttribute("data-size")).toBe("md");
	});

	it("fires onPress on click, Enter and Space", async () => {
		const user = userEvent.setup();
		const onPress = vi.fn();
		render(
			<IconButton label="Close" onPress={onPress}>
				<svg aria-hidden="true" />
			</IconButton>,
		);

		await user.click(screen.getByRole("button", { name: "Close" }));
		await user.keyboard("{Enter}");
		await user.keyboard(" ");

		expect(onPress).toHaveBeenCalledTimes(3);
	});
});

/** Three pulses of 1600 ms, `--duration-cue` (ADR-0010; admin, 4 Dec, #611). */
const threeCyclesMs = 4800;

describe("Badge", () => {
	it("shows its text with the neutral tone by default", () => {
		render(<Badge>New</Badge>);

		expect(screen.getByText("New").getAttribute("data-tone")).toBe("neutral");
	});

	it("sets data-tone from its prop", () => {
		render(<Badge tone="success">Done</Badge>);

		expect(screen.getByText("Done").getAttribute("data-tone")).toBe("success");
	});

	describe("attention pulse", () => {
		afterEach(() => {
			vi.useRealTimers();
			vi.unstubAllGlobals();
		});

		function stubMotion(isReduced: boolean) {
			vi.stubGlobal("matchMedia", (query: string) => ({
				matches: isReduced && query === "(prefers-reduced-motion: reduce)",
			}));
		}

		it("sets data-pulse for its first 3 cycles, then rests", () => {
			vi.useFakeTimers();
			stubMotion(false);
			render(<Badge tone="attention">Ready</Badge>);
			expect(screen.getByText("Ready").hasAttribute("data-pulse")).toBe(true);

			act(() => {
				vi.advanceTimersByTime(threeCyclesMs - 1);
			});
			expect(screen.getByText("Ready").hasAttribute("data-pulse")).toBe(true);

			act(() => {
				vi.advanceTimersByTime(1);
			});
			expect(screen.getByText("Ready").hasAttribute("data-pulse")).toBe(false);
		});

		it("never pulses under prefers-reduced-motion: reduce", () => {
			stubMotion(true);
			render(<Badge tone="attention">Ready</Badge>);

			expect(screen.getByText("Ready").hasAttribute("data-pulse")).toBe(false);
		});

		it("does not pulse for another tone", () => {
			stubMotion(false);
			render(<Badge tone="success">Done</Badge>);

			expect(screen.getByText("Done").hasAttribute("data-pulse")).toBe(false);
		});
	});
});

describe("Panel", () => {
	it("is a region named by its label", () => {
		render(<Panel label="Orders">Nothing yet.</Panel>);

		expect(screen.getByRole("region", { name: "Orders" }).textContent).toBe("Nothing yet.");
	});
});

describe("Meter", () => {
	it("is a meter named by its label that exposes its value and maximum", () => {
		render(<Meter label="Barn" value={30} max={50} />);

		const meter = screen.getByRole("meter", { name: "Barn" });
		expect(meter.getAttribute("aria-valuenow")).toBe("30");
		expect(meter.getAttribute("aria-valuemax")).toBe("50");
	});

	it("fills its track to the value's share of the maximum", () => {
		render(<Meter label="Barn" value={30} max={50} />);

		const fill = screen
			.getByRole("meter", { name: "Barn" })
			.querySelector<HTMLElement>("[data-meter-fill]");
		expect(fill?.style.width).toBe("60%");
	});

	it("shows and announces its valueLabel in place of the percentage", () => {
		render(<Meter label="Barn" value={30} max={50} valueLabel="30 of 50 goods" />);

		const meter = screen.getByRole("meter", { name: "Barn" });
		expect(meter.getAttribute("aria-valuetext")).toBe("30 of 50 goods");
		expect(meter.textContent).toContain("30 of 50 goods");
	});
});

describe("Dialog", () => {
	it("is a modal dialog named by its title", () => {
		render(
			<Dialog title="Sell goods" isOpen onOpenChange={vi.fn()}>
				<Button>Confirm</Button>
			</Dialog>,
		);

		expect(screen.getByRole("dialog", { name: "Sell goods" })).toBeTruthy();
	});

	it("keeps focus inside while open", async () => {
		const user = userEvent.setup();
		render(
			<>
				<Button>Outside</Button>
				<Dialog title="Sell goods" isOpen onOpenChange={vi.fn()}>
					<Button>Confirm</Button>
					<Button>Cancel</Button>
				</Dialog>
			</>,
		);

		for (let tab = 0; tab < 5; tab += 1) {
			await user.tab();
			expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
		}
	});

	it("asks to close from its close button, named for the dialog", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Dialog title="Sell goods" isOpen onOpenChange={onOpenChange}>
				<p>Three eggs.</p>
			</Dialog>,
		);

		await user.click(screen.getByRole("button", { name: "Close Sell goods" }));

		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("asks to close on Escape", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Dialog title="Sell goods" isOpen onOpenChange={onOpenChange}>
				<Button>Confirm</Button>
			</Dialog>,
		);

		await user.keyboard("{Escape}");

		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});

describe("Popover", () => {
	it("opens from its trigger and returns focus to it on close", async () => {
		const user = userEvent.setup();
		render(
			<Popover trigger={<Button>Info</Button>} label="Details">
				<p>Ripens in two minutes.</p>
			</Popover>,
		);
		expect(screen.queryByRole("dialog")).toBeNull();

		await user.click(screen.getByRole("button", { name: "Info" }));
		expect(screen.getByRole("dialog", { name: "Details" })).toBeTruthy();

		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		await waitFor(() => {
			expect(document.activeElement).toBe(screen.getByRole("button", { name: "Info" }));
		});
	});
});

describe("showToast", () => {
	it("announces the message in a live region", () => {
		render(<ToastRegion />);

		act(() => {
			showToast("Wheat planted.");
		});

		const region = screen.getByRole("region", { name: "Notifications" });
		const alert = screen.getByRole("alert");
		expect(alert.textContent).toBe("Wheat planted.");
		expect(region.contains(alert)).toBe(true);
	});
});
