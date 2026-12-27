import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MapAnimal, ThoughtBubble } from "../index";

describe("MapAnimal", () => {
	it("is a button named by its label, with its thought and its full colours while hungry", async () => {
		const user = userEvent.setup();
		const onPress = vi.fn();
		render(
			<MapAnimal
				label="Chicken 1: hungry"
				picture="🐔"
				isHungry
				thought={<ThoughtBubble size="sm" picture="🌾" motion="bob" />}
				onPress={onPress}
			/>,
		);

		const animal = screen.getByRole("button", { name: "Chicken 1: hungry" });
		expect(animal.getAttribute("data-hungry")).toBe("true");
		// Paler, it looked like art that didn't fit the map.
		expect(animal.querySelector("[class*=saturate], [class*=brightness]")).toBeNull();
		expect(animal.textContent).toBe("🐔🌾");
		await user.click(animal);
		expect(onPress).toHaveBeenCalledTimes(1);
		// A tap on the thought is a press on the animal.
		const thought = animal.lastElementChild;
		if (thought === null) throw new Error("No thought.");
		await user.click(thought);
		expect(onPress).toHaveBeenCalledTimes(2);
	});

	it("squashes only once a feed lands, and keeps its focus as it does", () => {
		const { rerender } = render(<MapAnimal label="Chicken" picture="🐔" isHungry={false} />);
		const animal = screen.getByRole("button", { name: "Chicken" });
		expect(animal.getAttribute("data-hungry")).toBe("false");
		expect(animal.querySelector("[class*=animal-squash]")).toBeNull();
		animal.focus();

		rerender(<MapAnimal label="Chicken" picture="🐔" isHungry={false} motionKey={1} />);
		expect(animal.querySelector("[class*=animal-squash]")?.textContent).toBe("🐔");
		expect(document.activeElement).toBe(animal);
	});
});

describe("ThoughtBubble", () => {
	it("is decoration until it has a press, then a button by its label with its count", async () => {
		const user = userEvent.setup();
		const onPress = vi.fn();
		const { container } = render(<ThoughtBubble size="sm" picture="🌾" />);
		expect(container.querySelector("[aria-hidden]")?.textContent).toBe("🌾");
		expect(screen.queryByRole("button")).toBeNull();

		render(
			<ThoughtBubble
				size="md"
				picture="🌾"
				count={4}
				motion="ring"
				press={{ label: "Feed the chickens", onPress }}
			/>,
		);
		const bubble = screen.getByRole("button", { name: "Feed the chickens" });
		expect(bubble.textContent).toBe("🌾4");
		expect(bubble.querySelector("[class*=feed-ring]")?.textContent).toBe("🌾");
		await user.click(bubble);
		expect(onPress).toHaveBeenCalledTimes(1);
	});

	it("fades its picture when short, with nothing on its corner", () => {
		const { container } = render(<ThoughtBubble size="sm" picture="🌾" isShort />);
		expect(container.querySelector(".opacity-45")?.textContent).toBe("🌾");
		expect(container.textContent).toBe("🌾");
	});
});
