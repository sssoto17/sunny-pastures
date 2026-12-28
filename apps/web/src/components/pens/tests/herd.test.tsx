import { act, fireEvent, screen, within } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FarmState, OwnedFacility, OwnedPen } from "@sunny-pastures/sim";

import { artUrl } from "@/client/art/tests/artUrl";
import { useFarmHarness } from "@/client/store/tests/clock";
import { newEnvelope } from "@/client/store/tests/fakeApi";
import { createHeldStore, renderWithStore, setFarmFields } from "@/client/store/tests/held";

import { renderLoadedFarm } from "../../Game/tests/loaded";
import { Herd } from "../herd";
import { findAnimalSheets } from "../view";

const start = 1_000_000;

const harness = useFarmHarness(start);

afterEach(() => {
	vi.unstubAllEnvs();
});

const hungryPen: OwnedPen = {
	trough: 0,
	animals: [{ status: "idle" }, { status: "idle" }, { status: "idle" }],
	products: 0,
};

function renderFarm(changes: Partial<FarmState>) {
	return renderLoadedFarm(harness, start, { pens: [hungryPen], ...changes });
}

function readFeedSent(): number {
	return harness.fake.sends.filter((send) => send.request.action.type === "feed").length;
}

/** Lands every feed in flight. */
function land() {
	act(() => {
		vi.advanceTimersByTime(2000);
	});
}

/** The predicted farm's chicken feed in the barn and the chicken pen's hungry animals. */
function readFeedLeft() {
	const farm = harness.store.getState().predicted;
	return {
		inBarn: farm?.barn["chickenFeed"] ?? 0,
		hungry: farm?.pens[0]?.animals.filter((animal) => animal.status === "idle").length ?? 0,
	};
}

/** A chicken's box on the map, which the drag's hit test finds. */
function chickenBox(slot: number): HTMLElement {
	const box = document.querySelector<HTMLElement>(`[data-slot="${String(slot)}"]`);
	if (box === null) throw new Error(`No chicken in slot ${String(slot)}.`);

	return box;
}

/**
 * Presses `from` and returns the drag's moves and its end: jsdom has no layout, so what is under
 * the pointer is answered by a stubbed `elementFromPoint`, as the field's tests do.
 */
function press(from: Element) {
	let under: Element | null = null;
	document.elementFromPoint = () => under;
	fireEvent.pointerDown(from, { pointerId: 1, pointerType: "mouse", clientX: 0, clientY: 0 });
	let x = 0;
	return {
		move: (over: Element | null) => {
			under = over;
			x += 20;
			fireEvent.pointerMove(window, { pointerId: 1, clientX: x, clientY: 10, buttons: 1 });
		},
		end: () => {
			fireEvent.pointerUp(window, { pointerId: 1 });
		},
	};
}

const onePen: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
/** Each pen on its own, with one hungry animal. */
const shortPens = [
	{ animal: "Chicken", feed: "chicken-feed", pens: [onePen, null] },
	{ animal: "Cow", feed: "cow-feed", pens: [null, onePen] },
];

/** The placeholder sprites drawn in `element`, by file name. */
function readSprites(element: Element): string[] {
	return [...element.querySelectorAll("img")].map(
		(each) => /([\w-]+)\.svg$/.exec(each.src)?.[1] ?? "",
	);
}

