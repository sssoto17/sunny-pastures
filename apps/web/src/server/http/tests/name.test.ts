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

	it("refuses control and bidi override characters, which would hide or reorder a name", async () => {
		for (const name of ["Sam\u0000", "Sam\u202Emas", "\u2066Sam", "\u200B\u200B", "Sam\u200F"]) {
			expect(await refusal(put(JSON.stringify({ name })))).toBe("bad_request");
		}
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
