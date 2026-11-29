import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { runBlock, stripComments } from "./workflow-step.mjs";

// The fire step of factory-fire.yml (#706; ADR-0012, section 1), run exactly as the workflow has it,
// with real curl against a stubbed fire endpoint: an https server on 127.0.0.1 with a throwaway
// certificate that CURL_CA_BUNDLE trusts. The token is a dummy; nothing here reaches Anthropic.
const WORKFLOW = fileURLToPath(new URL("../../workflows/factory-fire.yml", import.meta.url));
const yml = readFileSync(WORKFLOW, "utf8");
const code = stripComments;
const STEP = runBlock(yml, "Fire the routine once");
const TOKEN = "sk-ant-oat01-DUMMY_fixture-token_706";
const SESSION = "session_01HJKLMNOPQRSTUVWXYZ";
// The id probe run 46199303731 logged (#731): the live API's shape, not the docs'.
const LIVE = "cse_012K7ytV7PYkyuXrrg9ut1BQ";

let certDir;
let server;
let origin;
// Each request the stub saw, and what it answers the next one with.
let requests;
let answer;
let held;

beforeAll(async () => {
	certDir = mkdtempSync(join(tmpdir(), "factory-fire-cert-"));
	const made = spawnSync(
		"openssl",
		[
			...["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=127.0.0.1"],
			...["-addext", "subjectAltName=IP:127.0.0.1"],
			...["-keyout", join(certDir, "key.pem"), "-out", join(certDir, "cert.pem")],
		],
		{ encoding: "utf8" },
	);
	if (made.status !== 0) throw new Error(`openssl failed: ${made.stderr}`);
	server = createServer(
		{
			key: readFileSync(join(certDir, "key.pem")),
			cert: readFileSync(join(certDir, "cert.pem")),
		},
		(req, res) => {
			let body = "";
			req.on("data", (c) => (body += c));
			req.on("end", () => {
				requests.push({ method: req.method, url: req.url, headers: req.headers, body });
				answer(req, res);
			});
		},
	);
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	origin = `https://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
	server.closeAllConnections();
	await new Promise((resolve) => server.close(resolve));
	rmSync(certDir, { recursive: true, force: true });
});

beforeEach(() => {
	requests = [];
	held = [];
	answer = routineFire();
});
afterEach(() => server.closeAllConnections());

// The documented 200 (routines-fire docs, "Response"), with any field replaced.
function routineFire(fields = {}) {
	return reply(200, {
		type: "routine_fire",
		claude_code_session_id: SESSION,
		claude_code_session_url: `https://claude.ai/code/${SESSION}`,
		...fields,
	});
}

function reply(status, body, headers = {}) {
	return (_req, res) => {
		res.writeHead(status, { "content-type": "application/json", ...headers });
		res.end(typeof body === "string" ? body : JSON.stringify(body));
	};
}

// An unset variable is left out of the environment, as a missing `vars.` value never is: Actions
// hands it over as the empty string. Both are tested.
const defined = (env) => Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined));

const errorBody = (type, message) => ({ type: "error", error: { type, message } });