describe("the pen's animals on the map (#1263)", () => {
	it("shows each animal hungry, with a feed bubble counting the barn's feed", async () => {
		await renderFarm({ barn: { chickenFeed: 4 } });

		const chickens = screen.getAllByRole("button", { name: /^Chicken \d: hungry\. Tap to feed/ });
		expect(chickens).toHaveLength(3);
		expect(chickens.every((each) => each.dataset["hungry"] === "true")).toBe(true);
		const bubble = document.querySelector("[data-feed-bubble]");
		expect(bubble?.textContent).toBe("4");
		expect(bubble?.querySelector("[class*=feed-ring]")).not.toBeNull();
	});

	it.each(shortPens)(
		"shows only the feed, no feed mill, in the $animal pen's thoughts and bubble when the barn holds none (#1371)",
		async ({ animal, feed, pens }) => {
			await renderFarm({ pens });

			const name = new RegExp(`^${animal} 1: hungry, no ${animal.toLowerCase()} feed left`);
			const hungry = screen.getByRole("button", { name });
			// The animal and its thought's feed; the bubble's feed alone, faded.
			expect(readSprites(hungry)).toEqual([`${animal.toLowerCase()}-idle-side`, feed]);
			const bubble = document.querySelector("[data-feed-bubble]");
			expect(bubble && readSprites(bubble)).toEqual([feed]);
			expect(bubble?.querySelector(".opacity-45")).not.toBeNull();
		},
	);

	it("shows no bubble and no thought once every animal is fed", async () => {
		const pen: OwnedPen = {
			trough: 0,
			animals: [{ status: "producing", readyAt: start + 90_000 }],
			products: 0,
		};
		await renderFarm({ pens: [pen], barn: { chickenFeed: 4 } });

		expect(screen.getByRole("button", { name: "Chicken 1: laying, 1 min 30 s left" })).toBeTruthy();
		expect(document.querySelector("[data-feed-bubble]")).toBeNull();
	});

	it("stands the cows in the cow pen, thinking of their own feed", async () => {
		const cows: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
		await renderFarm({ pens: [null, cows], barn: { cowFeed: 2 } });

		const cow = screen.getByRole("button", { name: /^Cow 1: hungry\. Tap to feed/ });
		expect(cow.querySelector("img")?.getAttribute("src")).toBe(
			"/sprites/placeholder/animals/cow/cow-idle-side.svg",
		);
		// The chicken pen isn't bought: it shows none (#1320).
		expect(screen.queryByRole("button", { name: /^Chicken \d/ })).toBeNull();
	});
});

describe("feeding the pen's animals on the map (#1263)", () => {
	it("names the feed bubble for what a tap does, with the barn's count", async () => {
		await renderFarm({ barn: { chickenFeed: 4 } });

		const bubble = screen.getByRole("button", { name: /^Feed the chickens: 4 chicken feed/ });
		expect(bubble.textContent).toBe("4");
	});

	it("feeds one with a tap on a hungry animal, and that one stands fed", async () => {
		const user = await renderFarm({ barn: { chickenFeed: 4 } });

		const third = screen.getByRole("button", { name: /^Chicken 3: hungry/ });
		const spot = third.parentElement?.dataset["spot"];
		await user.click(third);
		land();

		expect(readFeedSent()).toBe(1);
		// The sim fed chicken 1, the first idle one; it now stands where the pressed one stood.
		const fed = screen.getByRole("button", { name: /^Chicken 1: laying/ });
		expect(fed.parentElement?.dataset["spot"]).toBe(spot);
		expect(fed.dataset["hungry"]).toBe("false");
		expect(screen.getByText("Chicken 1 is fed.")).toBeTruthy();
	});

	it("feeds one with a tap on the feed bubble", async () => {
		const user = await renderFarm({ barn: { chickenFeed: 4 } });

		await user.click(screen.getByRole("button", { name: /^Feed the chickens/ }));
		land();

		expect(readFeedSent()).toBe(1);
		expect(screen.getAllByRole("button", { name: /hungry\. Tap to feed/ })).toHaveLength(2);
		expect(readFeedLeft()).toEqual({ inBarn: 3, hungry: 2 });
	});

	it("feeds nothing with a tap when the barn holds no feed", async () => {
		const user = await renderFarm({});

		await user.click(screen.getByRole("button", { name: /^Chicken 1: hungry, no chicken feed/ }));

		expect(readFeedSent()).toBe(0);
	});

	it("feeds the cow pen the same way, with its own feed", async () => {
		const cows: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
		const user = await renderFarm({ pens: [null, cows], barn: { cowFeed: 2 } });

		expect(screen.getByRole("button", { name: /^Feed the cows: 2 cow feed/ })).toBeTruthy();
		await user.click(screen.getByRole("button", { name: /^Cow 1: hungry\. Tap to feed/ }));
		land();

		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "feed", pen: 1 });
		expect(screen.getByRole("button", { name: /^Cow 1: making milk/ })).toBeTruthy();
	});
});

