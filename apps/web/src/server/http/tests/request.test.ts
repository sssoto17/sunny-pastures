import { describe, expect, it } from "vitest";

import { readActionRequest, readAuditRequest, readFarmRequest } from "../index";

const sampleUuid = "0b5d1e7a-3c4f-4a2b-9e8d-7f6a5b4c3d2e";
const plant = { type: "plant", plot: 0, crop: "wheat" };

interface PostOptions {
	readonly contentType?: string | null;
	readonly key?: string | null;
	readonly headers?: Readonly<Record<string, string>>;
}

function post(body: BodyInit | null, options: PostOptions = {}): Request {
	const headers = new Headers(options.headers);
	const contentType = options.contentType === undefined ? "application/json" : options.contentType;
	if (contentType !== null) headers.set("Content-Type", contentType);
	const key = options.key === undefined ? sampleUuid : options.key;
	if (key !== null) headers.set("Idempotency-Key", key);
	return new Request("http://app.test/api/farm/actions", { method: "POST", headers, body });
}

function postJson(value: unknown, options: PostOptions = {}): Request {
	return post(JSON.stringify(value), options);
}

// A body sent in chunks with no Content-Length, as a chunked upload arrives.
function chunked(chunks: readonly string[]): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();
	return new ReadableStream({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
			controller.close();
		},
	});
}

function postStream(body: ReadableStream<Uint8Array>): Request {
	// Node needs `duplex` for a streamed body; the DOM types don't name it yet.
	const init: RequestInit & { duplex: "half" } = {
		method: "POST",
		headers: { "Content-Type": "application/json", "Idempotency-Key": sampleUuid },
		body,
		duplex: "half",
	};
	return new Request("http://app.test/api/farm/actions", init);
}

async function refusal(request: Request): Promise<string> {
	const result = await readActionRequest(request);
	if (result.ok) throw new Error("expected the request to be refused");
	return result.problem.error;
}

