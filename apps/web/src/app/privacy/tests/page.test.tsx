import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import Privacy, { metadata } from "../page";

/** The words of the section under the `h2` named `heading`. */
function readSection(heading: string): string {
	render(<Privacy />);
	const section = screen.getByRole("heading", { level: 2, name: heading }).closest("section");
	return section?.textContent ?? "";
}

describe("the privacy page (#1362)", () => {
	it("is whole in the server's HTML, so it reads without JavaScript", () => {
		const html = renderToStaticMarkup(<Privacy />);

		expect(html).toContain("Privacy policy</h1>");
		expect(html).toContain("Deleting your data");
		expect(metadata.title).toBe("Privacy policy | Sunny Pastures");
	});

	it("has one h1, then only h2s", () => {
		render(<Privacy />);

		const levels = screen.getAllByRole("heading").map((heading) => heading.tagName);
		expect(levels[0]).toBe("H1");
		expect(new Set(levels.slice(1))).toEqual(new Set(["H2"]));
	});

	it("says it is a student project, when it last changed, and leads back to the game", () => {
		render(<Privacy />);

		const main = screen.getByRole("main");
		expect(main.textContent).toContain("EK PBA Webudvikling");
		expect(main.querySelector("time")?.getAttribute("datetime")).toMatch(/^\d{4}-\d\d-\d\d$/);
		const back = within(main).getByRole("link", { name: "Back to the farm" });
		expect(back.getAttribute("href")).toBe("/");
	});

	it.each([
		["Playing without Google", ["anonymous", "display name", "only this browser"]],
		[
			"Linking Google (optional)",
			["email address", "name", "picture", "another browser", "Nothing else is read", "sold"],
		],
		["Where it is stored", ["Supabase", "Vercel", "IP address"]],
		["Playtest measurements", ["farm's id", "Level", "never your name or email address"]],
		["Deleting your data", ["GitHub", "public", "Google link", "measurements"]],
	])("covers %s", (heading, words) => {
		const section = readSection(heading);
		for (const word of words) expect(section).toContain(word);
	});

	it("takes requests through the repository's issues and shows no email address", () => {
		render(<Privacy />);

		const issues = screen.getByRole("link", { name: "GitHub issues" });
		expect(issues.getAttribute("href")).toBe("https://github.com/sssoto17/sunny-pastures/issues");
		expect(screen.getByRole("main").innerHTML).not.toMatch(/mailto:|\S@\S/);
	});
});
