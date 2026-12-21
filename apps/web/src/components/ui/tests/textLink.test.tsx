import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TextLink } from "../index";

describe("TextLink", () => {
	it("is a link named by its words, to its address", () => {
		render(<TextLink href="/privacy">privacy page</TextLink>);

		const link = screen.getByRole("link", { name: "privacy page" });
		expect(link.tagName).toBe("A");
		expect(link.getAttribute("href")).toBe("/privacy");
	});

	it("is underlined, so it never reads as a link by colour alone", () => {
		render(<TextLink href="/">Back</TextLink>);

		expect(screen.getByRole("link").className.split(" ")).toContain("underline");
	});
});