// Runs the step with the env the workflow hands it; resolves once bash exits.
async function fire(env = {}) {
	const dir = mkdtempSync(join(tmpdir(), "factory-fire-"));
	try {
		writeFileSync(join(dir, "step.sh"), STEP);
		writeFileSync(join(dir, "out"), "");
		writeFileSync(join(dir, "summary"), "");
		const child = spawn("bash", [join(dir, "step.sh")], {
			cwd: dir,
			env: defined({
				PATH: process.env.PATH,
				CURL_CA_BUNDLE: join(certDir, "cert.pem"),
				GITHUB_OUTPUT: join(dir, "out"),
				GITHUB_STEP_SUMMARY: join(dir, "summary"),
				FACTORY_ENABLED: "true",
				// The stub is on 127.0.0.1: only this test-only switch lets the step reach it (#710).
				FIRE_TEST_LOOPBACK: "1",
				FIRE_URL: `${origin}/v1/claude_code/routines/trig_01ABCdef/fire`,
				FIRE_TOKEN: TOKEN,
				MODE: "probe",
				NUMBER: "705",
				...env,
			}),
		});
		let log = "";
		child.stdout.on("data", (c) => (log += c));
		child.stderr.on("data", (c) => (log += c));
		const status = await new Promise((resolve) => child.on("close", resolve));
		const out = readFileSync(join(dir, "out"), "utf8");
		const summary = readFileSync(join(dir, "summary"), "utf8");
		return { status, log, out, summary, all: log + out + summary };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

describe("the fire step's request", () => {
	it("POSTs only `<mode> <N>` as text, with the bearer token and the API version", async () => {
		const r = await fire({ MODE: "issue", NUMBER: "605" });
		expect(r.status).toBe(0);
		expect(requests).toHaveLength(1);
		const [req] = requests;
		expect(req.method).toBe("POST");
		expect(req.url).toBe("/v1/claude_code/routines/trig_01ABCdef/fire");
		expect(req.headers.authorization).toBe(`Bearer ${TOKEN}`);
		expect(req.headers["anthropic-version"]).toBe("2026-10-21");
		expect(req.headers["content-type"]).toBe("application/json");
		expect(JSON.parse(req.body)).toEqual({ text: "issue 605" });
	});

	it("logs the status, type, session id and URL of a 200, and outputs the session", async () => {
		const r = await fire();
		expect(r.log.trim()).toBe(
			`FIRE ok: \`probe 705\`: HTTP 200, type routine_fire, session ${SESSION}, https://claude.ai/code/${SESSION}`,
		);
		expect(r.out).toBe(`session_id=${SESSION}\nsession_url=https://claude.ai/code/${SESSION}\n`);
		expect(r.summary).toContain("FIRE ok:");
	});

	// The documented answer (routines-fire docs, "Response") is the beforeEach fixture. Session links
	// in this account's cloud sessions carry a query (`?from=cli&m=0`); the probe of #729 answered
	// 200 and routine_fire, but its id or URL didn't pass. The query and any fragment are dropped
	// before the character filter, so the logged URL is the session's own link.
	it.each([
		["the query seen on this account's session links", "?from=cli&m=0"],
		["a query holding an underscore", "?from=routine_fire&m=0"],
		["a query holding a dash, a dot and an escape", "?utm-source=api.fire&x=%2F"],
		["a fragment", "#events"],
		["a query and a fragment", "?from=cli#events"],
	])("logs FIRE ok with the bare session URL when it carries %s", async (_n, tail) => {
		answer = routineFire({ claude_code_session_url: `https://claude.ai/code/${SESSION}${tail}` });
		const r = await fire();
		expect(r.status).toBe(0);
		expect(r.log.trim()).toBe(
			`FIRE ok: \`probe 705\`: HTTP 200, type routine_fire, session ${SESSION}, https://claude.ai/code/${SESSION}`,
		);
		expect(r.out).toBe(`session_id=${SESSION}\nsession_url=https://claude.ai/code/${SESSION}\n`);
	});

	// The live API's answer differs from the docs' example: probe run 46199303731 (28 Nov 2026,
	// #731) got a `cse_` id and a `https://claude.ai/code/cse_<id>` link. Both shapes pass.
	it.each([
		["the live answer of run 46199303731", LIVE, ""],
		["the live answer with a query", LIVE, "?from=cli&m=0"],
		["a cse_ id of 100 characters after the prefix", `cse_${"a".repeat(100)}`, ""],
		["a session_ id of 100 characters after the prefix", `session_${"a".repeat(100)}`, ""],
	])("logs FIRE ok for %s", async (_n, id, tail) => {
		answer = routineFire({
			claude_code_session_id: id,
			claude_code_session_url: `https://claude.ai/code/${id}${tail}`,
		});
		const r = await fire();
		expect(r.status).toBe(0);
		expect(r.log.trim()).toBe(
			`FIRE ok: \`probe 705\`: HTTP 200, type routine_fire, session ${id}, https://claude.ai/code/${id}`,
		);
		expect(r.out).toBe(`session_id=${id}\nsession_url=https://claude.ai/code/${id}\n`);
	});

	it("fails a 200 whose body isn't a routine_fire, and outputs no session", async () => {
		answer = reply(200, { type: "routine_fire", claude_code_session_id: "x\nsession_url=evil" });
		const r = await fire();
		expect(r.status).toBe(1);
		expect(r.log).toMatch(/^FIRE unknown: `probe 705`: HTTP 200 but not a routine_fire answer/m);
		expect(r.out).toBe("");
	});

	// So a 200 that still doesn't pass tells the next probe why: the line names each field that
	// failed and shows the shaped values, never the raw ones.
	it.each([
		[
			"a cse_ id the filter would change",
			{ claude_code_session_id: "cse_01-ABC" },
			`session id (type 'routine_fire', session id 'cse_01ABC', URL 'https://claude.ai/code/${SESSION}')`,
		],
		[
			"a session id of another prefix",
			{ claude_code_session_id: "sess_01ABC" },
			`session id (type 'routine_fire', session id 'sess_01ABC', URL 'https://claude.ai/code/${SESSION}')`,
		],
		[
			"a session URL of another prefix",
			{ claude_code_session_url: "https://claude.ai/code/cs_01ABC" },
			`session URL (type 'routine_fire', session id '${SESSION}', URL 'https://claude.ai/code/cs_01ABC')`,
		],
		[
			"a cse_ id and link the filter would change",
			{
				claude_code_session_id: `${LIVE}-x`,
				claude_code_session_url: `https://claude.ai/code/${LIVE}%2F`,
			},
			`session id, session URL (type 'routine_fire', session id '${LIVE}x', URL 'https://claude.ai/code/${LIVE}2F')`,
		],
		[
			"a cse_ id over 100 characters after the prefix",
			{
				claude_code_session_id: `cse_${"a".repeat(101)}`,
				claude_code_session_url: `https://claude.ai/code/cse_${"a".repeat(101)}`,
			},
			`session id, session URL (type 'routine_fire', session id 'cse_${"a".repeat(101)}', URL 'https://claude.ai/code/cse_${"a".repeat(101)}')`,
		],
		[
			"a cse_ link on a host that starts like claude.ai",
			{
				claude_code_session_id: LIVE,
				claude_code_session_url: `https://claude.ai.evil.example/code/${LIVE}`,
			},
			`session URL (type 'routine_fire', session id '${LIVE}', URL 'https://claude.ai.evil.example/code/${LIVE}')`,
		],
		[
			"a cse_ link over plain http",
			{ claude_code_session_id: LIVE, claude_code_session_url: `http://claude.ai/code/${LIVE}` },
			`session URL (type 'routine_fire', session id '${LIVE}', URL 'http://claude.ai/code/${LIVE}')`,
		],
		// The id and the link must name the same session (#731), each shape valid on its own.
		[
			"a cse_ id and the documented session_ link",
			{ claude_code_session_id: LIVE },
			`mismatched id and URL (type 'routine_fire', session id '${LIVE}', URL 'https://claude.ai/code/${SESSION}')`,
		],
		[
			"a session_ id and a cse_ link with the same tail",
			{ claude_code_session_url: "https://claude.ai/code/cse_01HJKLMNOPQRSTUVWXYZ" },
			`mismatched id and URL (type 'routine_fire', session id '${SESSION}', URL 'https://claude.ai/code/cse_01HJKLMNOPQRSTUVWXYZ')`,
		],
		[
			"two cse_ ids that differ",
			{
				claude_code_session_id: LIVE,
				claude_code_session_url: "https://claude.ai/code/cse_012K7ytV7PYkyuXrrg9ut1BR",
			},
			`mismatched id and URL (type 'routine_fire', session id '${LIVE}', URL 'https://claude.ai/code/cse_012K7ytV7PYkyuXrrg9ut1BR')`,
		],
		[
			"a link whose id only starts with the session id",
			{ claude_code_session_id: LIVE, claude_code_session_url: `https://claude.ai/code/${LIVE}X` },
			`mismatched id and URL (type 'routine_fire', session id '${LIVE}', URL 'https://claude.ai/code/${LIVE}X')`,
		],
		[
			"another type and mismatched ids",
			{ type: "message", claude_code_session_id: LIVE },
			`type, mismatched id and URL (type 'message', session id '${LIVE}', URL 'https://claude.ai/code/${SESSION}')`,
		],
		[
			"a session id the filter would change",
			{ claude_code_session_id: "session_01-ABC" },
			`session id (type 'routine_fire', session id 'session_01ABC', URL 'https://claude.ai/code/${SESSION}')`,
		],
		[
			"a session URL the filter would change",
			{ claude_code_session_url: `https://claude.ai/code/${SESSION}%2F` },
			`session URL (type 'routine_fire', session id '${SESSION}', URL 'https://claude.ai/code/${SESSION}2F')`,
		],
		[
			"a session URL with a second line",
			{ claude_code_session_url: `https://claude.ai/code/${SESSION}\nhttps://evil.example` },
			`session URL (type 'routine_fire', session id '${SESSION}', URL 'https://claude.ai/code/${SESSION}')`,
		],
		[
			"a session URL on another path",
			{ claude_code_session_url: `https://claude.ai/code/sessions/${SESSION}/?from=cli` },
			`session URL (type 'routine_fire', session id '${SESSION}', URL 'https://claude.ai/code/sessions/${SESSION}/')`,
		],
		[
			"a session URL on another host only",
			{ claude_code_session_url: `https://evil.example/code/${SESSION}` },
			`session URL (type 'routine_fire', session id '${SESSION}', URL 'https://evil.example/code/${SESSION}')`,
		],
		[
			"a session URL on a host that starts like claude.ai",
			{ claude_code_session_url: `https://claude.ai.evil.example/code/${SESSION}` },
			`session URL (type 'routine_fire', session id '${SESSION}', URL 'https://claude.ai.evil.example/code/${SESSION}')`,
		],
		[
			"a session URL over plain http",
			{ claude_code_session_url: `http://claude.ai/code/${SESSION}` },
			`session URL (type 'routine_fire', session id '${SESSION}', URL 'http://claude.ai/code/${SESSION}')`,
		],
		[
			"a session URL whose path holds a space and an ampersand",
			{ claude_code_session_url: `https://claude.ai/code/${SESSION} &x` },
			`session URL (type 'routine_fire', session id '${SESSION}', URL 'https://claude.ai/code/${SESSION}x')`,
		],
		[
			"a type with more after it",
			{ type: "routine_fire1" },
			`type (type 'routine_fire', session id '${SESSION}', URL 'https://claude.ai/code/${SESSION}')`,
		],
		[
			"a type with a second line",
			{ type: "routine_fire\nanything" },
			`type (type 'routine_fire', session id '${SESSION}', URL 'https://claude.ai/code/${SESSION}')`,
		],
		[
			"a session URL on another host and path",
			{ claude_code_session_url: `https://evil.example/$(id)/${SESSION}` },
			`session URL (type 'routine_fire', session id '${SESSION}', URL 'https://evil.example/id/${SESSION}')`,
		],
		[
			"no id, no URL and another type",
			{ type: "message", claude_code_session_id: 7, claude_code_session_url: null },
			"type, session id, session URL (type 'message', session id '', URL '')",
		],
	])("names what failed in a 200 with %s, through the filter", async (_n, fields, why) => {
		answer = routineFire(fields);
		const r = await fire();
		expect([r.status, r.out]).toEqual([1, ""]);
		expect(r.log.trim()).toBe(
			`FIRE unknown: \`probe 705\`: HTTP 200 but not a routine_fire answer: ${why}: a session may have started; check claude.ai/code`,
		);
	});

	it("fails a 200 whose id or URL is too long, and cuts each at 200 characters", async () => {
		answer = routineFire({
			claude_code_session_id: `session_${"a".repeat(500)}`,
			claude_code_session_url: `https://claude.ai/code/${"b".repeat(500)}`,
		});
		const r = await fire();
		expect(r.status).toBe(1);
		expect(r.log).toContain("not a routine_fire answer: session id, session URL (");
		expect(r.log).toContain(`session id 'session_${"a".repeat(192)}'`);
		expect(r.log).toContain(`URL 'https://claude.ai/code/${"b".repeat(177)}'`);
	});
});

describe("the fire step's handling of an error answer", () => {
	const later = "not retried, since the server may have started a session; check claude.ai/code";
	it.each([
		[400, "invalid_request_error", "The routine is paused.", "refused", ""],
		[401, "authentication_error", "Invalid bearer token.", "refused", ""],
		[403, "permission_error", "No access.", "refused", ""],
		[404, "not_found_error", "No such routine.", "refused", ""],
		[500, "api_error", "Try later.", "failed", `: ${later}`],
		[503, "overloaded_error", "Try later.", "failed", `: ${later}`],
	])(
		"fails a %i with one request, naming its error type and message",
		async (s, type, msg, verb, tail) => {
			answer = reply(s, errorBody(type, msg));
			const r = await fire();
			expect([r.status, requests.length, r.out]).toEqual([1, 1, ""]);
			expect(r.log.trim()).toBe(`FIRE ${verb}: \`probe 705\`: HTTP ${s} ${type}: ${msg}${tail}`);
		},
	);

	it("fails a 429 with its Retry-After, and doesn't retry", async () => {
		answer = reply(429, errorBody("rate_limit_error", "Limit reached."), { "retry-after": "1800" });
		const r = await fire();
		expect([r.status, requests.length]).toEqual([1, 1]);
		expect(r.log.trim()).toBe(
			"FIRE refused: `probe 705`: HTTP 429 rate_limit_error, Retry-After 1800 s: not retried; fire again once it has passed",
		);
	});

	it("prints no body that isn't JSON, only the status", async () => {
		answer = reply(502, "<html>bad gateway</html>");
		const r = await fire();
		expect(r.status).toBe(1);
		expect(r.log).toMatch(/^FIRE failed: `probe 705`: HTTP 502 no error type: not retried/m);
		expect(r.log).not.toContain("html");
	});
});

// A fire has no idempotency key: a request that may have reached the server is never sent again.
describe("a fire with no answer", () => {
	it("is not retried when it times out: one request, then a FIRE unknown line", async () => {
		// Holds the response open and never answers; afterEach drops the connection.
		answer = (_req, res) => held.push(res);
		const r = await fire({ FIRE_MAX_TIME: "1" });
		await sleep(500); // time for a second request, if one were coming
		expect(r.status).toBe(1);
		expect(requests).toHaveLength(1);
		expect(r.log).toMatch(
			/^FIRE unknown: `probe 705` got no answer \(curl exit 28, timed out\): not retried/m,
		);
		expect(r.out).toBe("");
	});

	it("is not retried when the connection drops: one request, then a FIRE unknown line", async () => {
		answer = (req) => req.socket.destroy();
		const r = await fire();
		await sleep(500); // time for a second request, if one were coming
		expect(r.status).toBe(1);
		expect(requests).toHaveLength(1);
		expect(r.log).toMatch(
			/^FIRE unknown: `probe 705` got no answer \(curl exit \d+\): not retried/m,
		);
	});
});

describe("the token", () => {
	const cases = [
		["a 200", () => answer],
		[
			"a 401 whose message echoes it",
			() => (answer = reply(401, errorBody("authentication_error", `bad ${TOKEN}`))),
		],
		["a 500 whose body echoes it", () => (answer = reply(500, `{"error": "${TOKEN}"}`))],
		[
			"a 200 whose type, session id and URL echo it",
			() =>
				(answer = routineFire({
					type: TOKEN,
					claude_code_session_id: `session_${TOKEN}`,
					claude_code_session_url: `https://claude.ai/code/${TOKEN}?t=${TOKEN}`,
				})),
		],
		[
			"a 200 whose session id and URL echo it across the 200-character cut",
			() =>
				(answer = routineFire({
					claude_code_session_id: `session_${"a".repeat(169)}${TOKEN}`,
					claude_code_session_url: `https://claude.ai/code/${"b".repeat(151)}${TOKEN}`,
				})),
		],
		[
			"a 200 whose cse_ id and link echo it",
			() =>
				(answer = routineFire({
					claude_code_session_id: `cse_${TOKEN}`,
					claude_code_session_url: `https://claude.ai/code/cse_${TOKEN}`,
				})),
		],
		["a dropped connection", () => (answer = (req) => req.socket.destroy())],
	];
	it.each(cases)(
		"never appears in the log, the outputs or the summary after %s",
		async (_n, set) => {
			set();
			const r = await fire();
			expect(r.all).not.toContain(TOKEN);
			expect(r.all).not.toContain("DUMMY_fixture");
		},
	);

	it("is masked where the server's message echoes it", async () => {
		answer = reply(401, errorBody("authentication_error", `bad ${TOKEN}`));
		const r = await fire();
		expect(r.log).toContain("authentication_error: bad [token]");
	});

	it("is masked where a 200's session id or URL echoes it, filtered or whole", async () => {
		answer = routineFire({
			claude_code_session_id: `session_${TOKEN}`,
			claude_code_session_url: `https://claude.ai/code/${TOKEN}`,
		});
		const r = await fire();
		expect(r.log).toContain("session id 'session_[token]', URL 'https://claude.ai/code/[token]'");
	});
});

describe("the refusals before any request", () => {
	it.each([
		["unset", undefined],
		["empty", ""],
		["false", "false"],
		["TRUE", "TRUE"],
		["true with a trailing space", "true "],
	])("fires nothing when FACTORY_ENABLED is %s", async (_n, value) => {
		const r = await fire({ FACTORY_ENABLED: value });
		expect(r.status).toBe(0);
		expect(requests).toHaveLength(0);
		expect(r.log).toMatch(
			/^FIRE none: switch off: FACTORY_ENABLED is .*, not true: nothing fired$/m,
		);
		expect(r.out).toBe("");
	});

	const mode = /^FIRE refused: not a mode .* and a number: nothing fired$/m;
	const url =
		/^FIRE refused: FACTORY_ROUTINE_URL isn't a routine's fire URL on https:\/\/api\.anthropic\.com/m;
	const token = /^FIRE refused: FACTORY_ROUTINE_TOKEN is unset or not one plain word/m;
	it.each([
		["an unknown mode", { MODE: "deploy" }, mode],
		["no mode", { MODE: "" }, mode],
		["a zero", { NUMBER: "0" }, mode],
		["a number with text after it", { NUMBER: "705 and more" }, mode],
		["a number with a newline", { NUMBER: "705\nissue 1" }, mode],
		["no URL", { FIRE_URL: "" }, url],
		[
			"a plain http URL",
			{ FIRE_URL: "http://127.0.0.1:1/v1/claude_code/routines/trig_01/fire" },
			url,
		],
		["a URL with another path", { FIRE_URL: "https://127.0.0.1:1/v1/messages" }, url],
		// #710: the token goes to api.anthropic.com only.
		...[
			"https://evil.example/v1/claude_code/routines/trig_01/fire",
			"https://api.anthropic.com.evil.example/v1/claude_code/routines/trig_01/fire",
			"https://api.anthropic.com:8443/v1/claude_code/routines/trig_01/fire",
			"https://user@api.anthropic.com/v1/claude_code/routines/trig_01/fire",
			"https://api-anthropic.com/v1/claude_code/routines/trig_01/fire",
			"https://localhost:1/v1/claude_code/routines/trig_01/fire",
		].map((u) => [`a fire URL on another host, ${u}`, { FIRE_URL: u }, url]),
		["no token", { FIRE_TOKEN: "" }, token],
		["a token holding a newline", { FIRE_TOKEN: "abc\nX-Other: 1" }, token],
		["a token holding a quote", { FIRE_TOKEN: 'abc"def' }, token],
	])("fires nothing for %s", async (_n, env, line) => {
		const r = await fire(env);
		expect([r.status, requests.length]).toEqual([2, 0]);
		expect(r.log).toMatch(line);
	});
});

// #710 (from PR #728's review): the token goes to api.anthropic.com and nowhere else.
describe("the fire host", () => {
	it("refuses the stub's loopback URL before any request unless the tests' switch is on", async () => {
		const r = await fire({ FIRE_TEST_LOOPBACK: undefined });
		expect([r.status, requests.length]).toEqual([2, 0]);
		expect(r.log).toMatch(/^FIRE refused: FACTORY_ROUTINE_URL isn't a routine's fire URL on/m);
		const empty = await fire({ FIRE_TEST_LOOPBACK: "" });
		expect([empty.status, requests.length]).toEqual([2, 0]);
	});

	// No request reaches Anthropic here: the empty token stops the step at the next check.
	it("lets a fire URL on api.anthropic.com past the URL check", async () => {
		const r = await fire({
			FIRE_TEST_LOOPBACK: undefined,
			FIRE_URL: "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCdef/fire",
			FIRE_TOKEN: "",
		});
		expect([r.status, requests.length]).toEqual([2, 0]);
		expect(r.log).toMatch(/^FIRE refused: FACTORY_ROUTINE_TOKEN is unset or not one plain word/m);
	});

	it("is never switched to loopback by the workflow", () => {
		expect(yml).not.toMatch(/FIRE_TEST_LOOPBACK:/);
		expect(code(yml).match(/FIRE_TEST_LOOPBACK/g)).toHaveLength(1);
	});
});

// #710 (from PR #728's review): only a 200 is an accepted fire; another 2xx with the same body is
// an answer the fire API doesn't give, so its outcome is unknown and nothing is output.
describe("a 2xx other than 200", () => {
	it.each([201, 202])(
		"ends FIRE unknown with exit 1 on a %i with a routine_fire body",
		async (s) => {
			answer = reply(s, {
				type: "routine_fire",
				claude_code_session_id: SESSION,
				claude_code_session_url: `https://claude.ai/code/${SESSION}`,
			});
			const { status, log, out } = await fire();
			expect({ status, out, sent: requests.length }).toEqual({ status: 1, out: "", sent: 1 });
			expect(log).toMatch(
				new RegExp(
					`^FIRE unknown: \`probe 705\`: HTTP ${s}, not an answer the fire API gives$`,
					"m",
				),
			);
		},
	);
});

describe("factory-fire.yml", () => {
	const src = code(yml);

	it("is the probe: a workflow_dispatch that fires `probe <number>`, 705 by default", () => {
		const dispatch = src.slice(
			src.indexOf("  workflow_dispatch:"),
			src.indexOf("  workflow_call:"),
		);
		expect(dispatch).toMatch(/^ {6}mode:\n[\s\S]*?options: \[probe\]\n {8}default: probe\n/m);
		expect(dispatch).toMatch(/^ {6}number:\n[\s\S]*?default: '705'\n/m);
		expect(src).toContain("MODE: ${{ inputs.mode }}");
		expect(src).toContain("NUMBER: ${{ inputs.number }}");
	});

	it("runs in environment factory-routine with no GITHUB_TOKEN permission and no checkout", () => {
		expect(src).toMatch(/^permissions: \{\}$/m);
		expect(src).toMatch(/^ {4}environment: factory-routine$/m);
		expect(src).toMatch(/^ {4}permissions: \{\}$/m);
		expect(src).not.toMatch(/uses:|actions\/checkout|GITHUB_TOKEN|github\.token/);
	});

	it("reads the token and URL only through env:, never as ${{ }} inside run:", () => {
		expect(src).toContain("FIRE_TOKEN: ${{ secrets.FACTORY_ROUTINE_TOKEN }}");
		expect(src).toContain("FIRE_URL: ${{ vars.FACTORY_ROUTINE_URL }}");
		expect(src).toContain("FACTORY_ENABLED: ${{ vars.FACTORY_ENABLED }}");
		expect(src.match(/secrets\./g)).toHaveLength(1);
		expect(STEP).not.toContain("${{");
	});

	it("sends one request: no retry flag, no redirects, the token on stdin", () => {
		const curl = STEP.slice(STEP.indexOf("curl -q"), STEP.indexOf("|| rc=$?"));
		expect(curl).not.toMatch(/--retry|-L\b|--location/);
		expect(curl).toContain("--proto '=https'");
		expect(curl).toContain("-H @-");
		expect(curl).toContain('<<<"Authorization: Bearer $FIRE_TOKEN"');
		expect(STEP.match(/\bcurl -/g)).toHaveLength(1);
	});
});

// The sweep fires through factory-fire.yml only when the admin picks the routine runtime (#706).
describe("sweep.yml and the routine", () => {
	const sweep = code(readFileSync(new URL("../../workflows/sweep.yml", import.meta.url), "utf8"));
	const job = (name) =>
		sweep.match(new RegExp(`^  ${name}:\\n[\\s\\S]*?(?=^  \\S|(?![\\s\\S]))`, "m"))[0];

	it("wakes on repository_dispatch factory-done, and never reads its payload", () => {
		expect(sweep).toMatch(/^ {2}repository_dispatch:\n {4}types: \[factory-done\]\n/m);
		expect(sweep).not.toContain("client_payload");
	});

	// #710: the sweep keeps one run-level group, `factory-sweep` for every wake (an event that
	// isn't one gets a throwaway group, review-handoff.test.mjs), and the fire job holds the one
	// job-level group `factory-fire`, shared by the probe and the sweep's fire.
	it("keeps one run-level group for the sweep, and one job-level group factory-fire for the fire", () => {
		expect(sweep.match(/concurrency:/g)).toHaveLength(1);
		expect(sweep).toMatch(/^concurrency:\n {2}group: >-\n/m);
		expect(sweep).toMatch(
			/&& 'factory-sweep' \|\| format\('factory-sweep-idle-\{0\}', github\.run_id\) \}\}\n {2}cancel-in-progress: false$/m,
		);
		const fire = code(yml);
		expect(fire.match(/concurrency:/g)).toHaveLength(1);
		expect(fire).toMatch(
			/^ {4}permissions: \{\}\n {4}concurrency:\n {6}group: factory-fire\n {6}cancel-in-progress: false\n/m,
		);
		expect(fire).not.toMatch(/^concurrency:/m);
	});

	it("fires only after select ran, which runs only with the switch on", () => {
		expect(job("select")).toMatch(/^ {6}needs\.switch\.outputs\.run == 'true' &&$/m);
		const fire = job("fire");
		expect(fire).toMatch(/^ {4}needs: \[select, labels\]\n/m);
		expect(fire).toContain("needs.select.result == 'success'");
		expect(fire).toContain("(needs.select.outputs.issue != '' || needs.select.outputs.pr != '')");
	});

	it("fires the routine or dispatches factory.yml, never both, factory.yml unless it reads routine", () => {
		expect(job("fire")).toContain("always() && vars.FACTORY_RUNTIME == 'routine' &&");
		expect(job("dispatch")).toContain("always() && vars.FACTORY_RUNTIME != 'routine' &&");
		// The third: select's decide step reads it too, for the routine's claim and conflicts (#710).
		expect(sweep.match(/vars\.FACTORY_RUNTIME/g)).toHaveLength(3);
		expect(job("select")).toContain("FACTORY_RUNTIME: ${{ vars.FACTORY_RUNTIME }}");
	});

	it("sends select's mode with the PR or the issue, in no environment of its own", () => {
		const fire = job("fire");
		expect(fire).toMatch(
			/^ {4}permissions: \{\}\n {4}uses: \.\/\.github\/workflows\/factory-fire\.yml\n/m,
		);
		expect(fire).toContain("mode: ${{ needs.select.outputs.mode }}");
		expect(fire).toContain(
			"number: ${{ needs.select.outputs.pr != '' && needs.select.outputs.pr || needs.select.outputs.issue }}",
		);
		expect(fire).not.toMatch(/environment:/);
	});

	// #777: a called workflow's environment secret resolves to an empty string unless the caller
	// passes it ("Reuse workflows", "Passing inputs and secrets to a reusable workflow"), and the
	// sweep passed none, so run 46262048547's fire was refused. The caller passes the one secret by
	// name: its value exists only in factory-routine, which the called job enters (main only).
	it("passes FACTORY_ROUTINE_TOKEN by name and nothing else: no inherit, no other secret", () => {
		const fire = job("fire");
		expect(fire).toMatch(
			/^ {4}secrets:\n {6}FACTORY_ROUTINE_TOKEN: \$\{\{ secrets\.FACTORY_ROUTINE_TOKEN \}\}\n/m,
		);
		expect(fire).not.toMatch(/inherit/);
		expect(fire.match(/secrets\./g)).toHaveLength(1);
	});

	it("is a workflow_call with a mode and a number, and requires the token from its caller", () => {
		const src = code(yml);
		expect(src).toMatch(/^ {2}workflow_call:\n {4}inputs:\n {6}mode:\n[\s\S]*?^ {6}number:\n/m);
		// required: a caller that passes nothing fails the run instead of firing with an empty token.
		const call = src.slice(src.indexOf("  workflow_call:"), src.indexOf("\npermissions:"));
		expect(call).toMatch(
			/^ {4}secrets:\n {6}FACTORY_ROUTINE_TOKEN:\n(?: {8}description: .*\n)? {8}required: true\n/m,
		);
	});

	// The chain with the switch off: the sweep's choice writes no issue and no PR, so the fire job's
	// condition fails, and the fire step itself would send nothing either.
	it("fires nothing when FACTORY_ENABLED isn't true", async () => {
		const dir = mkdtempSync(join(tmpdir(), "factory-fire-sweep-"));
		try {
			writeFileSync(join(dir, "out"), "");
			const res = spawnSync(
				"node",
				[fileURLToPath(new URL("../factory-sweep.mjs", import.meta.url))],
				{
					encoding: "utf8",
					env: {
						PATH: process.env.PATH,
						FACTORY_ENABLED: "false",
						SWEEP_DIR: "/nonexistent",
						GITHUB_OUTPUT: join(dir, "out"),
					},
				},
			);
			expect(res.status).toBe(0);
			expect(readFileSync(join(dir, "out"), "utf8")).toMatch(/^issue=\npr=\n/);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
		const r = await fire({ FACTORY_ENABLED: "false", MODE: "issue", NUMBER: "605" });
		expect([r.status, requests.length]).toEqual([0, 0]);
	});
});