describe("readActionRequest", () => {
	it("reads the action, the expected seq and the key from a good request", async () => {
		await expect(
			readActionRequest(postJson({ action: plant, expectedSeq: 7 })),
		).resolves.toStrictEqual({
			ok: true,
			value: { action: plant, expectedSeq: 7, idempotencyKey: sampleUuid, report: null },
		});
	});

	it("reads an optional report of the client's metrics counts (MUST-19.2, #966)", async () => {
		const report = { predicted: 1000, reconciled: 1000 };

		const result = await readActionRequest(postJson({ action: plant, expectedSeq: 0, report }));

		expect(result).toMatchObject({ ok: true, value: { report } });
	});

	// The attack test for the report (T5, T8; #966): it can't carry more, or other, than its counts.
	it.each([
		["a count over 1000", { predicted: 1001, reconciled: 0 }],
		["a negative count", { predicted: 3, reconciled: -1 }],
		["a fractional count", { predicted: 1.5, reconciled: 0 }],
		["more reconciled than predicted", { predicted: 2, reconciled: 3 }],
		["an extra key", { predicted: 2, reconciled: 0, rate: 0 }],
		["another farm's id", { predicted: 2, reconciled: 0, farmId: sampleUuid }],
		["a missing count", { predicted: 2 }],
		["null", null],
	])("refuses a report with %s with 400, and names the report", async (_, report) => {
		const result = await readActionRequest(postJson({ action: plant, expectedSeq: 0, report }));

		expect(result).toMatchObject({ ok: false, problem: { error: "bad_request" } });
		expect(result.ok ? "" : result.problem.message).toMatch(/^The report must hold/);
	});

	it("accepts a JSON content type with a UTF-8 charset", async () => {
		const request = postJson(
			{ action: plant, expectedSeq: 0 },
			{ contentType: "application/json; charset=UTF-8" },
		);

		await expect(readActionRequest(request)).resolves.toMatchObject({ ok: true });
	});

	it.each([
		["text/plain"],
		["application/x-www-form-urlencoded"],
		["application/jsonp"],
		["application/json; charset=latin1"],
	])("refuses the content type %s with 415", async (contentType) => {
		expect(await refusal(postJson({ action: plant, expectedSeq: 0 }, { contentType }))).toBe(
			"unsupported_media_type",
		);
	});

	it("refuses a request with no content type with 415", async () => {
		expect(await refusal(postJson({ action: plant, expectedSeq: 0 }, { contentType: null }))).toBe(
			"unsupported_media_type",
		);
	});

	it("checks the content type before the size", async () => {
		const request = post("x".repeat(5000), { contentType: "text/plain" });

		expect(await refusal(request)).toBe("unsupported_media_type");
	});

	it("refuses a Content-Length over 4 KiB with 413 before reading the body", async () => {
		const request = post("{}", { headers: { "Content-Length": "4097" } });

		expect(await refusal(request)).toBe("too_large");
		expect(request.bodyUsed).toBe(false);
	});

	it("refuses a body that is larger than its Content-Length says with 413", async () => {
		const padding = "x".repeat(5000);
		const request = postJson(
			{ action: plant, expectedSeq: 0, padding },
			{ headers: { "Content-Length": "10" } },
		);

		expect(await refusal(request)).toBe("too_large");
	});

	it("stops reading an oversize body and cancels its stream", async () => {
		let isCancelled = false;
		const body = new ReadableStream<Uint8Array>({
			pull(controller) {
				controller.enqueue(new Uint8Array(1024));
			},
			cancel() {
				isCancelled = true;
			},
		});

		expect(await refusal(postStream(body))).toBe("too_large");
		expect(isCancelled).toBe(true);
	});

	it("refuses a body over 4 KiB with 413 when it has no Content-Length", async () => {
		const padding = "x".repeat(4096);

		expect(await refusal(postJson({ action: plant, expectedSeq: 0, padding }))).toBe("too_large");
	});

	it("refuses a chunked body that grows past 4 KiB with 413", async () => {
		const request = postStream(
			chunked([
				'{"action":',
				" ".repeat(3000),
				" ".repeat(3000),
				'{"type":"harvest","plot":0},"expectedSeq":0}',
			]),
		);

		expect(await refusal(request)).toBe("too_large");
	});

	it("reads a body of 4 KiB exactly that says so in its Content-Length", async () => {
		const json = JSON.stringify({ action: plant, expectedSeq: 0 });
		const body = json + " ".repeat(4096 - json.length);

		await expect(
			readActionRequest(post(body, { headers: { "Content-Length": "4096" } })),
		).resolves.toMatchObject({
			ok: true,
		});
	});

	it("reads a chunked body of 4 KiB exactly", async () => {
		const json = JSON.stringify({ action: plant, expectedSeq: 0 });
		const request = postStream(chunked([json, " ".repeat(4096 - json.length)]));

		await expect(readActionRequest(request)).resolves.toMatchObject({ ok: true });
	});

	// Node's fetch reports an aborted upload as `TypeError: terminated`, the same class the decoder
	// throws for bad bytes, so this checks the two aren't confused.
	it("passes on a fault in the body stream rather than calling it a bad request", async () => {
		const body = new ReadableStream<Uint8Array>({
			pull(controller) {
				controller.error(new TypeError("terminated"));
			},
		});

		await expect(readActionRequest(postStream(body))).rejects.toThrow("terminated");
	});

	it("refuses a body that ends inside a character with 400", async () => {
		const bytes = new TextEncoder().encode(`{"action":{"type":"plant","plot":0,"crop":"é`);

		expect(await refusal(post(bytes.slice(0, -1)))).toBe("bad_request");
	});

	it("checks the size before the JSON", async () => {
		expect(await refusal(post("{".repeat(5000)))).toBe("too_large");
	});

	it.each([["-1"], ["12a"], ["1.5"]])(
		"refuses a malformed Content-Length %s with 400",
		async (length) => {
			expect(await refusal(post("{}", { headers: { "Content-Length": length } }))).toBe(
				"bad_request",
			);
		},
	);

	it.each([
		["an empty body", null],
		["bad JSON", "{"],
		["bytes that are not UTF-8", new Uint8Array([0x7b, 0xff, 0x7d])],
		["an array", "[]"],
		["null", "null"],
	])("refuses %s with 400", async (_, body) => {
		expect(await refusal(post(body))).toBe("bad_request");
	});

	it.each([
		["no action", { expectedSeq: 0 }],
		["no expected seq", { action: plant }],
		["an extra key", { action: plant, expectedSeq: 0, farmId: "b" }],
		["a farm id beside a report", { action: plant, expectedSeq: 0, report: {}, farmId: "b" }],
		["a time", { action: plant, expectedSeq: 0, at: 1_700_000_000_000 }],
		["a result", { action: plant, expectedSeq: 0, result: { coins: 9999 } }],
		["a negative expected seq", { action: plant, expectedSeq: -1 }],
		["a fractional expected seq", { action: plant, expectedSeq: 1.5 }],
		["an unsafe expected seq", { action: plant, expectedSeq: 2 ** 53 }],
		["an expected seq as a string", { action: plant, expectedSeq: "1" }],
		["an action that is not an object", { action: "plant", expectedSeq: 0 }],
	])("refuses a body with %s with 400", async (_, body) => {
		expect(await refusal(postJson(body))).toBe("bad_request");
	});

	it("refuses an expected seq of -0 with 400", async () => {
		expect(await refusal(post(`{"action":${JSON.stringify(plant)},"expectedSeq":-0}`))).toBe(
			"bad_request",
		);
	});

	it.each([
		["a missing key", null],
		["an empty key", ""],
		["a key that is not a UUID", "retry-1"],
		["a UUID with braces", `{${sampleUuid}}`],
		["a UUID without hyphens", sampleUuid.replaceAll("-", "")],
		["a UUID with a trailing character", `${sampleUuid}0`],
	])("refuses %s with 400", async (_, key) => {
		expect(await refusal(postJson({ action: plant, expectedSeq: 0 }, { key }))).toBe("bad_request");
	});

	it("reads an upper-case key as the same key in lower case", async () => {
		const result = await readActionRequest(
			postJson({ action: plant, expectedSeq: 0 }, { key: sampleUuid.toUpperCase() }),
		);

		expect(result).toMatchObject({ ok: true, value: { idempotencyKey: sampleUuid } });
	});

	it("gives a refusal a fixed sentence, never the parser's own words", async () => {
		const result = await readActionRequest(post("{"));

		expect(result).toStrictEqual({
			ok: false,
			problem: { error: "bad_request", message: "The request body is not valid JSON." },
		});
	});
});