describe("the herd's walk (#1321)", () => {
	const readWalks = () =>
		[...document.querySelectorAll<HTMLElement>("[data-spot]")].map((box) => ({
			box,
			animation: box.style.animation,
		}));

	it("feeds the animal pressed where it walks: no walk starts again and the focus stays on it", async () => {
		const user = await renderFarm({ barn: { chickenFeed: 4 } });
		const before = readWalks();
		expect(before).toHaveLength(3);
		const third = screen.getByRole("button", { name: /^Chicken 3: hungry/ });
		const moved = vi.spyOn(Node.prototype, "insertBefore");

		await user.click(third);
		land();

		// The same nodes in the same order: a node put in again would start its walk from the top.
		expect(readWalks()).toEqual(before);
		expect(moved.mock.calls.filter(([node]) => before.some(({ box }) => box === node))).toEqual([]);
		moved.mockRestore();
		expect(document.activeElement).toBe(third);
		expect(third.getAttribute("aria-label")).toMatch(/^Chicken 1: laying/);
		// The flight's own timer is real: its feed lands on the animal pressed.
		await vi.waitFor(
			() => {
				expect(third.innerHTML).toContain("animal-squash");
			},
			{ timeout: 2000 },
		);
	});

	it("walks every animal, and keeps each a 44 px target as it moves", async () => {
		await renderFarm({ barn: { chickenFeed: 4 } });

		for (const { box, animation } of readWalks()) {
			expect(animation).toMatch(/\d+ms linear infinite walk-\S+-move/);
			expect(box.querySelector("button")?.className).toContain("44px/var(--map-zoom,1)");
		}
	});
});

describe("dragging feed across the pen's animals (#1263)", () => {
	it("feeds each hungry animal a drag from the bubble passes, and leaves the rest of the feed", async () => {
		await renderFarm({ barn: { chickenFeed: 4 } });

		const drag = press(screen.getByRole("button", { name: /^Feed the chickens/ }));
		drag.move(chickenBox(0));
		expect(document.querySelector("[data-carried='chickenFeed']")).not.toBeNull();
		drag.move(chickenBox(1));
		drag.move(chickenBox(1));
		drag.move(chickenBox(2));
		drag.end();
		land();

		expect(document.querySelector("[data-carried]")).toBeNull();
		expect(readFeedLeft()).toEqual({ inBarn: 1, hungry: 0 });
		expect(screen.getAllByRole("button", { name: /: laying/ })).toHaveLength(3);
	});

	it("feeds the animal a drag starts from first", async () => {
		await renderFarm({ barn: { chickenFeed: 4 } });

		const drag = press(screen.getByRole("button", { name: /^Chicken 2: hungry/ }));
		// The browser's own drag of the animal's image would cancel the press.
		expect(fireEvent(window, new Event("dragstart", { cancelable: true }))).toBe(false);
		drag.move(null);
		drag.end();

		expect(readFeedLeft()).toEqual({ inBarn: 3, hungry: 2 });
	});

	it("feeds at once held over the pen, then once every 450 ms until every animal has eaten", async () => {
		await renderFarm({ barn: { chickenFeed: 4 } });
		const pen = document.querySelector("[data-pen='0']")?.firstElementChild ?? null;

		const ringing = () => document.querySelector("[data-feed-bubble] [class*=feed-ring]");
		expect(ringing()).not.toBeNull();

		const drag = press(screen.getByRole("button", { name: /^Feed the chickens/ }));
		drag.move(pen);
		expect(readFeedLeft().hungry).toBe(2);
		// The bell rests while the feed is in hand (#1056).
		expect(ringing()).toBeNull();
		act(() => {
			vi.advanceTimersByTime(449);
		});
		expect(readFeedLeft().hungry).toBe(2);
		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(readFeedLeft().hungry).toBe(1);
		// Past the last hungry animal a feed would only fill the trough: the hold stops.
		act(() => {
			vi.advanceTimersByTime(1800);
		});
		expect(readFeedLeft()).toEqual({ inBarn: 1, hungry: 0 });
		expect(screen.queryByText(/trough is full/)).toBeNull();
		drag.end();
	});

	it("feeds what it can when the feed runs out mid-drag, and says why once", async () => {
		await renderFarm({ barn: { chickenFeed: 1 } });

		const drag = press(screen.getByRole("button", { name: /^Feed the chickens/ }));
		drag.move(chickenBox(0));
		drag.move(chickenBox(1));
		expect(document.querySelector("[data-carried]")).not.toBeNull();
		drag.move(chickenBox(2));
		drag.end();
		land();

		expect(readFeedLeft()).toEqual({ inBarn: 0, hungry: 2 });
		expect(screen.getAllByText("Needs 1 chicken feed from the feed mill.")).toHaveLength(2);
	});
});

