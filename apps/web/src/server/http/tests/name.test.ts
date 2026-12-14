import { describe, expect, it } from "vitest";

import { readNameRequest } from "../index";

function put(body: string, contentType = "application/json", query = ""): Request {
	return new Request(`http://app.test/api/player${query}`, {
		method: "PUT",
		headers: { "Content-Type": contentType },
		body,
	});
}

async function readName(body: unknown): Promise<string | null> {
	const result = await readNameRequest(put(JSON.stringify(body)));
	return result.ok ? result.value.name : null;
}

async function refusal(request: Request): Promise<string> {
	const result = await readNameRequest(request);
	if (result.ok) throw new Error("The request was accepted.");
	return result.problem.error;
}

describe("readNameRequest", () => {
	it("reads the name, trimmed, with each run of spaces as one", async () => {
		expect(await readName({ name: "  Clover   Hill \n" })).toBe("Clover Hill");
	});

	it("takes 1 to 24 characters, counted as code points, not UTF-16 units", async () => {
		expect(await readName({ name: "S" })).toBe("S");
		expect(await readName({ name: "🌻".repeat(24) })).toBe("🌻".repeat(24));
		expect(await readName({ name: "x".repeat(24) })).toBe("x".repeat(24));
		// The zero-width joiner builds emoji, so it stays.
		expect(await readName({ name: "Sam \u{1F469}\u200D\u{1F33E}" })).toBe(
			"Sam \u{1F469}\u200D\u{1F33E}",
		);
	});

	it("refuses a blank, oversized or non-string name with 400", async () => {
		for (const name of ["", "   ", "x".repeat(25), "🌻".repeat(25), 7, null]) {
			expect(await refusal(put(JSON.stringify({ name })))).toBe("bad_request");
		}
	});

	// Every code point the rule refuses, each written out, so dropping one from the class fails a case.
	const hidden = [
		...["\u0000", "\u001F", "\u007F", "\u0080", "\u009F"], // C0 and C1 controls
		...["\u061C", "\u200E", "\u200F"], // bidi marks
		...["\u202A", "\u202B", "\u202C", "\u202D", "\u202E"], // embeddings and overrides
		...["\u2066", "\u2067", "\u2068", "\u2069"], // isolates
		...["\u200B", "\u2060", "\uFEFF"], // invisible spaces
	];

	it.each(hidden.map((c) => [c.codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0"), c]))(
		"refuses U+%s inside a name, which could hide or reorder it",
		async (_, c) => {
			expect(await refusal(put(JSON.stringify({ name: `Sa${c}m` })))).toBe("bad_request");
		},
	);

	it("refuses a lone surrogate, which isn't a character the database can store", async () => {
		expect(await refusal(put('{"name":"Sa\\ud800m"}'))).toBe("bad_request");
	});

	it("refuses a body that isn't exactly { name }: an extra key, bad JSON, a non-object", async () => {
		expect(await refusal(put(JSON.stringify({ name: "Sam", farmId: "x" })))).toBe("bad_request");
		expect(await refusal(put("{"))).toBe("bad_request");
		expect(await refusal(put(JSON.stringify(["Sam"])))).toBe("bad_request");
	});

	it("checks the content type, then the size, as the action route does (T8)", async () => {
		expect(await refusal(put(JSON.stringify({ name: "Sam" }), "text/plain"))).toBe(
			"unsupported_media_type",
		);
		expect(await refusal(put(JSON.stringify({ name: "x".repeat(5000) })))).toBe("too_large");
	});

	it("refuses any query parameter, so no other player can be named (T5)", async () => {
		const request = put(JSON.stringify({ name: "Sam" }), "application/json", "?player=x");
		expect(await refusal(request)).toBe("bad_request");
	});
});
