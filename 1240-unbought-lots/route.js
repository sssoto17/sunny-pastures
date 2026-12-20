/* global document, location, innerWidth */
// Fixed addresses (#1240): #c-phone-l2, #c-desktop-short-chicken: variant (c, the only one), frame,
// farm state and a lot left open. The kit's variant button writes #variant-c. With a frame named, only
// it shows.
{
	const states = ["l1", "l2", "short", "l4"];
	const open = ["mill", "chicken", "bakery", "cow", "dairy"];
	globalThis.ROUTE = () => {
		const parts = decodeURIComponent(location.hash.slice(1)).split("-");
		const pick = (list) => parts.find((p) => list.includes(p)) ?? null;
		return {
			variant: "c",
			frame: pick(["phone", "desktop"]),
			state: pick(states) ?? "l2",
			open: pick(open),
		};
	};
	globalThis.GO = (change) => {
		const r = { ...globalThis.ROUTE(), ...change };
		location.hash = [r.variant, r.frame, r.state, r.open].filter(Boolean).join("-");
	};
	const stage = document.querySelector("#stage");
	const { frame } = globalThis.ROUTE();
	if (frame) document.body.dataset.solo = "";
	stage.dataset.show = frame ?? (innerWidth < 900 ? "phone" : "both");
}