describe("filling a larger trough while the animals eat (#1527)", () => {
	const laying = { status: "producing", readyAt: start + 90_000 } as const;
	const fedPen: OwnedPen = {
		trough: 0,
		troughCapacity: 3,
		animals: [laying, laying, laying],
		products: 0,
	};
	const readTrough = () => harness.store.getState().predicted?.pens[0]?.trough;

	it("fills it with a tap on the bubble, which goes once it is full", async () => {
		const user = await renderFarm({ pens: [fedPen], barn: { chickenFeed: 4 } });

		expect(document.querySelector("[data-stored-feed]")?.textContent).toBe("");
		const bubble = screen.getByRole("button", { name: /^Fill the trough: 4 chicken feed/ });
		expect(bubble.querySelector("[class*=feed-ring]")).toBeNull();
		await user.click(bubble);
		land();

		expect(readTrough()).toBe(3);
		expect(readFeedLeft().inBarn).toBe(1);
		expect(screen.getByText("The trough holds 3 of 3 portions for the chickens.")).toBeTruthy();
		expect(document.querySelector("[data-feed-bubble]")).toBeNull();
	});

	it("feeds the flock and then fills it in one hold over the pen, with no refusal", async () => {
		const hungry: OwnedPen = { ...hungryPen, troughCapacity: 3 };
		await renderFarm({ pens: [hungry], barn: { chickenFeed: 9 } });
		const pen = document.querySelector("[data-pen='0']")?.firstElementChild ?? null;

		const drag = press(screen.getByRole("button", { name: /^Feed the chickens/ }));
		drag.move(pen);
		expect(readFeedLeft()).toEqual({ inBarn: 6, hungry: 0 });
		act(() => {
			vi.advanceTimersByTime(1800);
		});
		drag.end();

		expect(readTrough()).toBe(3);
		expect(readFeedLeft().inBarn).toBe(3);
		expect(screen.queryByText(/trough is full/)).toBeNull();
	});

	it("stops quietly when the barn runs out with the trough part full", async () => {
		await renderFarm({ pens: [fedPen], barn: { chickenFeed: 2 } });
		const pen = document.querySelector("[data-pen='0']")?.firstElementChild ?? null;

		const drag = press(screen.getByRole("button", { name: /^Fill the trough/ }));
		drag.move(pen);
		act(() => {
			vi.advanceTimersByTime(1800);
		});
		drag.end();

		expect(readTrough()).toBe(2);
		expect(screen.queryByText(/Needs 1 chicken feed/)).toBeNull();
	});
});

