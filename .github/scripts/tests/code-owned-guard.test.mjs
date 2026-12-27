import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import {
	ACTIONS_APP,
	audienceOf,
	checkCodeOwned,
	fromMain,
	isAdminRemoval,
	isOwned,
	parseCodeOwners,
	writeVerdict,
} from "../code-owned-guard.mjs";

const SCRIPT = fileURLToPath(new URL("../code-owned-guard.mjs", import.meta.url));
// The real list, so a pattern style added there is matched the way GitHub matches it.
const RULES = parseCodeOwners(
	readFileSync(fileURLToPath(new URL("../../CODEOWNERS", import.meta.url)), "utf8"),
);
const HEAD = "b".repeat(40);
const OLD = "a".repeat(40);
// The id of the record the fake `writeRecord` writes.
const WRITTEN = 900;
// The merge bases of the signed-off head (OLD) and of the head pushed after it (HEAD).
const OLD_BASE = "c".repeat(40);
const NEW_BASE = "d".repeat(40);

const ADMIN = { login: "sssoto17", type: "User" };
const FACTORY = { login: "sunny-factory[bot]", type: "Bot" };
const ACTIONS_BOT = { login: "github-actions[bot]", type: "Bot" };
const SOMEONE = { login: "someone", type: "User" };

// An issue event on the PR's label, as `GET issues/<n>/events` lists it.
let nextId = 100;
const labelEvent = (event, actor, more = {}) => ({
	id: nextId++,
	event,
	actor,
	label: { name: "review:admin" },
	created_at: "2026-11-23T12:00:00Z",
	performed_via_github_app: null,
	...more,
});
const added = (actor = FACTORY) => labelEvent("labeled", actor);
const removed = (actor = ADMIN, more) => labelEvent("unlabeled", actor, more);

