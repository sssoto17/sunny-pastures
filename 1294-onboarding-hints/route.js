/* global document, location, innerWidth */
// Fixed addresses (#1294): #a-phone-plant is variant, frame and farm state. With a frame named, only it shows.
{
	const states = ["first", "plant", "growing", "ripe", "order", "l2", "done"];
	let last = "plant";
	globalThis.ROUTE = () => {
		const parts = decodeURIComponent(location.hash.slice(1)).split("-");
		const pick = (list) => parts.find((p) => list.includes(p)) ?? null;
		last = pick(states) ?? last;
		return { variant: "a", frame: pick(["phone", "desktop"]), state: last };
	};
	globalThis.GO = (change) => {
		const r = { ...globalThis.ROUTE(), ...change };
		const hash = `#${[r.variant, r.frame, r.state].filter(Boolean).join("-")}`;
		if (location.hash === hash) return false;
		location.hash = hash;
		return true;
	};
	const { frame } = globalThis.ROUTE();
	if (frame) document.body.dataset.solo = "";
	document.querySelector("#stage").dataset.show = frame ?? (innerWidth < 900 ? "phone" : "both");
}
