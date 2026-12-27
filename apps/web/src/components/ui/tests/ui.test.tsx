import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	Badge,
	Button,
	Coin,
	Dialog,
	Flyout,
	IconButton,
	LoopPill,
	Meter,
	Panel,
	PictureList,
	Popover,
	ProfileButton,
	Reason,
	SheetDialog,
	showToast,
	SlotDisc,
	TabbedDialog,
	Tally,
	TileButton,
	ToastRegion,
	Tray,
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

describe("TileButton", () => {
	it("is a button named by its label, with only its picture shown", async () => {
		const user = userEvent.setup();
		const onPress = vi.fn();
		render(<TileButton label="Storage" icon={<svg aria-hidden="true" />} onPress={onPress} />);

		const button = screen.getByRole("button", { name: "Storage" });
		await user.click(button);
		await user.keyboard("{Enter}");

		expect(onPress).toHaveBeenCalledTimes(2);
	});

	it("shows an attention count as a badge and reads it in its name", () => {
		render(
			<TileButton
				label="Orders"
				icon={<svg aria-hidden="true" />}
				attention={{ count: 2, words: "to deliver" }}
			/>,
		);

		const button = screen.getByRole("button", { name: "Orders 2 to deliver" });
		expect(button.querySelector("[data-tone='attention']")?.textContent).toBe("2");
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

	it("sets data-lifted only when lifted, for a badge on the map (#1016)", () => {
		render(
			<>
				<Badge isLifted>On the map</Badge>
				<Badge>On a card</Badge>
			</>,
		);

		expect(screen.getByText("On the map").hasAttribute("data-lifted")).toBe(true);
		expect(screen.getByText("On a card").hasAttribute("data-lifted")).toBe(false);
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

describe("SlotDisc", () => {
	it("draws the running job plain, with a slim bar its name already says and the time under it (#1203)", () => {
		const { container } = render(
			<SlotDisc
				label="Bread, running, 2 min left"
				state="running"
				progress={0.25}
				caption="2 min"
			/>,
		);

		const disc = screen.getByRole("img", { name: "Bread, running, 2 min left" });
		expect(disc.className).not.toContain("conic-gradient");
		const bar = container.querySelector<HTMLElement>("[data-slot-bar]");
		expect(bar?.getAttribute("aria-hidden")).toBe("true");
		expect(bar?.querySelector<HTMLElement>("span")?.style.width).toBe("25%");
		expect(container.textContent).toBe("2 min");
	});

	it("gives only the running job a bar, and the other slots their word (#1203)", () => {
		const { container } = render(
			<>
				<SlotDisc label="Bread, waiting" state="waiting" caption="Next" />
				<SlotDisc label="Bread, done" state="done" caption="Ready" />
				<SlotDisc label="Free slot" state="free" caption="Add" onAdd={vi.fn()} />
			</>,
		);

		expect(container.querySelector("[data-slot-bar]")).toBeNull();
		expect(container.textContent).toBe("NextReadyAdd");
		expect(screen.getByRole("button", { name: "Free slot" })).toBeTruthy();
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

	describe("the warn tone (#1264)", () => {
		function renderFill(value: number, isWarning?: boolean) {
			render(<Meter label="Barn" value={value} max={100} {...(isWarning ? { warn: true } : {})} />);
			const fill = screen
				.getByRole("meter", { name: "Barn" })
				.querySelector<HTMLElement>("[data-meter-fill]");
			return fill?.className.split(" ") ?? [];
		}

		it.each([
			[0, "bg-success"],
			[79, "bg-success"],
			[80, "bg-warning"],
			[99, "bg-warning"],
			[100, "bg-danger"],
		])("at %i%% fills in %s", (value, colour) => {
			const classes = renderFill(value, true);

			expect(classes).toContain(colour);
			expect(
				["bg-success", "bg-warning", "bg-danger"].filter((tone) => classes.includes(tone)),
			).toEqual([colour]);
		});

		it("changes its fill's colour in 240 ms, eased out", () => {
			const classes = renderFill(80, true);

			expect(classes).toEqual(
				expect.arrayContaining(["transition-colors", "duration-(--duration-base)", "ease-out"]),
			);
		});

		it("also moves its fill to a new share in 400 ms, eased out, when it grows (#1265)", () => {
			render(<Meter label="Barn" value={50} max={75} warn grows />);
			const fill = screen
				.getByRole("meter", { name: "Barn" })
				.querySelector<HTMLElement>("[data-meter-fill]");

			expect(fill?.className.split(" ")).toEqual(
				expect.arrayContaining([
					"transition-[width,background-color]",
					"duration-[var(--duration-slow),var(--duration-base)]",
					"ease-out",
				]),
			);
			expect(fill?.className.split(" ")).not.toContain("transition-colors");
		});

		it("keeps the fill Highlight in forced colours", () => {
			expect(renderFill(100, true)).toEqual(
				expect.arrayContaining([
					"forced-colors:bg-[Highlight]",
					"forced-colors:forced-color-adjust-none",
				]),
			);
		});

		it("is off by default: a full meter stays hedge green, with no transition", () => {
			const classes = renderFill(100);

			expect(classes).toContain("bg-success");
			expect(classes).not.toContain("bg-danger");
			expect(classes).not.toContain("transition-colors");
		});
	});

	it("has an oatmeal track by default and a linen one on an oatmeal surface (#1264)", () => {
		render(
			<>
				<Meter label="Barn" value={30} max={50} />
				<Meter label="Silo" value={30} max={50} surface="inset" />
			</>,
		);
		const track = (name: string) =>
			screen
				.getByRole("meter", { name })
				.querySelector<HTMLElement>("[data-meter-track]")
				?.className.split(" ") ?? [];

		expect(track("Barn")).toContain("bg-inset");
		expect(track("Barn")).not.toContain("bg-card");
		expect(track("Silo")).toContain("bg-card");
		expect(track("Silo")).not.toContain("bg-inset");
	});

	describe("the inline variant (#1177)", () => {
		function renderInline() {
			render(
				<Meter
					variant="inline"
					label="Level 3"
					value={18}
					max={30}
					valueLabel="18 of 30 XP to Level 4"
					shortValue="18 / 30 XP"
				/>,
			);
			return screen.getByRole("meter", { name: "Level 3" });
		}

		it("is named by its label, with its valueLabel announced", () => {
			const meter = renderInline();

			expect(meter.getAttribute("aria-valuetext")).toBe("18 of 30 XP to Level 4");
			expect(meter.getAttribute("aria-valuemax")).toBe("30");
		});

		it("shows the short value twice, over the track and over the fill, hidden from assistive tech", () => {
			const meter = renderInline();

			const values = screen.getAllByText("18 / 30 XP");
			expect(values).toHaveLength(2);
			expect(values.every((value) => value.getAttribute("aria-hidden") === "true")).toBe(true);
			expect(meter.textContent).not.toContain("Level 3");
		});

		it("clips the fill's layer to the value's share of the maximum", () => {
			const fill = renderInline().querySelector<HTMLElement>("[data-meter-fill]");

			expect(fill?.style.clipPath).toBe("inset(0px 40% 0px 0px)");
		});
	});
});

describe("Flyout", () => {
	function FlyoutUnder({
		isPinned,
		onOpenChange = vi.fn(),
	}: {
		isPinned: boolean;
		onOpenChange?: (isOpen: boolean) => void;
	}) {
		const ref = useRef<HTMLButtonElement>(null);
		return (
			<>
				<button ref={ref} type="button">
					Robin
				</button>
				<Flyout
					triggerRef={ref}
					isOpen
					isPinned={isPinned}
					onOpenChange={onOpenChange}
					label="Level and XP"
				>
					<p>Earn 12 XP</p>
				</Flyout>
			</>
		);
	}

	it("is a dialog named by its label once pinned, and Escape closes it (#1177)", async () => {
		const onOpenChange = vi.fn();
		render(<FlyoutUnder isPinned onOpenChange={onOpenChange} />);

		expect(screen.getByRole("dialog", { name: "Level and XP" }).textContent).toBe("Earn 12 XP");
		await userEvent.keyboard("{Escape}");
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("is a card that takes no focus while a pointer holds it open", () => {
		render(<FlyoutUnder isPinned={false} />);

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(
			screen.getByRole("group", { name: "Level and XP" }).contains(document.activeElement),
		).toBe(false);
	});

	describe("lined up with a piece inside its trigger (#1245)", () => {
		const boxes = new Map<Element, { left: number; width: number }>();

		function FlyoutAligned({ isAligned }: { isAligned: boolean }) {
			const ref = useRef<HTMLButtonElement>(null);
			const meterRef = useRef<HTMLSpanElement>(null);
			return (
				<>
					<button ref={ref} type="button">
						Robin
						<span ref={meterRef} data-testid="meter" />
					</button>
					<Flyout
						triggerRef={ref}
						{...(isAligned ? { alignRef: meterRef } : {})}
						isOpen
						isPinned={false}
						onOpenChange={vi.fn()}
						label="Level and XP"
					>
						<p>Earn 12 XP</p>
					</Flyout>
				</>
			);
		}

		function placeBoxes(button: { left: number; width: number }, meter: typeof button) {
			boxes.set(screen.getByRole("button", { name: "Robin" }), button);
			boxes.set(screen.getByTestId("meter"), meter);
		}

		function findCard() {
			const card = screen.getByRole("group", { name: "Level and XP" }).parentElement;
			if (card === null) throw new Error("The flyout has no card.");
			return card;
		}

		afterEach(() => {
			boxes.clear();
			vi.restoreAllMocks();
		});

		/** Renders the card lined up with the meter, the two boxes placed before it measures. */
		function renderAligned(button: { left: number; width: number }, meter: typeof button) {
			vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
				this: HTMLElement,
			) {
				const box = boxes.get(this) ?? { left: 0, width: 0 };
				return DOMRect.fromRect({ x: box.left, y: 0, width: box.width, height: 10 });
			});
			const { rerender } = render(<FlyoutAligned isAligned={false} />);
			placeBoxes(button, meter);
			rerender(<FlyoutAligned isAligned />);
			return findCard();
		}

		/** How the card is sized: by the variables when lined up, or by its own 18 rem. */
		function readSizing(card: HTMLElement) {
			return {
				width: card.style.getPropertyValue("--flyout-width"),
				isOwnWidth: card.className.split(" ").includes("w-72"),
				usesVariables: card.className.includes("--flyout"),
			};
		}

		it("starts where the piece starts and is as wide as it, and follows a resize", () => {
			const card = renderAligned({ left: 16, width: 380 }, { left: 88, width: 298 });

			expect(card.style.getPropertyValue("--flyout-start")).toBe("72px");
			expect(card.style.getPropertyValue("--flyout-width")).toBe("298px");
			expect(card.className).toContain("w-(--flyout-width) translate-x-(--flyout-start)");

			placeBoxes({ left: 16, width: 400 }, { left: 88, width: 310 });
			act(() => {
				window.dispatchEvent(new Event("resize"));
			});
			expect(card.style.getPropertyValue("--flyout-width")).toBe("310px");
		});

		it("keeps its 18 rem width at the trigger's start while the piece is narrower, so it stays readable (WCAG 1.4.10)", () => {
			const card = renderAligned({ left: 16, width: 200 }, { left: 88, width: 200 });

			expect(readSizing(card)).toEqual({ width: "", isOwnWidth: true, usesVariables: false });
		});

		it("keeps the 18 rem width and no shift on a phone, and without a piece to line up with", () => {
			const card = renderAligned({ left: 16, width: 380 }, { left: 88, width: 298 });
			expect(card.className).toContain("phone:w-72 phone:translate-x-0");
			cleanup();

			render(<FlyoutAligned isAligned={false} />);
			expect(readSizing(findCard())).toEqual({ width: "", isOwnWidth: true, usesVariables: false });
		});
	});
});

describe("PictureList", () => {
	it("lists each picture's name, the picture hidden from assistive tech (#1177)", () => {
		render(
			<PictureList
				items={[
					{ key: "a", picture: <svg data-testid="a" />, name: "Strawberries" },
					{ key: "b", picture: <svg data-testid="b" />, name: "Dairy" },
				]}
			/>,
		);

		const items = screen.getAllByRole("listitem");
		expect(items.map((item) => item.textContent)).toEqual(["Strawberries", "Dairy"]);
		expect(screen.getByTestId("a").parentElement?.getAttribute("aria-hidden")).toBe("true");
	});
});

describe("ProfileButton", () => {
	function renderPanel(onPress = vi.fn()) {
		render(
			<ProfileButton
				label="Robin, Level 3, 12 XP to Level 4"
				initial="R"
				badge="3"
				title="Robin"
				value="18 / 30 XP"
				progress={0.6}
				onPress={onPress}
			/>,
		);
		return screen.getByRole("button", { name: "Robin, Level 3, 12 XP to Level 4" });
	}

	it("is one button named by its label, and calls onPress (#1177)", async () => {
		const onPress = vi.fn();
		const button = renderPanel(onPress);

		await userEvent.click(button);

		expect(onPress).toHaveBeenCalledTimes(1);
		expect(screen.getAllByRole("button")).toHaveLength(1);
	});

	it("shows the initial, the badge, the name and the value, hidden from assistive tech", () => {
		const button = renderPanel();
		const panel = button.closest<HTMLElement>("[data-player-panel]");
		if (panel === null) throw new Error("The panel isn't drawn.");

		for (const text of ["R", "3", "Robin", "18 / 30 XP"]) {
			expect(within(panel).getByText(text).closest("[aria-hidden]")).not.toBeNull();
		}
		expect(panel.textContent).toBe("R3Robin18 / 30 XP");
		expect(button.textContent).toBe("Robin18 / 30 XP");
	});

	it("makes the avatar a second button, named apart, that opens its own thing (#1249)", async () => {
		const onPress = vi.fn();
		const onAvatarPress = vi.fn();
		render(
			<ProfileButton
				label="Robin, Level 3, 12 XP to Level 4"
				initial="R"
				badge="3"
				title="Robin"
				value="18 / 30 XP"
				progress={0.6}
				onPress={onPress}
				avatar={{ label: "Your account", onPress: onAvatarPress }}
			/>,
		);

		const avatar = screen.getByRole("button", { name: "Your account" });
		expect(avatar.textContent).toBe("R3");
		await userEvent.click(avatar);
		expect(onAvatarPress).toHaveBeenCalledTimes(1);
		expect(onPress).not.toHaveBeenCalled();

		await userEvent.click(screen.getByRole("button", { name: "Robin, Level 3, 12 XP to Level 4" }));
		expect(onPress).toHaveBeenCalledTimes(1);
		expect(onAvatarPress).toHaveBeenCalledTimes(1);
		expect(screen.getAllByRole("button")).toHaveLength(2);
	});

	it("fills its bar to the progress, and never past either end", () => {
		const fill = (progress: number) => {
			cleanup();
			render(
				<ProfileButton label="P" initial="P" badge="1" title="P" value="" progress={progress} />,
			);
			return screen.getByRole("button").querySelector<HTMLElement>("[style]")?.style.width;
		};

		expect(fill(0.6)).toBe("60%");
		expect(fill(1.5)).toBe("100%");
		expect(fill(-1)).toBe("0%");
	});

	it("hands its bar's track to meterRef, for a card lined up with it (#1245)", () => {
		const meterRef = createRef<HTMLSpanElement>();
		render(
			<ProfileButton
				label="P"
				initial="P"
				badge="1"
				title="P"
				value=""
				progress={0.6}
				meterRef={meterRef}
			/>,
		);

		expect(meterRef.current?.querySelector<HTMLElement>("[style]")?.style.width).toBe("60%");
	});

	it("cuts a long name and never the value (#1132's Resolution)", () => {
		const button = renderPanel();

		expect(within(button).getByText("Robin").className).toContain("truncate");
		expect(within(button).getByText("18 / 30 XP").className).toContain("shrink-0");
	});
});

describe("Coin", () => {
	it("is a picture hidden from assistive tech, sized by its prop (#1051)", () => {
		const { container } = render(<Coin size="sm" />);

		const coin = container.querySelector("svg");
		expect(coin?.getAttribute("aria-hidden")).toBe("true");
		expect(coin?.getAttribute("data-size")).toBe("sm");
	});
});

describe("Reason", () => {
	it("says why a button is off as a short line of text (#1051)", () => {
		render(<Reason>Reach Level 3 to buy this.</Reason>);

		const reason = screen.getByText("Reach Level 3 to buy this.");
		expect(reason.tagName).toBe("P");
		expect(reason.className).not.toContain("text-muted");
	});
});

describe("Tally", () => {
	it("says its count in words and shows it short, beside its hidden picture", () => {
		render(<Tally label="1,234 coins" value="1,234" icon={<svg data-testid="coin" />} />);

		expect(screen.getByText("1,234 coins").className).toContain("sr-only");
		expect(screen.getByText("1,234").getAttribute("aria-hidden")).toBe("true");
		expect(screen.getByTestId("coin").parentElement?.getAttribute("aria-hidden")).toBe("true");
	});

	it("shows its count on a slim 36 px pill in the large size, with no minimum width (#1176)", () => {
		render(<Tally label="128,450 coins" value="128,450" icon={null} />);

		const classes = screen.getByText("128,450").parentElement?.className.split(" ") ?? [];
		expect(classes).toEqual(expect.arrayContaining(["h-9", "pr-3", "pl-7", "text-lg"]));
		expect(classes).not.toEqual(expect.arrayContaining(["h-11"]));
		expect(classes.filter((name) => name.includes("min-w-") && name !== "min-w-0")).toEqual([]);
	});
});

describe("LoopPill", () => {
	const needs = [{ id: "wheat", label: "Wheat: 1 of 3", picture: null, have: 1, amount: 3 }];

	it("stands raised in the panel, its Change chip on the inset so it stays readable (#1173)", () => {
		render(
			<LoopPill
				label="Bread, looped"
				picture={null}
				needs={needs}
				isStopped={false}
				onChange={vi.fn()}
			/>,
		);

		const pill = screen.getByRole("group", { name: "Bread, looped" }).className;
		expect(pill).toContain("shadow-raised");
		expect(pill).toContain("bg-card");
		expect(pill).not.toContain("bg-inset");
		const chip = screen.getByRole("button", { name: "Change the looped recipe" }).className;
		expect(chip).toContain("bg-inset");
		expect(chip).not.toContain("bg-card");
	});

	it("stays a flat oatmeal pill in the hover, where it has no chip", () => {
		render(<LoopPill label="Bread, looped" picture={null} needs={needs} isStopped={false} />);

		const pill = screen.getByRole("group", { name: "Bread, looped" }).className;
		expect(pill).toContain("bg-inset");
		expect(pill).not.toContain("shadow-raised");
	});

	it("keeps each of three counts on one line and wraps whole needs, evenly spaced (#1292)", () => {
		const three = ["flour", "egg", "butter"].map((id) => ({
			id,
			label: `${id}: 2 of 3`,
			picture: null,
			have: 2,
			amount: 3,
		}));
		render(<LoopPill label="Cake, looped" picture={null} needs={three} isStopped={false} />);

		const items = screen.getAllByRole("listitem");
		expect(items).toHaveLength(3);
		for (const item of items) {
			expect(item.className).toContain("whitespace-nowrap");
			expect(item.className).toContain("shrink-0");
		}
		const list = screen.getByRole("list").className.split(" ");
		expect(list).toContain("flex-wrap");
		expect(list).toContain("gap-3");
		expect(list.filter((name) => /^gap-[xy]-/.test(name))).toEqual([]);
	});
});

describe("Tray", () => {
	it("holds its controls in order", () => {
		render(
			<Tray>
				<IconButton label="Zoom in">+</IconButton>
				<IconButton label="Zoom out">-</IconButton>
			</Tray>,
		);

		const names = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));
		expect(names).toEqual(["Zoom in", "Zoom out"]);
	});
});

/** The one header every overlay shares (#1051): its title as an h3, then the × close beside it. */
function expectHeader(title: string) {
	const heading = screen.getByRole("heading", { name: title });
	const close = screen.getByRole("button", { name: `Close ${title}` });
	expect(heading.tagName).toBe("H3");
	expect(close.parentElement).toBe(heading.parentElement);
	expect(heading.nextElementSibling).toBe(close);
}

describe("Dialog", () => {
	it("is a modal dialog named by its title", () => {
		render(
			<Dialog title="Sell goods" isOpen onOpenChange={vi.fn()}>
				<Button>Confirm</Button>
			</Dialog>,
		);

		expect(screen.getByRole("dialog", { name: "Sell goods" })).toBeTruthy();
		expectHeader("Sell goods");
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

describe("SheetDialog", () => {
	it("is a modal named by its title, in the shared header", () => {
		render(
			<SheetDialog
				title="Orders"
				subtitle="2 ready to deliver"
				picture={<img alt="" />}
				isOpen
				onOpenChange={vi.fn()}
			>
				<p>Wheat</p>
			</SheetDialog>,
		);

		const dialog = screen.getByRole("dialog", { name: "Orders" });
		expect(screen.getByRole("heading", { name: "Orders" }).tagName).toBe("H3");
		expect(screen.getByRole("button", { name: "Close Orders" })).toBeTruthy();
		expect(screen.queryByRole("tab")).toBeNull();
		expect(dialog.textContent).toContain("Wheat");
		expect(dialog.textContent).toContain("2 ready to deliver");
	});

	it("asks to close from its close button", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<SheetDialog
				title="Orders"
				subtitle="2 ready to deliver"
				picture={<img alt="" />}
				isOpen
				onOpenChange={onOpenChange}
			>
				<p>Wheat</p>
			</SheetDialog>,
		);

		await user.click(screen.getByRole("button", { name: "Close Orders" }));

		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});

describe("TabbedDialog", () => {
	const tabs = [
		{ id: "barn", label: "Barn", icon: <svg />, content: <p>Eggs</p> },
		{ id: "silo", label: "Silo", icon: <svg />, content: <p>Wheat</p> },
	];

	it("is a modal named by its title, in the shared header, that opens on its default tab", () => {
		render(
			<TabbedDialog
				title="Storage"
				tabsLabel="Stores"
				tabs={tabs}
				defaultTab="barn"
				isOpen
				onOpenChange={vi.fn()}
			/>,
		);

		const dialog = screen.getByRole("dialog", { name: "Storage" });
		expect(dialog).toBeTruthy();
		expectHeader("Storage");
		expect(screen.getByRole("tab", { name: "Barn" }).getAttribute("aria-selected")).toBe("true");
		expect(screen.getByRole("tabpanel").textContent).toBe("Eggs");
		// Named apart from the dialog, so "Storage" isn't announced twice.
		expect(screen.getByRole("tablist", { name: "Stores" })).toBeTruthy();
	});

	it("shows a tab's name only while it is selected", async () => {
		const user = userEvent.setup();
		render(
			<TabbedDialog
				title="Storage"
				tabsLabel="Stores"
				tabs={tabs}
				defaultTab="barn"
				isOpen
				onOpenChange={vi.fn()}
			/>,
		);

		expect(screen.getByRole("tab", { name: "Silo" }).textContent).toBe("");

		await user.click(screen.getByRole("tab", { name: "Silo" }));

		expect(screen.getByRole("tab", { name: "Silo" }).textContent).toBe("Silo");
		expect(screen.getByRole("tab", { name: "Barn" }).textContent).toBe("");
		expect(screen.getByRole("tabpanel").textContent).toBe("Wheat");
	});

	it("asks to close from its close button", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<TabbedDialog
				title="Storage"
				tabsLabel="Stores"
				tabs={tabs}
				defaultTab="barn"
				isOpen
				onOpenChange={onOpenChange}
			/>,
		);

		await user.click(screen.getByRole("button", { name: "Close Storage" }));

		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});

describe("Popover", () => {
	it("opens from its trigger and returns focus to it on close", async () => {
		const user = userEvent.setup();
		render(
			<Popover trigger={<Button>Info</Button>} title="Details">
				<p>Ripens in two minutes.</p>
			</Popover>,
		);
		expect(screen.queryByRole("dialog")).toBeNull();

		await user.click(screen.getByRole("button", { name: "Info" }));
		expect(screen.getByRole("dialog", { name: "Details" })).toBeTruthy();
		expectHeader("Details");

		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		await waitFor(() => {
			expect(document.activeElement).toBe(screen.getByRole("button", { name: "Info" }));
		});
	});
});

describe("Popover controlled by its owner (#1345)", () => {
	it("shows only while its owner says so, and asks to open and close", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		const renderAt = (isOpen: boolean) => (
			<Popover
				trigger={<Button>Info</Button>}
				title="Details"
				open={isOpen}
				onOpenChange={onOpenChange}
			>
				<p>Ripens in two minutes.</p>
			</Popover>
		);
		const { rerender } = render(renderAt(false));

		await user.click(screen.getByRole("button", { name: "Info" }));
		expect(onOpenChange).toHaveBeenLastCalledWith(true);
		expect(screen.queryByRole("dialog")).toBeNull();

		rerender(renderAt(true));
		await user.click(screen.getByRole("button", { name: "Close Details" }));
		expect(onOpenChange).toHaveBeenLastCalledWith(false);
		expect(screen.getByRole("dialog", { name: "Details" })).toBeTruthy();

		rerender(renderAt(false));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("tells its owner as it opens and closes when it keeps its own state", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Popover trigger={<Button>Info</Button>} title="Details" onOpenChange={onOpenChange}>
				<p>Ripens in two minutes.</p>
			</Popover>,
		);

		await user.click(screen.getByRole("button", { name: "Info" }));
		expect(screen.getByRole("dialog", { name: "Details" })).toBeTruthy();
		await user.keyboard("{Escape}");

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
	});
});

describe("Popover's close", () => {
	it("closes the popover from its × (#1051)", async () => {
		const user = userEvent.setup();
		render(
			<Popover trigger={<Button>Info</Button>} title="Details">
				<p>Ripens in two minutes.</p>
			</Popover>,
		);

		await user.click(screen.getByRole("button", { name: "Info" }));
		await user.click(screen.getByRole("button", { name: "Close Details" }));

		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("Popover with its heading hidden (#1139)", () => {
	it("drops the whole header but keeps its name, and closes on Escape and an outside click", async () => {
		const user = userEvent.setup();
		render(
			<>
				<Popover trigger={<Button>Info</Button>} title="Plant on plot 1" isHeadingHidden>
					<p>Wheat</p>
				</Popover>
				<p>Outside</p>
			</>,
		);
		const trigger = screen.getByRole("button", { name: "Info" });

		await user.click(trigger);
		const dialog = screen.getByRole("dialog", { name: "Plant on plot 1" });
		expect(dialog.textContent).toBe("Wheat");
		expect(screen.queryByRole("heading")).toBeNull();
		expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();

		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		await waitFor(() => {
			expect(document.activeElement).toBe(trigger);
		});

		await user.click(trigger);
		expect(screen.getByRole("dialog")).toBeTruthy();
		await user.click(screen.getByText("Outside"));
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).toBeNull();
		});
	});
});

describe("showToast", () => {
	// The queue outlives a render, so each test dismisses its toasts before Testing Library unmounts
	// the region (`afterEach` hooks run in reverse, so this one runs first).
	afterEach(async () => {
		const user = userEvent.setup();
		for (const dismiss of screen.queryAllByRole("button", { name: "Dismiss" })) {
			await user.click(dismiss);
		}
	});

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

	it("is neutral when no tone is given (#847)", () => {
		render(<ToastRegion />);

		act(() => {
			showToast("Order delivered.");
		});

		const toast = screen.getByRole("alert").closest("[data-tone]");
		expect(toast?.getAttribute("data-tone")).toBe("neutral");
	});

	it.each([
		["neutral", "info", "Order delivered."],
		["success", "circle-check", "Wheat collected."],
		["danger", "circle-alert", "The silo is full. Sell some crops first."],
	] as const)("shows a %s toast with its own icon beside its words", (tone, iconName, message) => {
		render(<ToastRegion />);

		act(() => {
			showToast(message, { tone });
		});

		const alert = screen.getByRole("alert");
		expect(alert.textContent).toBe(message);
		const toast = alert.closest("[data-tone]");
		expect(toast?.getAttribute("data-tone")).toBe(tone);
		const icon = toast?.firstElementChild;
		expect(icon?.tagName).toBe("svg");
		expect(icon?.classList.contains(`lucide-${iconName}`)).toBe(true);
		expect(icon?.getAttribute("aria-hidden")).toBe("true");
	});

	it("keeps a danger toast up longer than a neutral one", () => {
		vi.useFakeTimers();
		try {
			render(<ToastRegion />);
			act(() => {
				showToast("Saved.");
				showToast("That plot is busy. Wait for the harvest.", { tone: "danger" });
			});

			act(() => {
				vi.advanceTimersByTime(6000);
			});
			expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
				"That plot is busy. Wait for the harvest.",
			]);

			act(() => {
				vi.advanceTimersByTime(3000);
			});
			expect(screen.queryAllByRole("alert")).toEqual([]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("sits above the bottom row and the home bar's inset, and under the top row on a phone (#847, #1177)", () => {
		render(<ToastRegion />);
		act(() => {
			showToast("Wheat planted.");
		});

		const region = screen.getByRole("region", { name: "Notifications" });
		expect(region.className).toContain(
			"bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4.75rem)]",
		);
		expect(region.className).toContain(
			"phone:top-[calc(max(0.75rem,env(safe-area-inset-top))+4.25rem)]",
		);
	});
});
