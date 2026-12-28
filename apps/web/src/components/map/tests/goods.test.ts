import { describe, expect, it } from "vitest";

import { currentContent, type FarmState, type OwnedFacility } from "@sunny-pastures/sim";

import { newEnvelope } from "@/client/store/tests/fakeApi";

import { findLotGoods, listCollectActions } from "../goods";
import { lots, type Lot } from "../lots";

const start = 1_000_000;
const [plot] = lots;
const bakery = findLot("facility", 1);
const chickenPen = findLot("pen", 0);
const cowPen = findLot("pen", 1);

function findLot(kind: Lot["kind"], index: number): Lot {
	const found = lots.find((lot) => lot.kind === kind && lot.index === index);
	if (found === undefined) throw new Error(`No ${kind} ${String(index)} on the map.`);

	return found;
}
const { capacity } = currentContent.barn;

function owned(jobs: OwnedFacility["jobs"]): OwnedFacility {
	return { tier: 2, jobs, lastRecipe: null, addOns: { loop: false, collector: false } };
}

const bread = { status: "done", recipe: "bread" } as const;
const cookies = { status: "done", recipe: "cookies" } as const;

function farmWith(changes: Partial<FarmState>): FarmState {
	return { ...newEnvelope(start).state, ...changes };
}

function penWith(products: number) {
	return { animals: [], trough: 0, troughCapacity: 4, products, upgrades: {} };
}

function withHens(products: number): FarmState {
	const farm = farmWith({});
	return { ...farm, pens: [penWith(products), ...farm.pens.slice(1)] };
}

describe("findLotGoods", () => {
	it("names a facility's finished jobs, oldest first, and collects them all when they fit", () => {
		const farm = farmWith({ facilities: [null, owned([bread, bread, cookies])] });

		expect(findLotGoods(bakery, farm)).toEqual({
			pictures: "bread,bread,cookies",
			count: 3,
			label: "Collect 2 bread and 1 cookies from the bakery",
			collects: 3,
			collected: "2 bread and 1 cookies",
			collectedCount: 3,
			flying: "bread,bread,cookies",
			store: "Barn",
		});
	});

	it("collects only the jobs the barn has room for, and leaves the rest", () => {
		const farm = farmWith({
			barn: { egg: capacity - 1 },
			facilities: [null, owned([bread, cookies])],
		});

		const goods = findLotGoods(bakery, farm);
		expect(goods?.count).toBe(2);
		expect(goods?.collects).toBe(1);
		expect(goods?.collected).toBe("1 bread");
	});

	it("collects nothing into a full barn", () => {
		const farm = farmWith({ barn: { egg: capacity }, facilities: [null, owned([bread])] });

		expect(findLotGoods(bakery, farm)?.collects).toBe(0);
	});

	it("fans at most three pictures, egg baskets for eggs, and flies the single eggs (#1365)", () => {
		expect(findLotGoods(chickenPen, withHens(5))).toMatchObject({
			pictures: "eggBasket,eggBasket,eggBasket",
			count: 5,
			label: "Collect 5 eggs from the chicken pen",
			collects: 1,
			flying: "egg,egg,egg,egg,egg",
		});
	});

	it("collects the eggs the barn has room for, and leaves the rest (#1566)", () => {
		const farm = { ...withHens(5), barn: { bread: capacity - 2 } };

		expect(findLotGoods(chickenPen, farm)).toMatchObject({
			count: 5,
			collects: 1,
			collected: "2 eggs",
			collectedCount: 2,
			flying: "egg,egg",
		});
	});

	it("collects no eggs into a full barn", () => {
		const farm = { ...withHens(5), barn: { bread: capacity } };

		expect(findLotGoods(chickenPen, farm)).toMatchObject({
			count: 5,
			collects: 0,
			collectedCount: 0,
		});
	});

	it("shows milk pails for milk, and flies the single milk (#1365)", () => {
		expect(findLotGoods(cowPen, farmWith({ pens: [null, penWith(2)] }))).toMatchObject({
			pictures: "milkPail,milkPail",
			label: "Collect 2 milk from the cow pen",
			flying: "milk,milk",
		});
	});

	it("is null with nothing finished, and on a plot", () => {
		const farm = farmWith({ facilities: [null, owned([])] });

		expect(findLotGoods(bakery, farm)).toBeNull();
		expect(findLotGoods(chickenPen, withHens(0))).toBeNull();
		expect(findLotGoods(plot, farm)).toBeNull();
	});
});

describe("listCollectActions", () => {
	it("sends one collect per finished job, or one collectProducts for a pen", () => {
		expect(listCollectActions(bakery, 2)).toEqual([
			{ type: "collect", facility: 1 },
			{ type: "collect", facility: 1 },
		]);
		expect(listCollectActions(chickenPen, 1)).toEqual([{ type: "collectProducts", pen: 0 }]);
	});
});
