import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { placeBeside } from "../beside";
import { Dialog } from "../index";
import { getScrim, stubSheetWidth } from "./sheet";

const screenSize = { width: 1024, height: 680 };
const card = { width: 400, height: 360, openHeight: 360 };

/** A lot's box on screen, 200 by 100 px, with its top left corner at `left`, `top`. */
const lotAt = (left: number, top: number) => new DOMRect(left, top, 200, 100);

describe("placeBeside", () => {
	it("stands the card 12 px right of its lot, their middles level", () => {
		expect(placeBeside(lotAt(100, 300), card, screenSize)).toEqual({ left: 312, top: 170 });
	});

	it("flips to the lot's left where the right has no room", () => {
		expect(placeBeside(lotAt(700, 300), card, screenSize)).toEqual({ left: 288, top: 170 });
	});

	it("takes the roomier side and shifts onto the screen where neither side has room", () => {
		expect(placeBeside(lotAt(400, 300), card, screenSize).left).toBe(608);
		expect(placeBeside(lotAt(420, 300), card, screenSize).left).toBe(16);
	});

	it("shifts down from under the HUD's row, and up from the screen's bottom", () => {
		expect(placeBeside(lotAt(100, 80), card, screenSize).top).toBe(76);
		expect(placeBeside(lotAt(100, 600), card, screenSize).top).toBe(304);
	});

	it("keeps its top as its content grows, until its bottom meets the screen's", () => {
		const grown = { ...card, height: 460 };
		expect(placeBeside(lotAt(100, 300), grown, screenSize).top).toBe(170);
		expect(placeBeside(lotAt(100, 400), grown, screenSize).top).toBe(204);
	});

	it("stays on screen for a lot that is off it, or larger than it", () => {
		expect(placeBeside(lotAt(-900, -500), card, screenSize)).toEqual({ left: 16, top: 76 });
		const huge = new DOMRect(-200, -100, 1500, 900);
		expect(placeBeside(huge, card, screenSize)).toEqual({ left: 16, top: 170 });
	});
});

describe("Dialog beside its lot (#1359)", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
		vi.stubGlobal("innerWidth", screenSize.width);
		vi.stubGlobal("innerHeight", screenSize.height);
		vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(card.width);
		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(card.height);
	});
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	function renderBeside(anchor: HTMLElement | null) {
		const dialog = (isOpen: boolean) => (
			<Dialog
				title="Bakery"
				placement="beside"
				anchor={{ current: anchor }}
				isOpen={isOpen}
				onOpenChange={vi.fn()}
			>
				<p>Bread</p>
			</Dialog>
		);
		const { rerender } = render(dialog(true));
		const frame = screen.getByRole("dialog", { name: "Bakery" }).parentElement;
		return {
			readPlace: () => [
				frame?.style.getPropertyValue("--beside-left"),
				frame?.style.getPropertyValue("--beside-top"),
			],
			close: () => {
				rerender(dialog(false));
			},
		};
	}

	it("stands by its lot as it opens, and follows it as the map moves", () => {
		const lot = document.createElement("span");
		const box = vi.spyOn(lot, "getBoundingClientRect").mockReturnValue(lotAt(100, 300));
		const { readPlace } = renderBeside(lot);
		expect(readPlace()).toEqual(["312px", "170px"]);

		box.mockReturnValue(lotAt(160, 280));
		act(() => {
			vi.advanceTimersToNextFrame();
		});
		expect(readPlace()).toEqual(["372px", "150px"]);
	});

	it("doesn't move under the pointer as a press makes its content taller", () => {
		const lot = document.createElement("span");
		vi.spyOn(lot, "getBoundingClientRect").mockReturnValue(lotAt(100, 300));
		const { readPlace } = renderBeside(lot);

		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(card.height + 100);
		act(() => {
			vi.advanceTimersToNextFrame();
		});
		expect(readPlace()).toEqual(["312px", "170px"]);
	});

	it("stops following once it has closed", () => {
		const lot = document.createElement("span");
		const box = vi.spyOn(lot, "getBoundingClientRect").mockReturnValue(lotAt(100, 300));
		const { close } = renderBeside(lot);
		close();
		act(() => {
			vi.advanceTimersByTime(100);
		});
		box.mockClear();
		act(() => {
			vi.advanceTimersByTime(100);
		});
		expect(box).not.toHaveBeenCalled();
	});

	it("keeps to its place in the corner with no lot to stand by", () => {
		expect(renderBeside(null).readPlace()).toEqual(["", ""]);
	});

	it("closes a phone's sheet on a press on its scrim, not on one that began in the sheet (#1359)", () => {
		stubSheetWidth();
		const onOpenChange = vi.fn();
		render(
			<Dialog title="Bakery" placement="beside" isOpen onOpenChange={onOpenChange}>
				<p>Bread</p>
			</Dialog>,
		);
		const scrim = getScrim();

		// The browser clicks what the two ends of a press share: the scrim, for one that left the sheet.
		fireEvent.pointerDown(screen.getByText("Bread"), { isPrimary: true });
		fireEvent.click(scrim);
		expect(onOpenChange).not.toHaveBeenCalled();

		fireEvent.pointerDown(scrim, { isPrimary: true });
		fireEvent.pointerCancel(scrim);
		fireEvent.click(scrim);
		expect(onOpenChange).not.toHaveBeenCalled();

		fireEvent.pointerDown(scrim, { isPrimary: true });
		fireEvent.click(scrim);
		expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
	});
});