// GitHub's OIDC issuer, faked: a key pair whose public half stands in for the published JWKS.
const REPO = "sssoto17/sunny-pastures";
const PR = 337;
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEYS = [{ ...pair.publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256" }];
const OTHER_KEY = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (claims, { key = pair.privateKey, kid = "k1", alg = "RS256" } = {}) => {
	const data = `${b64({ alg, kid, typ: "JWT" })}.${b64(claims)}`;
	return `${data}.${sign("RSA-SHA256", Buffer.from(data), key).toString("base64url")}`;
};
// The claims of a token that main's code-owned.yml asked for on a pull_request_target run.
const mainClaims = (head = HEAD, more = {}) => ({
	iss: "https://token.actions.githubusercontent.com",
	aud: audienceOf(REPO, PR, head),
	repository: REPO,
	workflow_ref: `${REPO}/.github/workflows/code-owned.yml@refs/heads/main`,
	event_name: "pull_request_target",
	ref: "refs/heads/main",
	iat: Date.parse("2026-11-23T12:00:09Z") / 1000, // the label events' time, and a moment more
	...more,
});
// A `code-owned / sign-off` check run on `sha` carrying `token`, by Actions' App unless `app`.
const record = (id, { sha = HEAD, token = jwt(mainClaims(sha)), app = ACTIONS_APP } = {}) => ({
	id,
	head_sha: sha,
	app: { id: app },
	output: { summary: `Sign-off: ...\n\ntoken: ${token}` },
});

// The run's event: by default a push (`synchronize`) of HEAD.
const event = (more = {}, head = HEAD) => ({
	action: "synchronize",
	repository: { full_name: "sssoto17/sunny-pastures" },
	pull_request: { number: 337, head: { sha: head } },
	...more,
});
// The `unlabeled` event a removal fires, sent by `actor`, raised while `head` was the PR's head.
const unlabeled = (actor = ADMIN, head = HEAD) =>
	event({ action: "unlabeled", label: { name: "review:admin" }, sender: actor }, head);

// Stands in for REST, so each case sets only the PR state it's about. `labels` is live: escalate,
// rearm and writeRecord change it as GitHub would, and `log` records each write.
const github = ({
	files = ["CONSTRAINTS.md"],
	labels = [],
	events = [],
	head = HEAD,
	changed = files.length,
	records = [],
	lag = 0,
	labelLag = 0,
	recordLag = 0,
	keyLag = 0,
	changedDiff = null,
}) => {
	const log = [];
	const state = { labels: [...labels], records: [...records], slept: 0, keyReads: [], waits: [] };
	let reads = 0;
	let pulls = 0;
	let recordReads = 0;
	let keyReads = 0;
	const deps = {
		rules: RULES,
		// The first `labelLag` reads still list review:admin, as REST can just after a removal.
		getPull: async () => ({
			head: { sha: head },
			base: { ref: "main" },
			changed_files: changed,
			labels: [...state.labels, ...(pulls++ < labelLag ? ["review:admin"] : [])].map((name) => ({
				name,
			})),
		}),
		listFiles: async () => files.map((f) => (typeof f === "string" ? { filename: f } : f)),
		// The first `lag` reads miss the last event, as a lagging REST list would.
		listEvents: async () => (reads++ < lag ? events.slice(0, -1) : events),
		// The first `recordLag` reads miss the record this run wrote (`WRITTEN`), as the check-runs
		// list can just after the write (#638, run 45268665252).
		listRecords: async (sha) => {
			const lagging = recordReads++ < recordLag;
			return state.records.filter((r) => r.head_sha === sha && !(lagging && r.id === WRITTEN));
		},
		// The first `keyLag` reads answer stale keys, without the one the record's token names.
		getKeys: async (fresh) => {
			state.keyReads.push(fresh === true);
			return keyReads++ < keyLag ? [] : KEYS;
		},
		escalate: async () => {
			state.labels.push("review:admin");
			log.push("escalate");
		},
		rearm: async (why) => {
			state.labels.push("review:admin");
			log.push(`rearm: ${why}`);
		},
		// What main's run writes: its summary, and a token GitHub signed for main's workflow.
		writeRecord: async (sha, output, audience) => {
			const written = record(WRITTEN, { sha, token: jwt(mainClaims(sha, { aud: audience })) });
			state.records.push(written);
			log.push(`record on ${sha.slice(0, 7)}: ${output.summary}`);
			return written;
		},
		mergeBase: async (ref, sha) => (sha === OLD ? OLD_BASE : NEW_BASE),
		// unchanged-rebase.mjs's answer: null when the push only rebased the change.
		whyChanged: async (then, now) => {
			state.compared = { then, now };
			return changedDiff;
		},
		sleep: async (ms) => {
			state.slept += 1;
			state.waits.push(ms);
		},
	};
	return { log, state, deps };
};
const check = (gh, ev = event()) => checkCodeOwned(ev, gh.deps);
// A run that must fail and put the label back; returns the verdict.
const rearmed = async (gh, ev) => {
	const r = await check(gh, ev);
	expect(r.ok).toBe(false);
	expect(gh.state.labels).toEqual(["review:admin"]);
	return r;
};
// A run that must fail and write no sign-off record; returns the verdict.
const refused = async (gh, ev) => {
	const r = await check(gh, ev);
	expect(r.ok).toBe(false);
	expect(gh.state.records).toEqual([]);
	return r;
};

describe("isOwned", () => {
	// One path per pattern style in .github/CODEOWNERS.
	it.each([
		["/dir/, nested", ".github/workflows/ci.yml"],
		["/dir/ at more than one level", ".claude/skills/implement/SKILL.md"],
		["/file", "CONSTRAINTS.md"],
		["/file with a dot first", ".mcp.json"],
		["/dir/file", "packages/sim/src/sim/tests/playScript.ts"],
		["**/package.json at the root", "package.json"],
		["**/package.json in a package", "packages/sim/package.json"],
		["eslint.config.* at the root", "eslint.config.mjs"],
		["eslint.config.* in any directory", "apps/web/eslint.config.js"],
		["tsconfig*.json in any directory", "packages/sim/tsconfig.build.json"],
		[".prettierrc in any directory", "apps/web/.prettierrc"],
		["/path/name.* with a wildcard", "packages/sim/src/sim/tests/determinismScript.json"],
	])("owns a path matched by %s", (_, path) => {
		expect(isOwned(RULES, path)).toBe(true);
	});

	it.each([
		["a source file", "packages/sim/src/index.ts"],
		["an anchored /file outside the root", "docs/CONSTRAINTS.md"],
		["an anchored /dir/ deeper down", "packages/docs/adr/x.md"],
		["a * that would have to cross a /", "packages/sim/src/sim/tests/determinismScript/x/y.ts"],
		["a name that only starts like eslint.config.*", "eslint.configs/x.js"],
		["a sibling of an owned file", "packages/sim/src/sim/tests/recordScript.ts"],
		["a docs folder that isn't listed", "docs/plans/m4.md"],
	])("owns nothing for %s", (_, path) => {
		expect(isOwned(RULES, path)).toBe(false);
	});

	// GitHub keeps a final single `*` to one folder level; no pattern in CODEOWNERS uses it yet.
	it("owns only the top level of a folder under a /dir/* pattern", () => {
		const rules = parseCodeOwners("/docs/*  @sssoto17\n");
		expect(isOwned(rules, "docs/a.md")).toBe(true);
		expect(isOwned(rules, "docs/a/b.md")).toBe(false);
	});

	// GitHub: the last matching pattern wins, and a pattern with no owners leaves a path unowned.
	it("takes the last matching line, so a later line without owners un-owns a path", () => {
		const rules = parseCodeOwners("/docs/  @sssoto17\n/docs/plans/\n");
		expect(isOwned(rules, "docs/adr/x.md")).toBe(true);
		expect(isOwned(rules, "docs/plans/x.md")).toBe(false);
	});

	// Fails closed: a path owned only by a team or an email is still owned.
	it("keeps a path owned only by a team owned", () => {
		expect(isOwned(parseCodeOwners("/x  @org/team\n"), "x")).toBe(true);
	});
});

describe("isAdminRemoval", () => {
	it("is the admin's User account removing review:admin itself", () => {
		expect(isAdminRemoval(removed(ADMIN))).toBe(true);
		expect(isAdminRemoval(removed({ login: "SSSoto17", type: "User" }))).toBe(true);
	});

	it.each([
		["an App", FACTORY],
		["github-actions", ACTIONS_BOT],
		["another user", SOMEONE],
		["a bot with the admin's login", { login: "sssoto17", type: "Bot" }],
		["an actor with no type", { login: "sssoto17" }],
	])("isn't a removal by %s", (_, actor) => {
		expect(isAdminRemoval(removed(actor))).toBe(false);
	});

	it("isn't the admin's removal made through a GitHub App", () => {
		const viaApp = removed(ADMIN, { performed_via_github_app: { slug: "claude" } });
		expect(isAdminRemoval(viaApp)).toBe(false);
	});

	it("isn't an addition, or a removal of another label", () => {
		expect(isAdminRemoval(added(ADMIN))).toBe(false);
		expect(isAdminRemoval(removed(ADMIN, { label: { name: "area:ci-cd" } }))).toBe(false);
	});
});

describe("fromMain", () => {
	const at = { repo: REPO, number: PR, head: HEAD, keys: KEYS };

	it("counts a record whose token main's code-owned.yml got on pull_request_target", () => {
		expect(fromMain(record(1), at)).toBe(true);
	});

	it("takes the audience as a one-item list too", () => {
		const token = jwt(mainClaims(HEAD, { aud: [audienceOf(REPO, PR, HEAD)] }));
		expect(fromMain(record(1, { token }), at)).toBe(true);
	});

	it.each([
		[
			"a workflow on the PR's branch",
			{ workflow_ref: `${REPO}/.github/workflows/fake.yml@refs/pull/337/merge` },
		],
		[
			"code-owned.yml from another branch",
			{ workflow_ref: `${REPO}/.github/workflows/code-owned.yml@refs/heads/lane` },
		],
		["main's code-owned.yml on another event", { event_name: "workflow_dispatch" }],
		["another repo", { repository: "someone/sunny-pastures" }],
		["another issuer", { iss: "https://example.com" }],
		["another PR", { aud: audienceOf(REPO, 338, HEAD) }],
		["another head", { aud: audienceOf(REPO, PR, OLD) }],
		["two audiences", { aud: [audienceOf(REPO, PR, HEAD), "x"] }],
	])("doesn't count a token from %s", (_, more) => {
		expect(fromMain(record(1, { token: jwt(mainClaims(HEAD, more)) }), at)).toBe(false);
	});

	it.each([
		["a key GitHub didn't publish", jwt(mainClaims(), { key: OTHER_KEY })],
		["an unknown key id", jwt(mainClaims(), { kid: "k2" })],
		["another algorithm", jwt(mainClaims(), { alg: "HS256" })],
		[
			"a token with its claims swapped",
			`${jwt(mainClaims()).split(".")[0]}.${b64(mainClaims())}x.sig`,
		],
		["no token", "none"],
	])("doesn't count a record signed with %s", (_, token) => {
		expect(fromMain(record(1, { token }), at)).toBe(false);
	});

	it("doesn't count a record another App wrote, or one on another commit", () => {
		expect(fromMain(record(1, { app: 999 }), at)).toBe(false);
		expect(fromMain(record(1, { sha: OLD, token: jwt(mainClaims()) }), at)).toBe(false);
	});
});

describe("checkCodeOwned", () => {
	it("passes a PR that isn't held: no code-owned path, never labelled", async () => {
		const gh = github({ files: ["packages/sim/src/index.ts", "docs/plans/m4.md"] });
		const r = await check(gh);
		expect(r.ok).toBe(true);
		expect(r.owned).toEqual([]);
		expect(gh.log).toEqual([]);
	});

	it("holds a code-owned PR that never carried the label, and adds it", async () => {
		const gh = github({ files: ["packages/sim/src/index.ts", ".github/CODEOWNERS"] });
		const r = await check(gh);
		expect(r.ok).toBe(false);
		expect(r.owned).toEqual([".github/CODEOWNERS"]);
		expect(r.head).toBe(HEAD);
		expect(gh.log).toEqual(["escalate"]);
	});

	it("holds a held PR while the label is on, adding nothing", async () => {
		const gh = github({ labels: ["review:admin"], events: [added()] });
		const r = await check(gh);
		expect(r.ok).toBe(false);
		expect(r.message).toContain("review:admin is on");
		expect(r.message).toContain(HEAD.slice(0, 7));
		expect(gh.log).toEqual([]);
	});

	// The bot escalated a PR that touches no code-owned path: the label, not the reason, holds it.
	it("holds a PR the bot labelled that touches no code-owned path", async () => {
		const gh = github({ files: ["README.md"], labels: ["review:admin"], events: [added()] });
		expect((await check(gh)).ok).toBe(false);
	});

	it("passes once the admin's User account removes the label on the head, writing the record", async () => {
		const gh = github({ events: [added(), removed(ADMIN)] });
		const r = await check(gh, unlabeled());
		expect(r.ok).toBe(true);
		expect(r.message).toContain("signed off");
		expect(gh.log).toHaveLength(1);
		expect(gh.log[0]).toMatch(/^record on bbbbbbb: Sign-off: `sssoto17` \(User\)/);
	});

	it("names the removal's event id and actor in the record", async () => {
		const removal = removed(ADMIN);
		const gh = github({ events: [added(), removal] });
		await check(gh, unlabeled());
		expect(gh.log[0]).toContain(`in event ${removal.id}`);
		expect(gh.log[0]).toContain("`sssoto17`");
		expect(gh.log[0]).toContain(HEAD);
	});

	it("fails a removal on an older head, writes no record and puts the label back", async () => {
		const gh = github({ events: [added(), removed(ADMIN)] });
		const r = await refused(gh, unlabeled(ADMIN, OLD));
		expect(gh.state.labels).toEqual(["review:admin"]);
		expect(r.message).toContain(
			"the removal was made on an older head, aaaaaaa, and the PR's head is now bbbbbbb",
		);
	});

	it.each([
		["the factory App", FACTORY],
		["github-actions", ACTIONS_BOT],
		["another user", SOMEONE],
		["a bot with the admin's login", { login: "sssoto17", type: "Bot" }],
	])("fails a removal by %s, writes no record and puts the label back", async (_, actor) => {
		const gh = github({ events: [added(), removed(actor)] });
		await refused(gh, unlabeled(actor));
		expect(gh.state.labels).toEqual(["review:admin"]);
		expect(gh.log).toEqual([expect.stringContaining(`removed by ${actor.login}`)]);
	});

	it("fails the admin's removal made through a GitHub App", async () => {
		const viaApp = removed(ADMIN, { performed_via_github_app: { slug: "claude" } });
		const gh = github({ events: [added(), viaApp] });
		const r = await check(gh, unlabeled());
		expect(r.ok).toBe(false);
		expect(r.message).toContain("through the App claude");
		expect(gh.state.labels).toEqual(["review:admin"]);
	});

	it("fails a push after the sign-off and puts the label back", async () => {
		// The sign-off's record is on OLD; HEAD, the push, has none.
		const gh = github({
			events: [added(), removed(ADMIN)],
			records: [record(1, { sha: OLD, token: jwt(mainClaims(OLD)) })],
		});
		const r = await rearmed(gh, event());
		expect(r.message).toContain("pushed after the sign-off");
	});

	describe("on a push over a signed-off head", () => {
		// The record the sign-off on OLD left, naming the base its diff starts from.
		const signedOld = (more = {}) =>
			record(1, {
				sha: OLD,
				token: jwt(mainClaims(OLD, { aud: audienceOf(REPO, PR, OLD, OLD_BASE), ...more })),
			});
		const push = (more = {}) => event({ before: OLD, ...more });
		const signedOff = (more = {}) =>
			github({ events: [added(), removed(ADMIN)], records: [signedOld()], ...more });

		it("carries the sign-off over when the push only rebased the change", async () => {
			const gh = signedOff();
			const r = await check(gh, push());
			expect(r.ok).toBe(true);
			expect(r.message).toContain(
				"signed off: code-owned / sign-off 900, carried over from aaaaaaa",
			);
			expect(gh.state.labels).toEqual([]);
			expect(gh.state.compared).toEqual({
				then: { base: OLD_BASE, head: OLD },
				now: { base: NEW_BASE, head: HEAD },
			});
			expect(gh.log).toEqual([expect.stringMatching(/^record on bbbbbbb: Carried over: /)]);
		});

		it("writes a record that passes later runs, and that the next rebase carries on", async () => {
			const gh = signedOff();
			await check(gh, push());
			expect((await check(gh, event({ action: "reopened" }))).ok).toBe(true);

			const next = "e".repeat(40);
			const later = signedOff({ head: next, records: gh.state.records });
			later.deps.writeRecord = async (sha, _, audience) => {
				const written = record(901, { sha, token: jwt(mainClaims(sha, { aud: audience })) });
				later.state.records.push(written);
				return written;
			};
			expect((await check(later, event({ before: HEAD }, next))).ok).toBe(true);
			expect(later.state.compared.then).toEqual({ base: NEW_BASE, head: HEAD });
		});

		it("puts the label back, and says why, when the diff changed", async () => {
			const gh = signedOff({ changedDiff: "the PR's diff adds or removes other lines" });
			const r = await rearmed(gh, push());
			expect(r.message).toContain(
				"the sign-off on aaaaaaa didn't carry over to bbbbbbb: the PR's diff adds or removes other lines",
			);
			expect(gh.state.records).toHaveLength(1);
		});

		it.each(["mergeBase", "whyChanged"])("puts the label back when %s fails", async (name) => {
			const gh = signedOff();
			gh.deps[name] = async () => {
				throw new Error("git fetch failed");
			};
			expect((await rearmed(gh, push())).message).toContain("couldn't be compared");
		});

		it.each([
			["names no base", { aud: audienceOf(REPO, PR, OLD) }],
			[
				"a branch's workflow wrote",
				{ workflow_ref: `${REPO}/.github/workflows/x.yml@refs/heads/x` },
			],
			["is another PR's", { aud: audienceOf(REPO, 338, OLD, OLD_BASE) }],
			// Signed before the label came back and the admin removed it again, elsewhere.
			[
				"is older than the admin's last removal",
				{ iat: Date.parse("2026-11-23T11:59:59Z") / 1000 },
			],
			["has no signing time", { iat: undefined }],
		])("carries nothing from a record that %s", async (_, more) => {
			const gh = signedOff({ records: [signedOld(more)] });
			await rearmed(gh, push());
			expect(gh.state.compared).toBeUndefined();
		});

		it("carries nothing after someone else removed the label", async () => {
			const gh = signedOff({ events: [added(), removed(ADMIN), added(), removed(FACTORY)] });
			expect((await rearmed(gh, push())).message).toContain("removed by sunny-factory[bot]");
			expect(gh.state.compared).toBeUndefined();
		});

		it("carries nothing while the label is on", async () => {
			const gh = signedOff({ labels: ["review:admin"] });
			expect((await check(gh, push())).ok).toBe(false);
			expect(gh.state.compared).toBeUndefined();
		});
	});

	it("still signs off, without a base to carry over, when the merge base can't be read", async () => {
		const gh = github({ events: [added(), removed(ADMIN)] });
		gh.deps.mergeBase = async () => {
			throw new Error("compare answered 500");
		};
		expect((await check(gh, unlabeled())).ok).toBe(true);
	});

	it("keeps a PR that once carried the label held after a push, though no path is code-owned", async () => {
		const gh = github({ files: ["README.md"], events: [added(), removed(ADMIN)] });
		expect((await rearmed(gh, event())).owned).toEqual([]);
	});

	it("passes a later run on the signed-off head, from the record alone", async () => {
		const gh = github({ events: [added(), removed(ADMIN)], records: [record(1)] });
		const r = await check(gh, event({ action: "labeled", label: { name: "area:ci-cd" } }));
		expect(r.ok).toBe(true);
		expect(gh.log).toEqual([]);
	});

	// The admin signed off on HEAD; the label came back on HEAD and someone else removed it.
	it("doesn't let an earlier sign-off on the head carry a later removal by anyone else", async () => {
		const gh = github({
			events: [added(), removed(ADMIN), added(), removed(FACTORY)],
			records: [record(1)],
		});
		const r = await rearmed(gh, unlabeled(FACTORY));
		expect(r.message).toContain("removed by sunny-factory[bot]");
	});

	it("doesn't count a record a workflow on the PR's branch wrote", async () => {
		const branch = { workflow_ref: `${REPO}/.github/workflows/fake.yml@refs/pull/337/merge` };
		const gh = github({
			events: [added(), removed(ADMIN)],
			records: [record(1, { token: jwt(mainClaims(HEAD, branch)) })],
		});
		const r = await check(gh);
		expect(r.ok).toBe(false);
		expect(gh.state.labels).toEqual(["review:admin"]);
	});

	// An `unlabeled` run for another label, or a replayed one after the label came back, writes nothing.
	it("writes no record when the last review:admin event is an addition", async () => {
		const gh = github({ labels: ["review:admin"], events: [added(), removed(ADMIN), added()] });
		expect((await refused(gh, unlabeled())).message).toContain("held");
	});

	it("writes no record on a run another label's removal fired", async () => {
		const gh = github({ events: [added(), removed(ADMIN)] });
		const ev = event({ action: "unlabeled", label: { name: "area:ci-cd" }, sender: ADMIN });
		expect((await refused(gh, ev)).message).toContain("held");
	});

	// #638, run 45268665252 on PR #586: the run wrote its record (138022483037), but the check-runs
	// list it read straight after didn't show it yet, so it re-armed a valid sign-off.
	it("re-reads the records until the one this run wrote is listed, then passes", async () => {
		const gh = github({ events: [added(), removed(ADMIN)], recordLag: 2 });
		const r = await check(gh, unlabeled());
		expect(r.ok).toBe(true);
		expect(r.message).toContain("signed off: code-owned / sign-off 900");
		expect(gh.state.labels).toEqual([]);
		expect(gh.state.waits).toEqual([1000, 2000]);
	});

	it("says the record it wrote isn't listed when it never shows, and puts the label back", async () => {
		const gh = github({ events: [added(), removed(ADMIN)], recordLag: 99 });
		const r = await rearmed(gh, unlabeled());
		expect(r.message).toContain(
			"this run wrote code-owned / sign-off 900 on bbbbbbb, but GitHub's check-runs list didn't show it in 6 reads",
		);
		expect(r.message).not.toContain("pushed after the sign-off");
		expect(gh.state.waits).toEqual([1000, 2000, 4000, 8000, 16000]);
	});

	// The log can't rule out stale keys: the record was listed but its token's key wasn't yet.
	it("asks for GitHub's keys again while the record it wrote doesn't verify", async () => {
		const gh = github({ events: [added(), removed(ADMIN)], keyLag: 1 });
		expect((await check(gh, unlabeled())).ok).toBe(true);
		expect(gh.state.keyReads).toEqual([false, true]);
	});

	it("says the record it wrote didn't verify when the keys never name its key", async () => {
		const gh = github({ events: [added(), removed(ADMIN)], keyLag: 99 });
		const r = await rearmed(gh, unlabeled());
		expect(r.message).toContain(
			"this run wrote code-owned / sign-off 900 on bbbbbbb, but its token didn't verify against GitHub's OIDC keys in 6 reads",
		);
	});

	// Only the run that wrote a record waits for it: any other run reads the records once.
	it("never waits for a record on a run that wrote none", async () => {
		const gh = github({ events: [added(), removed(ADMIN)] });
		await rearmed(gh, event());
		expect(gh.state.waits).toEqual([]);
	});

	it("can't run, and says so, when the record write fails", async () => {
		const gh = github({ events: [added(), removed(ADMIN)] });
		gh.deps.writeRecord = async () => {
			throw new Error("the OIDC token request answered 500");
		};
		await expect(check(gh, unlabeled())).rejects.toThrow(
			"couldn't write the code-owned / sign-off record on bbbbbbb: the OIDC token request answered 500",
		);
		expect(gh.state.labels).toEqual([]);
	});

	it("can't run when GitHub's answer to the record write has no id", async () => {
		const gh = github({ events: [added(), removed(ADMIN)] });
		gh.deps.writeRecord = async () => ({});
		await expect(check(gh, unlabeled())).rejects.toThrow("GitHub's answer has no id");
	});

	it("re-reads the events while REST hasn't listed the removal yet", async () => {
		const gh = github({ events: [added(), removed(ADMIN)], lag: 2 });
		expect((await check(gh, unlabeled())).ok).toBe(true);
		expect(gh.state.slept).toBe(2);
	});

	it("says the removal isn't listed yet when the events never show it, not who removed it", async () => {
		const gh = github({ events: [added(), removed(ADMIN)], lag: 99 });
		const r = await refused(gh, unlabeled());
		expect(r.message).toContain("isn't listed in the PR's events yet");
		expect(r.message).toContain("by sssoto17");
		expect(r.message).not.toContain("removed by");
		expect(gh.state.labels).toEqual(["review:admin"]);
	});

	it("re-reads the PR while it still lists the label the admin just removed", async () => {
		const gh = github({ events: [added(), removed(ADMIN)], labelLag: 2 });
		expect((await check(gh, unlabeled())).ok).toBe(true);
		expect(gh.state.slept).toBe(2);
	});

	it("holds a removal run whose PR still lists the label after every re-read", async () => {
		const gh = github({ events: [added(), removed(ADMIN)], labelLag: 99 });
		const r = await refused(gh, unlabeled());
		expect(r.message).toContain("review:admin is on");
	});

	// The sender on the payload must be the removal the events list: a spoofed or stale payload
	// can't borrow another actor's removal.
	it("writes no record when the event's sender isn't the removal's actor", async () => {
		const gh = github({ events: [added(), removed(ADMIN)] });
		expect((await refused(gh, unlabeled(SOMEONE))).message).toContain("held");
	});

	it("reads a rename's old path", async () => {
		const gh = github({
			files: [{ filename: "docs/plans/x.md", previous_filename: ".claude/x.md" }],
		});
		expect((await check(gh)).owned).toEqual([".claude/x.md"]);
	});

	it("judges the PR's live head, not the event's", async () => {
		const gh = github({ files: ["README.md"] });
		expect((await check(gh, event({}, OLD))).head).toBe(HEAD);
	});

	it("can't run on a file list GitHub cut short", async () => {
		await expect(check(github({ files: ["README.md"], changed: 3001 }))).rejects.toThrow("3001");
	});

	it("can't run without a list of code-owned paths", async () => {
		const gh = github({ files: ["README.md"] });
		await expect(
			checkCodeOwned(event(), { ...gh.deps, rules: parseCodeOwners("# none\n") }),
		).rejects.toThrow("CODEOWNERS");
	});

	it("can't run without a pull_request head", async () => {
		await expect(check(github({}), { action: "opened" })).rejects.toThrow("pull_request head");
	});
});

describe("writeVerdict", () => {
	const verdict = { ok: false, owned: [".github/x.yml"], head: HEAD, message: "held: x" };
	const deps = (checks, { failUpdate = false } = {}) => {
		const log = [];
		return {
			log,
			listChecks: async () => checks,
			createCheck: async (body) => log.push(["create", body]),
			updateCheck: async (id, body) => {
				if (failUpdate) throw new Error("403");
				log.push(["update", id, body]);
			},
			setStatus: async (sha, body) => log.push(["status", sha, body]),
		};
	};
	const run = (id, app = ACTIONS_APP) => ({ id, app: { id: app } });

	it("creates guard / code-owned on the head when Actions wrote none, and sets the status", async () => {
		const d = deps([run(5, 999)]);
		await writeVerdict(verdict, d);
		expect(d.log).toHaveLength(2);
		expect(d.log[0][0]).toBe("create");
		expect(d.log[0][1]).toMatchObject({
			name: "guard / code-owned",
			head_sha: HEAD,
			status: "completed",
			conclusion: "failure",
		});
		expect(d.log[0][1].output.summary).toContain('- ".github/x.yml"');
		expect(d.log[1]).toEqual([
			"status",
			HEAD,
			{ state: "failure", context: "guard / code-owned", description: "held: x" },
		]);
	});

	it("updates the newest one in place", async () => {
		const d = deps([run(6), run(5)]);
		await writeVerdict({ ...verdict, ok: true }, d);
		expect(d.log[0]).toEqual(["update", 6, expect.objectContaining({ conclusion: "success" })]);
		expect(d.log[1][2].state).toBe("success");
	});

	it("still sets the status when the check run can't be written, then fails", async () => {
		const d = deps([]);
		d.createCheck = async () => {
			throw new Error("404");
		};
		await expect(writeVerdict(verdict, d)).rejects.toThrow("404");
		expect(d.log.map(([kind]) => kind)).toEqual(["status"]);
	});

	it("creates one when the newest can't be updated", async () => {
		const d = deps([run(6)], { failUpdate: true });
		await writeVerdict(verdict, d);
		expect(d.log.map(([kind]) => kind)).toEqual(["create", "status"]);
	});
});

describe("code-owned-guard.mjs", () => {
	let dir;
	let server;
	afterEach(async () => {
		if (dir) rmSync(dir, { recursive: true, force: true });
		if (server) await new Promise((done) => server.close(done));
		dir = server = undefined;
	});

	// A fake REST API on localhost: GITHUB_API_URL points the script at it, as Actions sets it.
	const serve = async (routes) => {
		const seen = [];
		server = createServer((req, res) => {
			let body = "";
			req.on("data", (c) => (body += c));
			req.on("end", () => {
				seen.push(
					`${req.method} ${req.url.replace(/[?&]per_page=100&page=1$/, "")}${body ? ` ${body}` : ""}`,
				);
				const answer = routes[`${req.method} ${req.url.replace(/\?.*/, "")}`];
				res.writeHead(answer ? 200 : 404, { "content-type": "application/json" });
				res.end(JSON.stringify(answer ?? {}));
			});
		});
		await new Promise((done) => server.listen(0, "127.0.0.1", done));
		return { seen, url: `http://127.0.0.1:${server.address().port}` };
	};
	const P = "/repos/sssoto17/sunny-pastures";
	const routes = (files, { labels = [], events = [], records = [] } = {}) => ({
		[`GET ${P}/pulls/337`]: {
			head: { sha: HEAD },
			base: { ref: "lane/part-1" },
			changed_files: files.length,
			labels: labels.map((name) => ({ name })),
		},
		[`GET ${P}/pulls/337/files`]: files.map((filename) => ({ filename })),
		[`GET ${P}/issues/337/events`]: events,
		[`GET ${P}/commits/${HEAD}/check-runs`]: { total_count: records.length, check_runs: records },
		[`GET ${P}/compare/lane%2Fpart-1...${HEAD}`]: { merge_base_commit: { sha: NEW_BASE } },
		[`POST ${P}/issues/337/labels`]: [],
		[`POST ${P}/issues/337/comments`]: {},
		[`POST ${P}/check-runs`]: { id: 1 },
		[`POST ${P}/statuses/${HEAD}`]: {},
		[`GET /jwks`]: { keys: KEYS },
		[`GET /token`]: { value: jwt(mainClaims()) },
	});

	// An async child: spawnSync would block the event loop the fake server answers on.
	const run = async (ev, api = "http://127.0.0.1:9") => {
		dir = mkdtempSync(join(tmpdir(), "code-owned-"));
		const path = join(dir, "event.json");
		if (ev !== undefined) writeFileSync(path, JSON.stringify(ev));
		const child = spawn(process.execPath, [SCRIPT], {
			env: {
				PATH: process.env.PATH,
				GITHUB_EVENT_PATH: path,
				GITHUB_API_URL: api,
				GITHUB_SERVER_URL: api,
				GITHUB_TOKEN: "test",
				CODE_OWNED_JWKS_URL: `${api}/jwks`,
				ACTIONS_ID_TOKEN_REQUEST_URL: `${api}/token?x=1`,
				ACTIONS_ID_TOKEN_REQUEST_TOKEN: "oidc-test",
			},
		});
		let out = "";
		child.stdout.on("data", (c) => (out += c));
		child.stderr.on("data", (c) => (out += c));
		const status = await new Promise((done) => child.on("close", done));
		return { status, out };
	};
	const checkRunPost = (seen) =>
		JSON.parse(seen.find((s) => s.startsWith(`POST ${P}/check-runs `)).replace(/^\S+ \S+ /, ""));

	it("exits 0 and writes a passing guard / code-owned for a PR that isn't held", async () => {
		const api = await serve(routes(["README.md"]));
		const r = await run(event(), api.url);
		expect(r.status).toBe(0);
		expect(r.out).toContain("code-owned: pass");
		expect(checkRunPost(api.seen)).toMatchObject({
			name: "guard / code-owned",
			head_sha: HEAD,
			conclusion: "success",
		});
	});

	// The required check run carries the verdict; the job stays green (scripts/board-status.sh).
	it("exits 0, adds review:admin and writes a failing check run for a code-owned PR", async () => {
		const api = await serve(routes([".github/workflows/code-owned.yml"]));
		const r = await run(event(), api.url);
		expect(r.status).toBe(0);
		expect(r.out).toContain("code-owned: held");
		expect(r.out).toContain('".github/workflows/code-owned.yml"');
		expect(api.seen).toContain(`POST ${P}/issues/337/labels {"labels":["review:admin"]}`);
		expect(api.seen.find((s) => s.startsWith(`POST ${P}/issues/337/comments`))).toContain(
			"escalated: Code-owned path",
		);
		expect(checkRunPost(api.seen)).toMatchObject({
			name: "guard / code-owned",
			conclusion: "failure",
		});
	});

	// The list answers the record the write made, as GitHub lists it once it has caught up.
	it("writes the sign-off record on the admin's removal of the label on the head", async () => {
		const api = await serve(
			routes(["CONSTRAINTS.md"], { events: [added(), removed(ADMIN)], records: [record(1)] }),
		);
		const r = await run(unlabeled(), api.url);
		const posts = api.seen.filter((s) => s.startsWith(`POST ${P}/check-runs `));
		expect(posts[0]).toContain('"name":"code-owned / sign-off"');
		expect(posts[0]).toContain('"conclusion":"success"');
		expect(posts[0]).toContain("token: ey");
		expect(api.seen).toContain(
			`GET /token?x=1&audience=${encodeURIComponent(audienceOf(REPO, PR, HEAD, NEW_BASE))}`,
		);
		expect(r.out).toContain("code-owned: pass (signed off: code-owned / sign-off 1");
	});

	// The repo's URL answers nothing here, so the heads can't be compared and nothing carries.
	it("puts the label back when a push's old and new heads can't be fetched", async () => {
		const token = jwt(mainClaims(OLD, { aud: audienceOf(REPO, PR, OLD, OLD_BASE) }));
		const api = await serve({
			...routes(["CONSTRAINTS.md"], { events: [added(), removed(ADMIN)] }),
			[`GET ${P}/commits/${OLD}/check-runs`]: { check_runs: [record(1, { sha: OLD, token })] },
		});
		const r = await run(event({ before: OLD }), api.url);
		expect(r.status).toBe(0);
		expect(r.out).toContain("couldn't be compared (git fetch failed");
		expect(api.seen).toContain(`POST ${P}/issues/337/labels {"labels":["review:admin"]}`);
	});

	// #638: a failed token request fails the run loudly and names the record it couldn't write,
	// never the generic "no record" text, and puts nothing back.
	it.each([
		[
			"the token request fails",
			{ [`GET /token`]: undefined },
			"the OIDC token request answered 404",
		],
		["the token answer has no token", { [`GET /token`]: {} }, "answered without a token"],
		["the record write fails", { [`POST ${P}/check-runs`]: undefined }, "check-runs answered 404"],
	])("exits 2 and says why when %s", async (_, broken, why) => {
		const api = await serve({
			...routes(["CONSTRAINTS.md"], { events: [added(), removed(ADMIN)] }),
			...broken,
		});
		const r = await run(unlabeled(), api.url);
		expect(r.status).toBe(2);
		expect(r.out).toContain(
			"cannot run: couldn't write the code-owned / sign-off record on bbbbbbb",
		);
		expect(r.out).toContain(why);
		const status = api.seen.find((x) => x.startsWith(`POST ${P}/statuses/${HEAD}`));
		expect(status).toContain('"state":"failure"');
		expect(status).toContain("couldn't write the code-owned / sign-off record");
		expect(api.seen).not.toContain(`POST ${P}/issues/337/labels {"labels":["review:admin"]}`);
	});

	it("exits 2, never a pass, and writes a failing check run when GitHub can't be read", async () => {
		const api = await serve({
			[`GET ${P}/commits/${HEAD}/check-runs`]: { check_runs: [] },
			[`POST ${P}/check-runs`]: { id: 1 },
			[`POST ${P}/statuses/${HEAD}`]: {},
		});
		const r = await run(event(), api.url);
		expect(r.status).toBe(2);
		expect(r.out).toContain("cannot run");
		expect(checkRunPost(api.seen)).toMatchObject({ conclusion: "failure" });
	});

	// Not a CannotRun: a PR answer without labels throws a TypeError inside the verdict.
	it("exits 2 and writes a failing status on any error, not only one it expected", async () => {
		const api = await serve({
			...routes(["README.md"]),
			[`GET ${P}/pulls/337`]: { head: { sha: HEAD }, changed_files: 1 },
		});
		const r = await run(event(), api.url);
		expect(r.status).toBe(2);
		expect(api.seen.find((x) => x.startsWith(`POST ${P}/statuses/${HEAD}`))).toContain(
			'"state":"failure"',
		);
	});

	it("exits 2, never a pass, without an event", async () => {
		const r = await run(undefined);
		expect(r.status).toBe(2);
		expect(r.out).toContain("cannot run");
	});
});

// ADR-0002, area 2, "Solo-admin approvals", decisions 4 and 7.
describe("code-owned.yml", () => {
	const yml = readFileSync(
		fileURLToPath(new URL("../../workflows/code-owned.yml", import.meta.url)),
		"utf8",
	);
	const code = yml.replace(/^\s*#.*$/gm, "");
	const block = (key) => code.match(new RegExp(`^${key}:\\n((?:[ \\t]+.*\\n|\\n)*)`, "m"))?.[1];

	it("runs on pull_request_target only, for the PR's label and head changes", () => {
		const on = block("on");
		expect(on.match(/^ {2}[\w_]+:/gm)).toEqual(["  pull_request_target:"]);
		expect(on).toMatch(/types: \[opened, synchronize, reopened, labeled, unlabeled\]/);
		expect(code).not.toContain("pull_request_review");
	});

	// A skipped required check reads as passing (ADR-0002, #312).
	it("never skips the job", () => {
		expect(block("jobs")).not.toMatch(/^\s+if:/m);
	});

	// A newer pending run replaces an older pending one; a running one finishes.
	it("runs one at a time per PR, never cancelling a running one", () => {
		const group = block("concurrency");
		expect(group).toMatch(/group: .*github\.event\.pull_request\.number/);
		expect(code).not.toContain("cancel-in-progress");
	});

	it("names the job code-owned (run), neither check run's name", () => {
		expect(block("jobs")).toMatch(/^ {4}name: code-owned \(run\)$/m);
		expect(code).not.toMatch(/name: guard \/ code-owned/);
	});

	// pull_request_target checks out the default branch; nothing may point it at the PR.
	it("never checks out or runs the PR's code", () => {
		expect(code).not.toMatch(/ref:/);
		expect(code).not.toMatch(/head\.(sha|ref)|head_ref|merge_commit_sha|refs\/pull/);
		expect(code).toContain(
			"node .github/scripts/code-owned-guard.mjs --codeowners .github/CODEOWNERS",
		);
	});

	it("can write the check run, the status and a signed sign-off record", () => {
		expect(block("jobs")).toMatch(/checks: write/);
		expect(block("jobs")).toMatch(/statuses: write/);
		expect(block("jobs")).toMatch(/id-token: write/);
	});
});
