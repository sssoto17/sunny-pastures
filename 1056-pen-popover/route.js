/* global document, location, innerWidth */
// Fixed addresses (#1056): #a-phone-empty, or #a-desktop-full-hover. The artifact's address bar keeps
// only letters, digits and hyphens, so that is the main form; #variant=a&frame=phone&state=empty
// also works when the files are opened directly. With a frame named, only that frame shows.
{
	const views = ["hover", "open", "upgrades", "ask", "mill", "closed"];
	globalThis.ROUTE = () => {
		const h = decodeURIComponent(location.hash.slice(1));
		let parts;
		if (h.includes("=")) {
			const q = new URLSearchParams(h);
			parts = [q.get("variant"), q.get("frame"), q.get("state"), q.get("view")].filter(Boolean);
		} else parts = h.split("-");
		const pick = (list) => parts.find((p) => list.includes(p)) ?? null;
		return {
			variant: pick(["h"]) ?? "h",
			frame: pick(["phone", "desktop"]),
			state: pick(["empty", "short", "lastfeed", "coming", "working", "full", "upgrade", "nocoins", "maxed", "cows", "nomill"]) ?? "empty",
			view: pick(views),
		};
	};
	globalThis.GO = (change) => {
		const r = { ...globalThis.ROUTE(), ...change };
		location.hash = [r.variant, r.frame, r.state, r.view].filter(Boolean).join("-");
	};
	const stage = document.querySelector("#stage");
	const { frame } = globalThis.ROUTE();
	if (frame) document.body.dataset.solo = "";
	stage.dataset.show = frame ?? (innerWidth < 900 ? "phone" : "both");
}