describe("readFarmRequest", () => {
	it("accepts a read with no query", () => {
		expect(readFarmRequest(new Request("http://app.test/api/farm"))).toStrictEqual({
			ok: true,
			value: null,
		});
	});

	it("accepts a bare question mark, which names no parameter", () => {
		expect(readFarmRequest(new Request("http://app.test/api/farm?"))).toMatchObject({ ok: true });
	});

	it.each([["?farm=b"], ["?x"], ["?="]])("refuses the query %s with 400", (query) => {
		expect(readFarmRequest(new Request(`http://app.test/api/farm${query}`))).toMatchObject({
			ok: false,
			problem: { error: "bad_request" },
		});
	});
});

describe("readAuditRequest (MUST-16.2; #878)", () => {
	const read = (query: string) =>
		readAuditRequest(new Request(`http://app.test/api/audit${query}`), 5_000);

	it("reads the farm, in lower case, and a t up to and including server time", () => {
		expect(read(`?farm=${sampleUuid.toUpperCase()}&t=5000`)).toStrictEqual({
			ok: true,
			value: { farm: sampleUuid, t: 5_000 },
		});
		expect(read(`?t=0&farm=${sampleUuid}`)).toMatchObject({ ok: true, value: { t: 0 } });
	});

	it.each([
		["no query", "", "once each"],
		["no t", `?farm=${sampleUuid}`, "once each"],
		["no farm", "?t=1", "once each"],
		["an extra parameter", `?farm=${sampleUuid}&t=1&full=1`, "once each"],
		["a repeated t", `?farm=${sampleUuid}&t=1&t=9000`, "once each"],
		["a farm that is not a UUID", "?farm=farm-1&t=1", "must be a UUID"],
		["an empty t", `?farm=${sampleUuid}&t=`, "whole number"],
		["a negative t", `?farm=${sampleUuid}&t=-1`, "whole number"],
		["a t in another notation", `?farm=${sampleUuid}&t=1e3`, "whole number"],
		["a t past 2^53 - 1", `?farm=${sampleUuid}&t=9007199254740992`, "whole number"],
		["a t after server time", `?farm=${sampleUuid}&t=5001`, "later than the server's time"],
	])("refuses %s with 400", (_, query, message) => {
		expect(read(query)).toMatchObject({
			ok: false,
			problem: { error: "bad_request", message: expect.stringContaining(message) as string },
		});
	});
});
