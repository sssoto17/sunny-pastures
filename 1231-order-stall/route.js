/* global document, location, innerWidth */
// Fixed addresses (#1231): #a-phone-one, #a-desktop-three-panned, #a-desktop-two-board. A is the only
// variant left (the kit's buttons write #variant-a). With a frame named, only it shows.
{
	const states = ["none", "one", "two", "three"];
	globalThis.ROUTE = () => {
		const parts = decodeURIComponent(location.hash.slice(1)).split("-");
		const pick = (list) => parts.find((p) => list.includes(p)) ?? null;
		return {
			variant: "a",
			frame: pick(["phone", "desktop"]),
			state: pick(states) ?? "two",
			panned: parts.includes("panned"),
			board: parts.includes("board"),
		};
	};
	globalThis.GO = (change) => {
		const r = { ...globalThis.ROUTE(), ...change };
		location.hash = [r.variant, r.frame, r.state, r.panned && "panned", r.board && "board"].filter(Boolean).join("-");
	};
	const stage = document.querySelector("#stage");
	const { frame } = globalThis.ROUTE();
	if (frame) document.body.dataset.solo = "";
	stage.dataset.show = frame ?? (innerWidth < 900 ? "phone" : "both");
}
