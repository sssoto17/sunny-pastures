/* global location, document */
// The prototype's fixed addresses (#1146). `#a-phone-full` shows only that frame in that state;
// `#a-phone-full-confirm` the same with the upgrade's question open. `#variant=a&frame=phone&state=full&view=confirm`
// means the same. Without a frame (`#a-full`) the whole page shows, with both frames.
{
	const variants = ["c1"], frames = ["phone", "desktop"];
	const views = ["confirm", "good", "closed", "silo", "store"];
	const states = ["stocked", "empty", "siloempty", "nearly", "full", "short", "locked", "max"];
	const pick = (list, v) => (list.includes(v) ? v : null);
	const read = () => {
		const h = decodeURIComponent(location.hash.slice(1));
		const parts = h.includes("=") ? h.split("&").map((p) => p.split("=")[1] ?? "") : h.split("-");
		const find = (list) => parts.map((p) => pick(list, p)).find(Boolean) ?? null;
		return { variant: find(variants) ?? "c1", frame: find(frames), state: find(states) ?? "stocked", view: find(views) };
	};
	const go = (change) => {
		const { variant, frame, state, view } = { ...read(), view: null, ...change };
		const next = [variant, frame, state, view].filter(Boolean).join("-");
		if (location.hash === `#${next}`) globalThis.dispatchEvent(new Event("hashchange"));
		else location.hash = next;
	};
	globalThis.ADDRESS = { read, go, states };
	const solo = () => {
		const { frame } = read();
		if (frame) document.documentElement.dataset.solo = frame;
		else delete document.documentElement.dataset.solo;
	};
	globalThis.addEventListener("hashchange", solo);
	solo();
}