describe("a tap on the pen short of feed (#1371)", () => {
	const mill: OwnedFacility = {
		tier: 2,
		jobs: [],
		lastRecipe: null,
		addOns: { loop: false, collector: false },
	};
	const stocked = { facilities: [mill], silo: { wheat: 8, corn: 8 } };

	/** The one open panel, its held stops, its reds, and the feeds sent. */
	function readPanel() {
		const panel = screen.getByRole("dialog");
		const reds = within(panel).getAllByRole("button", { name: /^Make / });
		const held = panel.querySelectorAll("[data-held='true']");
		return {
			isPen: panel === screen.queryByRole("dialog", { name: / pen$/ }),
			held: [...held].map((stop) => stop.getAttribute("aria-label")),
			reds: reds.map((red) => red.textContent),
			sent: readFeedSent(),
		};
	}

	const openPanel = (red: string) => ({
		isPen: true,
		held: ["Feed mill: Make feed. Go to the feed mill."],
		reds: [red],
		sent: 0,
	});

	it.each(shortPens)(
		"opens the $animal pen's panel from a hungry animal, with the feed mill stop ringed",
		async ({ animal, pens }) => {
			const user = await renderFarm({ ...stocked, pens });

			const feed = `${animal.toLowerCase()} feed`;
			const name = `${animal} 1: hungry, no ${feed} left: open the ${animal.toLowerCase()} pen`;
			await user.click(screen.getByRole("button", { name }));

			expect(readPanel()).toEqual(openPanel(`Make ${feed}`));
		},
	);

	it.each(shortPens)(
		"opens the $animal pen's panel from the feed bubble too",
		async ({ animal, pens }) => {
			const user = await renderFarm({ ...stocked, pens });

			const low = animal.toLowerCase();
			const name = `No ${low} feed left: open the ${low} pen.`;
			await user.click(screen.getByRole("button", { name }));

			expect(readPanel()).toEqual(openPanel(`Make ${low} feed`));
		},
	);

	it("opens nothing as a drag that used up the feed ends on the bubble it started from", async () => {
		await renderFarm({ ...stocked, barn: { chickenFeed: 1 } });
		const bubble = screen.getByRole("button", { name: /^Feed the chickens/ });

		const drag = press(bubble);
		drag.move(chickenBox(0));
		drag.move(bubble);
		drag.end();
		fireEvent.click(screen.getByRole("button", { name: /^No chicken feed left/ }));

		expect(readFeedLeft()).toEqual({ inBarn: 0, hungry: 2 });
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("the herd and the clock (#1263)", () => {
	it("draws the herd again on no tick that leaves its pen as it was; a fed animal's time moves on", () => {
		const pen: OwnedPen = {
			trough: 0,
			animals: [{ status: "producing", readyAt: start + 90_000 }, { status: "idle" }],
			products: 0,
		};
		const store = createHeldStore({ ...newEnvelope(start).state, pens: [pen] });
		let renders = 0;
		renderWithStore(
			<Profiler id="herd" onRender={() => (renders += 1)}>
				<Herd index={0} stage={twoSpots} onOpen={vi.fn()} onDragChange={vi.fn()} />
			</Profiler>,
			store,
		);
		const drawn = renders;

		setFarmFields(store, { now: start + 30_000 });

		expect(screen.getByRole("button", { name: "Chicken 1: laying, 1 min left" })).toBeTruthy();
		// Only the fed animal's name changed: the Profiler hears its leaf, never the herd's own draw.
		expect(renders - drawn).toBe(1);
		setFarmFields(store, { now: start + 30_500 });
		expect(renders - drawn).toBe(1);
	});
});

/** An animal that rests a second at `x`, `y`, walks 20 px left and back, on a 32 px box. */
function walkFrom(x: number, y: number) {
	const legs = [
		{ at: 0, x, y, pose: "idle", isFlipped: false },
		{ at: 1000, x, y, pose: "walk", isFlipped: true },
		{ at: 2000, x: x - 20, y, pose: "walk", isFlipped: false },
	] as const;
	return { kind: "chicken", size: 32, offset: 0, route: { duration: 3000, legs } };
}

/** A stage of two chicken spots, the front one second. */
const twoSpots = {
	animals: [walkFrom(0, 40), walkFrom(40, 60)],
	trough: { x: 0, y: 0 },
};

function renderHerd(animals: number) {
	const pen: OwnedPen = {
		trough: 0,
		animals: Array.from({ length: animals }, () => ({ status: "idle" })),
		products: 0,
	};
	const store = createHeldStore({ ...newEnvelope(start).state, pens: [pen] });
	renderWithStore(
		<Herd index={0} stage={twoSpots} onOpen={vi.fn()} onDragChange={vi.fn()} />,
		store,
	);
	return store;
}

/** Where the chicken's idle, eat and walk sheets are served from. */
const chickenSheets = Object.values(findAnimalSheets("chicken")).map((path) => artUrl(path));
const animalSheets = [
	...chickenSheets,
	...Object.values(findAnimalSheets("cow")).map((path) => artUrl(path)),
];

/** The animal sheets drawn in `within`, in the order drawn. */
function readSheets(within: ParentNode): string[] {
	return [...within.querySelectorAll("img")]
		.map((each) => each.getAttribute("src") ?? "")
		.filter((src) => animalSheets.includes(src));
}

function findIdleSheet(): HTMLImageElement | undefined {
	const idle = artUrl("animals/chicken/chicken-idle-side.webp");
	return [...document.querySelectorAll("img")].find((each) => each.getAttribute("src") === idle);
}

describe("the herd's sheets from the art (#1320)", () => {
	it("plays each chicken's idle, eat and walk sheets", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderHerd(2);

		const [first] = screen.getAllByRole("button", { name: /^Chicken \d: hungry/ });
		expect(readSheets(first ?? document)).toEqual([
			artUrl("animals/chicken/chicken-idle-side.webp"),
			artUrl("animals/chicken/chicken-eat.webp"),
			artUrl("animals/chicken/chicken-walk-side.webp"),
		]);
		// The pen's own two and nothing beside them: no rooster, no chicks (admin, 22 Dec 2026).
		expect(readSheets(document)).toHaveLength(6);
		expect(readSheets(document).every((each) => chickenSheets.includes(each))).toBe(true);
	});

	it("draws no more animals than its spots", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderHerd(3);

		expect(screen.getAllByRole("button", { name: /^Chicken \d: hungry/ })).toHaveLength(2);
	});

	it("stacks the animals by their feet, front over back", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderHerd(2);

		const depth = (slot: number) => Number(chickenBox(slot).style.zIndex);
		expect(depth(1)).toBeGreaterThan(depth(0));
		// Each one's feet's y on the stage.
		expect(depth(0)).toBe(40);
		expect(depth(1)).toBe(60);
	});

	it("keeps an animal as it is when the pen gets another", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		const store = renderHerd(1);
		const sheet = findIdleSheet();
		expect(sheet).toBeDefined();

		const farm = store.getState().predicted;
		act(() => {
			store.setState({ predicted: farm && { ...farm, pens: [{ ...hungryPen }] } });
		});
		expect(screen.getAllByRole("button", { name: /^Chicken \d: hungry/ })).toHaveLength(2);
		// The same node, so its walk doesn't start again.
		expect(findIdleSheet()).toBe(sheet);
	});

	it("draws its sprite once a sheet fails", () => {
		vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.example.test/sprites");
		renderHerd(1);
		const chicken = screen.getByRole("button", { name: /^Chicken 1: hungry/ });
		const sheet = chicken.querySelector("img");
		if (sheet === null) throw new Error("No sheet.");

		fireEvent.error(sheet);
		expect(readSheets(chicken)).toEqual([]);
		// Its sprite is the idle sheet's first cell, a still.
		expect(chicken.querySelector("image")?.getAttribute("href")).toBe(
			artUrl("animals/chicken/chicken-idle-side.webp"),
		);
	});
});
